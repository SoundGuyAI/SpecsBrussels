import {ShadowBoard} from "./ShadowBoard"
import {ShadowLamp} from "./ShadowLamp"
import {FINGER_STARTS, HandPoseSource, JOINT_COUNT, PALM_LOOP} from "./HandPoseSource"
import {CoverHands} from "./CoverHands"
import {CoverLogo} from "./CoverLogo"
import {pageLight} from "./PageLight"
import {Projector} from "./Projector"
import {StarPage} from "./StarPage"
import {TurnFade} from "./TurnFade"
import {createFlatBuilder, FLOATS_PER_VERTEX} from "./FlatMesh"
import {LAYOUT, SHADOW} from "../../PopUpBook/Scripts/PopUpBookSceneContracts"

/**
 * ShadowRenderer: draws the lamp's light pool on the real surface and the hands'
 * soft shadows inside it.
 *
 * Why it works on an additive display: we can't darken the real world, so we
 * add the lamp's light to the surface (tinted by the surface colour) and leave
 * it out where the hands block the lamp. The shadow is the real surface, unlit
 * by our lamp, exactly like a real shadow.
 *
 * Physically based, cheap:
 *  - Pool: point-light irradiance E ~ cos(theta) / d^2 = Lz^3 / d^3 (normalised),
 *    with a soft fade at the window edge. A coarse grid with per-vertex colour.
 *  - Shadows: each joint projects from the lamp onto the board (perspective, so
 *    hands nearer the lamp cast bigger shadows). The penumbra from a bulb of
 *    diameter D at height Lz, for an occluder at height h, is w = D*h/(Lz-h), so
 *    shadows are sharp at contact and soft higher up. Umbra coverage fades when
 *    the penumbra is wider than the projected finger.
 *  - Each shadow vertex carries the pool colour darkened by its coverage, and the
 *    shadow material uses Min blending. Overlapping finger pieces therefore never
 *    double-darken (no seams at joints), with no blur passes or render targets.
 *
 * Mesh rebuild pattern: jam-kit/context/specs-samples/Industrial Sketch/Assets/
 * Scripts/Render/MeshFactory.ts. Hand joints: HandPoseSource (InteractionKit TrackedHand).
 */

const RING = 16 // segments per joint disc (the soft rim hides the facets)
// Unit circle for the joint discs, computed once (no sin/cos per vertex per frame).
const RING_COS: number[] = []
const RING_SIN: number[] = []
for (let i = 0; i < RING; i++) {
  RING_COS.push(Math.cos((i / RING) * Math.PI * 2))
  RING_SIN.push(Math.sin((i / RING) * Math.PI * 2))
}
// The light pool is rebuilt at most this often (s) while the lamp drifts with the head.
const POOL_REFRESH = 0.25
const BONE_VERTS = 8 // 4 across x 2 ends
// The light's fade is drawn by vertex colours: a coarser grid than this shows as blocks and bands, a finer one is slow to rebuild.
// It is rebuilt when the lamp or the screen moves, or the colour blends as a page turns (see render()).
const POOL_COLS = 40
const POOL_ROWS = 40

/** Finger radius (cm) per joint slot in a finger: [toWrist, knuckle, mid, upper, tip]. */
// Real adult finger widths (~2.2 cm at the knuckle, ~1.7 cm at the tip), so neighbouring fingers that touch
// also touch in the shadow and fingers keep their real length-to-width look.
const FINGER_RADII = [1.6, 1.12, 1.02, 0.94, 0.86]
const THUMB_RADII = [1.7, 1.4, 1.22, 1.1, 1.0]
const WRIST_RADIUS = 2.4
const PALM_EDGE_RADIUS = 1.2
/** Wrist -> middle-finger knuckle length of an average adult hand, cm (matches the Ghost Hands). */
const REFERENCE_PALM_LENGTH = 9.4
const WRIST = 0
const MIDDLE_KNUCKLE = 12

@component
export class ShadowRenderer extends BaseScriptComponent {
  @input board: ShadowBoard
  @input lamp: ShadowLamp
  @input hands: HandPoseSource

  @input
  @hint("Unlit vertex-colour material, normal blending (the lamp's light pool).")
  poolMaterial: Material

  @input
  @hint("Unlit vertex-colour material, Min blending (shadows).")
  shadowMaterial: Material

  @input
  @hint("Lamp light colour (warm incandescent by default).")
  @widget(new ColorWidget())
  lampColor: vec3 = new vec3(1.0, 0.88, 0.5)

  @input
  @hint("Overall lamp brightness on the display.")
  intensity: number = 0.75

  @input
  @hint("How much of the lamp a full shadow removes. <1 leaves a little fill light, like real bounce.")
  shadowStrength: number = 0.92

  @input
  @hint("Width of the soft fade at the window edge, cm.")
  edgeFade: number = 2.5

  @input
  @hint("On the book's wall: radius of the lamp's light patch, cm.")
  patchRadius: number = 34

  @input
  @hint("On the book's wall: width of the patch's soft edge, cm.")
  patchSoftness: number = 16

  @input
  @hint("On the book's wall: patch centre in board cm (x right, y up from the wall centre).")
  patchCenter: vec2 = new vec2(0, 2)

  @input
  @hint("On the book's wall: width of the hand shadow's anti-aliased edge, cm. Small = crisp like the pop-up shadows.")
  wallEdgeSoftness: number = 0.5

  @input
  @hint("On the book's wall: the lamp lights the whole screen like a projector (clean rectangle of light). Off = a round patch (Patch Radius / Softness / Centre).")
  lightFillsScreen: boolean = true

  @input
  @hint("Light fills the screen: gap between the lit area and the screen edge, cm.")
  lightMargin: number = 0

  @input
  @hint("Light fills the screen: how far in from the edge the light drops off to dark, cm.")
  lightSoftness: number = 45

  @input
  @hint("Light fills the screen: corner rounding of the light, cm.")
  lightCornerRadius: number = 28

  @input
  @hint("Finger and palm width multiplier on the wall. Above 1 closes the small gaps between touching fingers that tracking jitter opens.")
  fingerWidth: number = 1.12

  /** Surface albedo tint, set by SurfaceTint from the camera image (1,1,1 = neutral). */
  surfaceTint: vec3 = new vec3(1, 1, 1)
  /** Brightness compensation for the room's ambient light (set by SurfaceTint). */
  ambientGain: number = 1

  private poolBuilder: MeshBuilder
  private shadowBuilder: MeshBuilder
  private poolVerts: number[]
  private shadowVerts: number[]
  private joints: vec3[][] = [[], []]
  private lampLocal: vec3 = vec3.zero()
  private poolRgb: vec3 = vec3.one()
  /** Light-patch coverage at the last poolAt() point: 1 inside, 0 outside (always 1 when not pinned). */
  private poolSpot = 1
  private handShown: boolean[] = [false, false]
  private poolKey = ""
  /** Light tone (PageLightTone): the lamp colour is blended toward toneColor by toneAmount. */
  private toneColor: vec3 = new vec3(1, 1, 1)
  private toneAmount = 0
  private litLamp: vec3 = new vec3(1, 0.88, 0.5)
  private poolLamp: vec3 | null = null
  private poolAge = 0
  /** A hand's slot in the mesh is already collapsed to nothing (no need to rewrite it while hidden). */
  private handCollapsed: boolean[] = [false, false]
  /** Per bone: whether it is a palm edge (fixed, worked out once). */
  private bonePalmEdge: boolean[] = []
  /** Light colour at the joint or bone being written (computed once per joint, not per vertex). */
  private litR = 1
  private litG = 1
  private litB = 1

  // Per hand (index 0 = left, 1 = right), per joint, in board cm.
  private pxs = [new Float32Array(JOINT_COUNT), new Float32Array(JOINT_COUNT)]
  private pys = [new Float32Array(JOINT_COUNT), new Float32Array(JOINT_COUNT)]
  private prs = [new Float32Array(JOINT_COUNT), new Float32Array(JOINT_COUNT)] // outer radius (umbra + half penumbra)
  private pus = [new Float32Array(JOINT_COUNT), new Float32Array(JOINT_COUNT)] // umbra radius
  private pas = [new Float32Array(JOINT_COUNT), new Float32Array(JOINT_COUNT)] // peak coverage 0..1

  /** Per hand: board-cm per real cm for joint thickness on the book's wall (-1 = lamp mode, derive per joint). */
  private thickScale = [-1, -1]

  private bones: number[][] = []
  /** The hand pose that opens the book (only on the book's wall). */
  private coverHands: CoverHands | null = null
  private coverLogo: CoverLogo
  /** The old lantern behind the player, and its beam (only on the book's wall). */
  private projector: Projector | null = null
  /** The stars shown once a page is solved (only on the book's wall). */
  private starPage: StarPage | null = null
  /** Fades the shadows as a page turns (only on the book's wall). */
  private turnFade: TurnFade | null = null
  private perHandVerts = 0

  onAwake(): void {
    for (let i = 0; i < JOINT_COUNT; i++) {
      this.joints[0].push(vec3.zero())
      this.joints[1].push(vec3.zero())
    }
    for (const s of FINGER_STARTS) {
      this.bones.push([0, s], [s, s + 1], [s + 1, s + 2], [s + 2, s + 3], [s + 3, s + 4])
    }
    // Palm outline edges so the palm silhouette gets a soft edge too.
    for (let i = 0; i < PALM_LOOP.length; i++) {
      this.bones.push([PALM_LOOP[i], PALM_LOOP[(i + 1) % PALM_LOOP.length]])
    }
    this.buildPool()
    this.buildShadow()
    this.createEvent("OnStartEvent").bind(() => {
      if (!this.board.isPinned) return
      this.coverHands = new CoverHands(this.board, this, this.hands)
      this.coverLogo = new CoverLogo(this.board)
      this.projector = new Projector(this.board, this)
      this.starPage = new StarPage(this.board, this)
      if (this.poolMaterial) this.turnFade = new TurnFade(this.board, this)
    })
    this.createEvent("LateUpdateEvent").bind(() => {
      this.render()
      if (this.coverHands) this.coverHands.update()
      if (this.coverLogo) this.coverLogo.update()
      if (this.projector) this.projector.update()
      if (this.starPage) this.starPage.update()
      if (this.turnFade) this.turnFade.update()
    })
  }

  // ---------- light pool ----------

  private buildPool(): void {
    const obj = global.scene.createSceneObject("LightPool")
    obj.setParent(this.board.getSceneObject())
    const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.poolBuilder = createFlatBuilder()
    const count = (POOL_COLS + 1) * (POOL_ROWS + 1)
    this.poolVerts = new Array(count * FLOATS_PER_VERTEX).fill(0)
    const indices: number[] = []
    for (let r = 0; r < POOL_ROWS; r++) {
      for (let c = 0; c < POOL_COLS; c++) {
        const a = r * (POOL_COLS + 1) + c
        const b = a + 1
        const d = a + POOL_COLS + 1
        const e = d + 1
        indices.push(a, b, e, a, e, d)
      }
    }
    this.fillPool()
    this.poolBuilder.appendVerticesInterleaved(this.poolVerts)
    this.poolBuilder.appendIndices(indices)
    this.poolBuilder.updateMesh()
    visual.mesh = this.poolBuilder.getMesh()
    if (this.poolMaterial) {
      // Always on, whatever is in front: the levels and hands only take light away from it.
      visual.mainMaterial = this.poolMaterial.clone()
      if (this.board.isPinned) visual.mainMaterial.mainPass.depthTest = false
    }
    visual.setRenderOrder(1)
    // On the book's wall: a soft round lamp patch over the wall (order 5), behind the shadows and the book.
    if (this.board.isPinned) visual.setRenderOrder(5)
  }

  /** Lamp light arriving at board point (x, y), already tinted, as rgb in poolRgb. */
  /** The lamp light arriving at board point (x, y), tinted, rgb 0..1. Shadows that keep the light's hue use it. */
  lightAt(x: number, y: number): vec3 {
    this.poolAt(x, y)
    return new vec3(this.poolRgb.x, this.poolRgb.y, this.poolRgb.z)
  }

  /**
   * How visible the lit wall is at board point (x, y), 0..1: the soft edge of the light patch (1 in the fully lit
   * middle, fading to 0 at the screen's edge). Levels use it to keep their art inside the part people can see.
   */
  visibilityAt(x: number, y: number): number {
    return this.board && this.board.isPinned ? this.spotAt(x, y) : 1
  }

  /**
   * How bright the lamp's pool looks at board point (x, y), 0..1: the light's luminance times the lamp patch's
   * coverage there (its soft edge). For levels that fit their scene into the lit area.
   */
  visibleLightAt(x: number, y: number): number {
    this.poolAt(x, y)
    return (0.3 * this.poolRgb.x + 0.59 * this.poolRgb.y + 0.11 * this.poolRgb.z) * this.poolSpot
  }

  private poolAt(x: number, y: number): void {
    this.poolSpot = this.board.isPinned ? this.spotAt(x, y) : 1
    const L = this.lampLocal
    if (L.z <= 1) {
      this.poolRgb.x = this.poolRgb.y = this.poolRgb.z = 0
      return
    }
    const dx = x - L.x
    const dy = y - L.y
    const d2 = dx * dx + dy * dy + L.z * L.z
    // Normalised irradiance: 1 directly under the lamp.
    const e = (L.z * L.z * L.z) / (d2 * Math.sqrt(d2))
    // Soft fade at the window edge.
    const hw = this.board.width * 0.5
    const hh = this.board.height * 0.5
    const fx = Math.min(1, Math.max(0, (hw - Math.abs(x)) / this.edgeFade))
    const fy = Math.min(1, Math.max(0, (hh - Math.abs(y)) / this.edgeFade))
    const fade = fx * fy * (3 - 2 * fx * fy) // smooth-ish
    const k = Math.min(1, (0.35 + 0.65 * e) * fade) * this.intensity * this.ambientGain
    const lamp = this.litLamp
    this.poolRgb.x = Math.min(1, lamp.x * this.surfaceTint.x * k)
    this.poolRgb.y = Math.min(1, lamp.y * this.surfaceTint.y * k)
    this.poolRgb.z = Math.min(1, lamp.z * this.surfaceTint.z * k)
  }

  /** Soft round patch on the book's wall: 1 inside patchRadius, smooth fade over patchSoftness. */
  private spotAt(x: number, y: number): number {
    if (this.lightFillsScreen) {
      // Projector-style light: a rounded rectangle filling the screen that drops off softly on every edge.
      const hw = this.board.width * 0.5 - this.lightMargin
      const hh = this.board.height * 0.5 - this.lightMargin
      // Scale the fade and corners to the screen's short side, so a wide, short screen still has a
      // fully lit middle instead of a thin glowing strip.
      const short = Math.min(hw, hh)
      const soft = Math.max(0.001, Math.min(this.lightSoftness, short * 0.55))
      const cr = Math.max(0, Math.min(this.lightCornerRadius, short * 0.45))
      // Signed distance to the rounded rectangle (negative inside).
      const qx = Math.abs(x) - (hw - cr)
      const qy = Math.abs(y) - (hh - cr)
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      const d = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - cr
      const f = Math.min(1, Math.max(0, -d / soft))
      // Smootherstep: eases in and out more gently than smoothstep (no visible start or end of the fade).
      return f * f * f * (f * (f * 6 - 15) + 10)
    }
    const dx = x - this.patchCenter.x
    const dy = y - this.patchCenter.y
    const t = Math.min(1, Math.max(0, (this.patchRadius - Math.sqrt(dx * dx + dy * dy)) / Math.max(0.001, this.patchSoftness)))
    return t * t * (3 - 2 * t)
  }

  private fillPool(): void {
    const w = this.board.width
    const h = this.board.height
    let o = 0
    for (let r = 0; r <= POOL_ROWS; r++) {
      for (let c = 0; c <= POOL_COLS; c++) {
        const u = c / POOL_COLS
        const v = r / POOL_ROWS
        const x = (u - 0.5) * w
        const y = (v - 0.5) * h
        this.poolAt(x, y)
        o = this.writeVertex(this.poolVerts, o, x, y, 0, u, v, this.poolRgb.x, this.poolRgb.y, this.poolRgb.z, this.poolSpot)
      }
    }
  }

  // ---------- shadows ----------

  private buildShadow(): void {
    const obj = global.scene.createSceneObject("HandShadows")
    obj.setParent(this.board.getSceneObject())
    const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.shadowBuilder = createFlatBuilder()

    const discVerts = 1 + 2 * RING
    this.bonePalmEdge = this.bones.map(
      ([ja, jb]) => PALM_LOOP.indexOf(ja) >= 0 && PALM_LOOP.indexOf(jb) >= 0 && !(ja === 0 && FINGER_STARTS.indexOf(jb) >= 0)
    )
    this.perHandVerts = JOINT_COUNT * discVerts + this.bones.length * BONE_VERTS + PALM_LOOP.length
    const indices: number[] = []
    for (let hand = 0; hand < 2; hand++) {
      const base = hand * this.perHandVerts
      // Joint discs: centre, inner ring (umbra edge), outer ring (penumbra edge).
      for (let j = 0; j < JOINT_COUNT; j++) {
        const c = base + j * discVerts
        for (let i = 0; i < RING; i++) {
          const i0 = c + 1 + i
          const i1 = c + 1 + ((i + 1) % RING)
          const o0 = i0 + RING
          const o1 = i1 + RING
          indices.push(c, i0, i1, i0, o0, o1, i0, o1, i1)
        }
      }
      // Bones: 4 verts across each end [outerL, innerL, innerR, outerR] -> 3 strips.
      const boneBase = base + JOINT_COUNT * discVerts
      for (let b = 0; b < this.bones.length; b++) {
        const s = boneBase + b * BONE_VERTS
        for (let k = 0; k < 3; k++) {
          const a0 = s + k
          const a1 = s + k + 1
          const b0 = s + 4 + k
          const b1 = s + 4 + k + 1
          // Two-sided indices: winding depends on bone direction.
          indices.push(a0, a1, b1, a0, b1, b0, a0, b1, a1, a0, b0, b1)
        }
      }
      // Palm fill: fan, both windings (hand orientation varies).
      const p = boneBase + this.bones.length * BONE_VERTS
      for (let i = 1; i < PALM_LOOP.length - 1; i++) {
        indices.push(p, p + i, p + i + 1, p, p + i + 1, p + i)
      }
    }
    this.shadowVerts = new Array(2 * this.perHandVerts * FLOATS_PER_VERTEX).fill(0)
    this.shadowBuilder.appendVerticesInterleaved(this.shadowVerts)
    this.shadowBuilder.appendIndices(indices)
    this.shadowBuilder.updateMesh()
    visual.mesh = this.shadowBuilder.getMesh()
    if (this.shadowMaterial) visual.mainMaterial = this.shadowMaterial
    // Pinned: wall 4 < lamp patch 5 < pop-up shadows 6 < hand shadows 7 < pop-up cards 10 (unique orders, no flicker).
    visual.setRenderOrder(this.board.isPinned ? 7 : 2)
  }

  /** A joint's finger / wrist radius, cm (before fingerWidth). */
  jointRadius(j: number): number {
    if (j === 0) return WRIST_RADIUS
    const finger = Math.floor((j - 1) / 5)
    const slot = (j - 1) % 5
    return finger === 0 ? THUMB_RADII[slot] : FINGER_RADII[slot]
  }

  /** Projects one hand's joints from the lamp onto the board plane. Returns false if no shadow. */
  private projectHand(hand: number): boolean {
    const px = this.pxs[hand]
    const py = this.pys[hand]
    const pr = this.prs[hand]
    const pu = this.pus[hand]
    const pa = this.pas[hand]
    if (!this.hands.getJoints(hand, this.joints[hand])) return false
    if (this.board.isPinned) return this.projectHandLikeBook(hand)
    this.thickScale[hand] = -1
    const L = this.lampLocal
    if (L.z <= 1) return false
    const bulb = this.lamp.bulbSize
    let any = false
    for (let j = 0; j < JOINT_COUNT; j++) {
      const P = this.board.worldToLocal(this.joints[hand][j])
      // Joint must be between the lamp and the board.
      const h = Math.max(0.05, Math.min(P.z, L.z * 0.9))
      if (P.z <= 0 || P.z >= L.z) {
        pa[j] = 0
        px[j] = P.x
        py[j] = P.y
        pr[j] = pu[j] = 0
        continue
      }
      const t = L.z / (L.z - h) // magnification
      px[j] = L.x + (P.x - L.x) * t
      py[j] = L.y + (P.y - L.y) * t
      const r = this.jointRadius(j) * t
      const pen = (bulb * h) / (L.z - h)
      pu[j] = Math.max(0, r - pen * 0.5)
      pr[j] = r + pen * 0.5
      // Peak coverage drops when the penumbra is wider than the finger's shadow.
      pa[j] = Math.min(1, (2 * r) / Math.max(0.001, pen))
      any = true
    }
    return any
  }

  /**
   * Book's wall: the same straight-back projection the pop-up shadows use (PopUpBookShadowQuad):
   * x = (worldX - bookX) * k, y = shadowBottomY + (height above the book) * k, with k = SHADOW.factor * SHADOW.magnify.
   * Hands and pop-ups share exactly one scale and baseline (no per-hand scaling). Sharp edge, full coverage.
   */
  private projectHandLikeBook(hand: number): boolean {
    const px = this.pxs[hand]
    const py = this.pys[hand]
    const pr = this.prs[hand]
    const pu = this.pus[hand]
    const pa = this.pas[hand]
    const joints = this.joints[hand]
    const k = SHADOW.factor * SHADOW.magnify
    const c = this.board.center()
    const soft = Math.max(0.05, this.wallEdgeSoftness)
    for (let j = 0; j < JOINT_COUNT; j++) {
      const W = joints[j]
      px[j] = (W.x - LAYOUT.bookPosition.x) * k - c.x
      py[j] = LAYOUT.shadowBottomY + (W.y - LAYOUT.bookPosition.y) * k - c.y
    }
    // Finger thickness follows the player's tracked hand size (palm length vs an average hand).
    const palm = joints[WRIST].distance(joints[MIDDLE_KNUCKLE])
    const fit = Math.max(0.75, Math.min(1.3, palm / REFERENCE_PALM_LENGTH))
    // Same projection as the pop-ups, no extra scaling: what touches in the room touches on the wall.
    const thick = k * fit * Math.max(0.5, this.fingerWidth)
    this.thickScale[hand] = thick
    for (let j = 0; j < JOINT_COUNT; j++) {
      let r = this.jointRadius(j) * thick
      // Palm-outline joints get discs as wide as the palm-edge strips, so the strips end in a round cap (no notches).
      if (PALM_LOOP.indexOf(j) >= 0) r = Math.max(r, PALM_EDGE_RADIUS * thick)
      pu[j] = Math.max(0, r - soft * 0.5)
      pr[j] = r + soft * 0.5
      pa[j] = 1
    }
    // The tracked tip joint sits at the end of the finger; pull each tip disc back a little so the round cap
    // doesn't overshoot the real fingertip, but not so far that two touching fingertips separate.
    for (let f = 0; f < 5; f++) {
      const tip = 1 + f * 5 + 4
      const prev = tip - 1
      const dx = px[tip] - px[prev]
      const dy = py[tip] - py[prev]
      const len = Math.sqrt(dx * dx + dy * dy)
      if (len < 0.001) continue
      const inset = Math.min(this.jointRadius(tip) * thick * 0.35, len * 0.3)
      px[tip] -= (dx / len) * inset
      py[tip] -= (dy / len) * inset
    }
    return true
  }

  private writeVertex(
    out: number[],
    o: number,
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): number {
    out[o] = x
    out[o + 1] = y
    out[o + 2] = z
    out[o + 3] = 0
    out[o + 4] = 0
    out[o + 5] = 1
    out[o + 6] = u
    out[o + 7] = v
    out[o + 8] = r
    out[o + 9] = g
    out[o + 10] = b
    out[o + 11] = a
    return o + FLOATS_PER_VERTEX
  }

  /** Writes a shadow vertex at (x, y) with coverage c (0..1): pool colour darkened by coverage. */
  /**
   * Sets the light colour for the next shadow vertices from board point (x, y). Min blending: inside the
   * lamp patch the shadow removes the lamp's light; outside it, it darkens the book's wall like the pop-up
   * shadows do.
   */
  private lightFor(x: number, y: number): void {
    const hw = this.board.width * 0.5
    const hh = this.board.height * 0.5
    this.poolAt(Math.max(-hw, Math.min(hw, x)), Math.max(-hh, Math.min(hh, y)))
    const s = this.poolSpot
    this.litR = this.poolRgb.x * s + (1 - s)
    this.litG = this.poolRgb.y * s + (1 - s)
    this.litB = this.poolRgb.z * s + (1 - s)
  }

  /** One shadow vertex, coverage c (0 = rim, leaves the light as is), in the light set by lightFor. */
  private shadowVertex(o: number, x: number, y: number, c: number): number {
    const hw = this.board.width * 0.5
    const hh = this.board.height * 0.5
    const k = 1 - c * this.shadowStrength
    return this.writeVertex(this.shadowVerts, o, Math.max(-hw, Math.min(hw, x)), Math.max(-hh, Math.min(hh, y)), 0.05, 0, 0, k * this.litR, k * this.litG, k * this.litB, 1)
  }

  private writeHand(hand: number, visible: boolean): void {
    const px = this.pxs[hand]
    const py = this.pys[hand]
    const pr = this.prs[hand]
    const pu = this.pus[hand]
    const pa = this.pas[hand]
    let o = hand * this.perHandVerts * FLOATS_PER_VERTEX
    const discVerts = 1 + 2 * RING
    if (!visible) {
      // Collapse to a degenerate point far outside the area (zero area, invisible).
      const end = o + this.perHandVerts * FLOATS_PER_VERTEX
      for (; o < end; o += FLOATS_PER_VERTEX) {
        this.writeVertex(this.shadowVerts, o, 0, 0, -50, 0, 0, 1, 1, 1, 1)
      }
      return
    }
    for (let j = 0; j < JOINT_COUNT; j++) {
      const x = px[j]
      const y = py[j]
      const a = pa[j]
      // The light hardly changes across one joint: look it up once, at its centre.
      this.lightFor(x, y)
      o = this.shadowVertex(o, x, y, a)
      const ru = pu[j]
      const rr = pr[j]
      for (let i = 0; i < RING; i++) o = this.shadowVertex(o, x + RING_COS[i] * ru, y + RING_SIN[i] * ru, a)
      for (let i = 0; i < RING; i++) o = this.shadowVertex(o, x + RING_COS[i] * rr, y + RING_SIN[i] * rr, 0)
    }
    for (let bi = 0; bi < this.bones.length; bi++) {
      const ja = this.bones[bi][0]
      const jb = this.bones[bi][1]
      let dx = px[jb] - px[ja]
      let dy = py[jb] - py[ja]
      const len = Math.sqrt(dx * dx + dy * dy)
      if (len < 1e-4) {
        dx = 1
        dy = 0
      } else {
        dx /= len
        dy /= len
      }
      const nx = -dy
      const ny = dx
      const isPalmEdge = this.bonePalmEdge[bi]
      this.lightFor((px[ja] + px[jb]) * 0.5, (py[ja] + py[jb]) * 0.5)
      for (let end = 0; end < 2; end++) {
        const j = end === 0 ? ja : jb
        let outer = pr[j]
        let inner = pu[j]
        if (isPalmEdge) {
          // Palm edges use a palm-ish thickness scaled like the joint's own magnification.
          const scale = this.thickScale[hand] > 0 ? this.thickScale[hand] : pr[j] / Math.max(0.001, this.jointRadius(j))
          // On the book's wall, match the palm-joint disc exactly (disc radius + half the edge) so caps line up.
          outer = Math.max(outer, PALM_EDGE_RADIUS * scale + (this.thickScale[hand] > 0 ? (pr[j] - pu[j]) * 0.5 : 0))
          inner = Math.max(0, outer - (pr[j] - pu[j]))
        }
        const a = pa[j]
        o = this.shadowVertex(o, px[j] + nx * outer, py[j] + ny * outer, 0)
        o = this.shadowVertex(o, px[j] + nx * inner, py[j] + ny * inner, a)
        o = this.shadowVertex(o, px[j] - nx * inner, py[j] - ny * inner, a)
        o = this.shadowVertex(o, px[j] - nx * outer, py[j] - ny * outer, 0)
      }
    }
    this.lightFor(px[0], py[0])
    for (const j of PALM_LOOP) {
      o = this.shadowVertex(o, px[j], py[j], pa[j])
    }
  }

  /**
   * Tints the lamp: its colour is blended toward `color` by `amount` (0 = the plain lamp, 1 = fully `color`).
   * The light pool and the hand shadows follow; the pool is redrawn only when the colour visibly changes.
   */
  setLightTone(color: vec3, amount: number): void {
    this.toneColor = color
    this.toneAmount = Math.max(0, Math.min(1, amount))
  }

  /** The lamp colour after the light tone, rgb 0..1. */
  get tonedLampColor(): vec3 {
    return this.litLamp
  }

  private render(): void {
    this.lampLocal = this.board.worldToLocal(this.lamp.position)
    const t = this.toneAmount
    const lc = this.lampColor
    // On the book's wall the page sets the colour, blending to the next page's as the page turns.
    this.litLamp = this.board.isPinned
      ? pageLight(this.board.popUpBook.getBookPosition())
      : new vec3(
          lc.x + (this.toneColor.x - lc.x) * t,
          lc.y + (this.toneColor.y - lc.y) * t,
          lc.z + (this.toneColor.z - lc.z) * t
        )
    // The big, fine light grid only changes when the lamp moves noticeably, the screen resizes or the tone shifts.
    const toneKey = (this.litLamp.x * 200).toFixed(0) + "," + (this.litLamp.y * 200).toFixed(0) + "," + (this.litLamp.z * 200).toFixed(0)
    const key = this.board.width.toFixed(1) + "x" + this.board.height.toFixed(1) + "/" + toneKey
    if (
      key !== this.poolKey ||
      !this.poolLamp ||
      (this.poolAge >= POOL_REFRESH && this.poolLamp.distance(this.lampLocal) > 1.5)
    ) {
      this.poolAge = 0
      this.poolKey = key
      this.poolLamp = this.lampLocal
      this.fillPool()
      this.replaceVertices(this.poolBuilder, this.poolVerts)
    }
    this.poolAge += getDeltaTime()
    let changed = false
    for (let hand = 0; hand < 2; hand++) {
      const visible = this.projectHand(hand)
      this.handShown[hand] = visible
      // A hidden hand only needs writing once (collapsed); after that its slot is left alone.
      if (visible || !this.handCollapsed[hand]) {
        this.writeHand(hand, visible)
        this.handCollapsed[hand] = !visible
        changed = true
      }
    }
    // No hands, nothing moved: skip the mesh upload entirely.
    if (changed) this.replaceVertices(this.shadowBuilder, this.shadowVerts)
  }

  /** Fixed vertex count: swap the vertex data, keep the index buffer. */
  private replaceVertices(builder: MeshBuilder, verts: number[]): void {
    builder.eraseVertices(0, builder.getVerticesCount())
    builder.appendVerticesInterleaved(verts)
    if (builder.isValid()) builder.updateMesh()
  }

  // ---------- read access for gameplay (colliders, milestone 2) ----------

  /** True when hand 0 / 1 cast a shadow this frame (joint data below is only valid then). */
  isHandShown(hand: number): boolean {
    return this.handShown[hand]
  }

  /** Projected shadow of joint j of a hand in board cm: [x, y, umbraRadius, coverage]. */
  getShadowJoint(hand: number, j: number): number[] {
    return [this.pxs[hand][j], this.pys[hand][j], this.pus[hand][j], this.pas[hand][j]]
  }
}

