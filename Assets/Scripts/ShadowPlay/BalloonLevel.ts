/**
 * BalloonLevel: a parcel drifts across the Shadow Play screen on four balloons (book page 3, after the Cat).
 *
 * The screen is built from the Balloon Scene art (Assets/Puzzles/Balloon Scene, a 1400 x 1000 frame, see
 * LayerArtGuidelines.md), baked into shadow silhouettes (Shadows/*.png: white = no shadow, grey = ink), on the
 * same tissue-paper sheets as the Truck and Cat levels:
 *  - far sheet (30 cm back): clouds; near sheet (12 cm back): the tree (lighter, softer, head parallax);
 *  - the play paper: the meadow, the cat sitting on it watching the parcel, the parcel and its balloons.
 * Everything is drawn with Min blending in the lamp's light.
 *
 * The parcel is a small 2D rigid body (position, velocity, angle, spin), simulated here so it stays exactly
 * on the screen plane:
 *  - Each intact balloon pulls straight up on its own point along the parcel's top edge, and drags the parcel
 *    along with the breeze (left to right). Four balloons hold it up; each pop removes that pull, so the parcel
 *    swivels toward the popped side and starts to sink.
 *  - With all balloons popped it falls and lands on the meadow (corner contacts with friction and a little bounce).
 * A finger-tip shadow touching a balloon pops it.
 *
 * Win: every balloon popped and the parcel resting on the meadow. Fail: the parcel leaves the screen.
 * Either way it counts down and starts again (after a win, the book turns to the next page by itself).
 */
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {isLevelOn} from "./LevelGate"
import {RETRY_DELAY, RetrySign, countdownY} from "./RetrySign"

type State = "hidden" | "countdown" | "flying" | "won" | "lost"

/** Width / height of the art frame (ground_front_1400x1000.png). */
const FRAME_ASPECT = 1.4
/** The near sheet's art is this much bigger than the frame (1540 x 1100), the far sheet's (840 x 600 at half res) this. */
const NEAR_ART_SCALE = 1.1
const FAR_ART_SCALE = 1.2
/** Top of the meadow's soil (under the grass blades) across the frame, v from the top, 41 samples left to right. */
const GROUND_V = [
  0.848, 0.86, 0.864, 0.86, 0.87, 0.879, 0.885, 0.89, 0.889, 0.895, 0.892, 0.902, 0.906, 0.908, 0.91, 0.912, 0.914,
  0.915, 0.913, 0.913, 0.919, 0.92, 0.918, 0.912, 0.909, 0.907, 0.899, 0.903, 0.904, 0.903, 0.9, 0.894, 0.876, 0.856,
  0.858, 0.882, 0.877, 0.886, 0.88, 0.87, 0.861
]

/** gift.png (542 x 480): the box's centre, size and tilt in the art (its right side is drawn lower), px. */
const GIFT_PX = {w: 542, h: 480}
const GIFT_BOX = {cx: 277, cy: 282, w: 465, h: 275, tiltDeg: 11.5}
/** balloon.png and its pop frames (607 x 1157): the balloon's body (ellipse) and where its string ends, px. */
const BALLOON_PX = {w: 607, h: 1157}
const BALLOON_BODY = {cx: 308, cy: 308, rx: 200, ry: 236, w: 400}
const BALLOON_TIE = {x: 294, y: 1088}
/** cat.png (525 x 486): where its paws meet the ground, px. The art faces right. */
const CAT_PX = {w: 525, h: 486}
const CAT_FEET = {x: 250, y: 474}

/**
 * The four balloons, left to right: where the string is tied along the parcel's top edge (fraction of its
 * width from the centre), how far the balloon leans right (degrees), and its size.
 */
const RIG = [
  {attach: -0.32, lean: -24, size: 1.0},
  {attach: -0.11, lean: -7, size: 1.08},
  {attach: 0.11, lean: 10, size: 0.97},
  {attach: 0.32, lean: 25, size: 1.02}
]

/** Seconds per frame of the pop animation (balloon_pop_1..4), before the limp string (pop_5) falls away. */
const POP_FRAME_TIME = 0.06

/**
 * Cuts a convex polygon of [x, y, u, v] points to one side of a line: keeps points whose coordinate `axis`
 * (0 = x, 1 = y) satisfies side * (p[axis] - limit) >= 0, adding the crossing points (uv interpolated).
 */
function clipPoly(poly: number[][], axis: number, limit: number, side: number): number[][] {
  const out: number[][] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const da = side * (a[axis] - limit)
    const db = side * (b[axis] - limit)
    if (da >= 0) out.push(a)
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t])
    }
  }
  return out
}

function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number = 14): number[][] {
  const pts: number[][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

const GLYPHS: {[d: number]: number[][][]} = {
  1: [[[0.14, 0.8], [0.36, 1.0], [0.36, 0.0]]],
  2: [arc(0.3, 0.73, 0.23, 165, -35).concat([[0.06, 0.0], [0.56, 0.0]])],
  3: [arc(0.29, 0.77, 0.2, 155, -90).concat(arc(0.29, 0.3, 0.27, 90, -155).slice(1))]
}

/** One textured shadow layer (a sheet of tissue, the play paper, or one sprite on it). */
interface ArtLayer {
  builder: MeshBuilder
  visual: RenderMeshVisual
  mat: Material
  /** Distance behind the play paper, cm (0 = the play paper). */
  depth: number
  showing: Texture
}

interface Balloon {
  art: ArtLayer
  /** "up" = pulling; "popping" = playing the pop frames; "falling" = the limp string dropping away; "gone". */
  phase: "up" | "popping" | "falling" | "gone"
  /** Seconds into the current phase. */
  t: number
  /** World angle of the balloon (rad, CCW), and its swing rate. */
  ang: number
  spin: number
  /** The falling string: position, velocity, angle and spin (board cm, cm/s, rad). */
  x: number
  y: number
  vx: number
  vy: number
  fa: number
  fs: number
}

@component
export class BalloonLevel extends BaseScriptComponent {
  @input board: ShadowBoard
  @input shadows: ShadowRenderer

  @input
  @allowUndefined
  @hint("The pop-up book. The level only runs while the book is open on Page. Empty = the level stays off.")
  popUpBook: PopUpBookMain

  @input
  @hint("Testing only: run this level on every page without the book. Leave off; it logs a warning when on.")
  testWithoutBook: boolean = false

  @input
  @allowUndefined
  @hint("Optional SFX bank (pops, countdown, success, fail).")
  sfx: ShadowPlaySfxBank

  @input
  @hint("Unlit vertex-colour material with Min blending (ShadowCast): the countdown.")
  shadowMaterial: Material

  @input
  @hint("Unlit textured material (PopUpBookBase): cloned per art layer and switched to Min blending.")
  artMaterial: Material

  @input
  @hint("Balloon Scene/Shadows/clouds-far-shadow.png (far sheet).")
  farTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/tree-near-shadow.png (near sheet).")
  nearTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/ground-front-shadow.png (the meadow, on the play paper).")
  groundTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/gift-shadow.png (the parcel).")
  giftTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/cat-shadow.png (the cat watching from the meadow).")
  catTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/balloon-shadow.png.")
  balloonTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/balloon-pop-1..5-shadow.png, in order (1-4 = the burst, 5 = the limp string).")
  popTextures: Texture[]

  @input
  @hint("Book spread the level lives on (3 = Balloon, after the Cat).")
  page: number = 3

  @input
  @hint("Parcel width, as a fraction of the art frame's width.")
  parcelSize: number = 0.15

  @input
  @hint("Balloon width, as a fraction of the art frame's width.")
  balloonSize: number = 0.1

  @input
  @hint("Cat height, as a fraction of the art frame's height.")
  catSize: number = 0.2

  @input
  @hint("Where the cat sits on the meadow: 0 = left edge of the frame, 1 = right edge.")
  catPosition: number = 0.66

  @input
  @hint("The parcel waits off-screen on the left; after Go a gust blows it in until here (0 = frame's left edge, 1 = right), then the breeze calms.")
  startU: number = 0.22

  @input
  @hint("The gust that blows the parcel in after Go, frame widths per second.")
  entrySpeed: number = 0.3

  @input
  @hint("Once the parcel reaches the frame's right edge, a gust whisks it away at this speed (frame widths per second).")
  exitSpeed: number = 0.8

  @input
  @hint("Where the parcel starts down the frame (0 = top, 1 = bottom).")
  startV: number = 0.6

  @input
  @hint("Breeze speed, frame widths per second (it carries the parcel left to right).")
  windSpeed: number = 0.05

  @input
  @hint("Gravity, frame heights per second squared (a storybook world: softer than real).")
  gravity: number = 4.5

  @input
  @hint("Lift of one balloon, as a fraction of the parcel's weight. Four balloons (4 x this) just hold it up.")
  balloonLift: number = 0.26

  @input
  @hint("Air drag from each balloon, 1/s (higher = the parcel follows the breeze more closely and swings less).")
  balloonDrag: number = 10

  @input
  @hint("Swing damping of the parcel, 1/s (lower = it swivels and sways longer after a pop).")
  spinDamping: number = 2.5

  @input
  @hint("Bounce when the parcel lands (0 = none, 1 = full).")
  bounce: number = 0.2

  @input
  @hint("Friction of the meadow.")
  friction: number = 0.7

  @input
  @hint("The art is fitted inside the part of the screen the lamp lights at least this brightly (fraction of the centre).")
  litThreshold: number = 0.6

  @input
  @hint("Near sheet (tree): distance behind the play paper, cm.")
  nearDepth: number = 12

  @input
  @hint("Far sheet (clouds): distance behind the play paper, cm.")
  farDepth: number = 30

  @input
  @hint("Countdown digit height, cm on the screen.")
  digitHeight: number = 8

  @input
  @hint("After a win, turn to the next page by itself (else the level just starts again).")
  autoTurnOnWin: boolean = true

  @input
  @hint("How long the automatic page turn takes, s (medium = 1.4).")
  autoTurnTime: number = 1.4

  private far: ArtLayer
  private near: ArtLayer
  private ground: ArtLayer
  private cat: ArtLayer
  private gift: ArtLayer
  private balloons: Balloon[] = []
  private layers: ArtLayer[] = []
  private fxBuilder: MeshBuilder
  private fxVisual: RenderMeshVisual
  private verts: number[] = []
  private idx: number[] = []

  private state: State = "hidden"
  private pageTurnAsked = false
  private timer = 0
  private time = 0
  /** The RETRY sign (the same on every level). */
  private retry: RetrySign
  private layoutKey = ""
  /** The art frame on the board: width, height and centre (board cm). */
  private fw = 1
  private fh = 1
  private fcy = 0
  /** The lamp light at the centre of the screen: shadows keep its hue. */
  private lr = 1
  private lg = 1
  private lb = 1

  /** The parcel: centre (board cm), velocity, angle (rad, CCW) and spin. */
  private px = 0
  private py = 0
  private vx = 0
  private vy = 0
  private pa = 0
  private pw = 0
  /** Last time a corner touched the meadow, and how long it has lain still. */
  private touchedAt = -100
  private stillFor = 0
  /** A gust is carrying the parcel off past the right edge. */
  private exiting = false
  /** The cat faces right (as drawn) or left (mirrored), toward the parcel. */
  private catRight = false

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    if (!this.board || !this.shadows || !this.artMaterial || !this.shadowMaterial) {
      print("[BalloonLevel] Missing board, shadows or materials: the level is off.")
      return
    }
    this.far = this.makeArtLayer("BalloonFar", this.farTexture, this.farDepth)
    this.near = this.makeArtLayer("BalloonNear", this.nearTexture, this.nearDepth)
    this.ground = this.makeArtLayer("BalloonMeadow", this.groundTexture, 0)
    this.cat = this.makeArtLayer("BalloonCat", this.catTexture, 0)
    this.gift = this.makeArtLayer("BalloonParcel", this.giftTexture, 0)
    for (let i = 0; i < RIG.length; i++) {
      const art = this.makeArtLayer("Balloon" + i, this.balloonTexture, 0)
      this.balloons.push({art, phase: "up", t: 0, ang: 0, spin: 0, x: 0, y: 0, vx: 0, vy: 0, fa: 0, fs: 0})
    }

    const fxObj = global.scene.createSceneObject("BalloonFx")
    fxObj.setParent(this.board.getSceneObject())
    this.fxBuilder = createFlatBuilder()
    this.fxVisual = fxObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.fxVisual.mesh = this.fxBuilder.getMesh()
    this.fxVisual.mainMaterial = this.shadowMaterial
    this.fxVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.fxVisual.enabled = false
    this.retry = new RetrySign(this.board, this.shadows)

    this.createEvent("UpdateEvent").bind(() => this.tick())
    if (global.deviceInfoSystem.isEditor()) {
      // Editor shortcut for testing in the Preview: keys 1-4 pop balloons 1-4 (left to right).
      this.createEvent("KeyPressEvent").bind((e: KeyPressEvent) => {
        const keys = [Keys.One, Keys.Two, Keys.Three, Keys.Four]
        const i = keys.indexOf(e.key)
        if (i >= 0 && this.state === "flying") this.pop(i)
      })
    }
  }

  // ---------- building ----------

  private artClone(tex: Texture): Material {
    const mat = this.artMaterial.clone()
    mat.mainPass.blendMode = BlendMode.Min
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    if (tex) mat.mainPass.baseTex = tex
    try {
      const sampler = (mat.mainPass.samplers as any).baseTex as SamplerWrapper
      if (sampler) sampler.wrap = WrapMode.ClampToEdge
    } catch (e) {
      // Materials without a named baseTex sampler keep the default.
    }
    return mat
  }

  private makeArtLayer(name: string, tex: Texture, depth: number): ArtLayer {
    const o = global.scene.createSceneObject(name)
    o.setParent(this.board.getSceneObject())
    const builder = createFlatBuilder()
    const visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
    const mat = this.artClone(tex)
    visual.mainMaterial = mat
    visual.setRenderOrder(this.board.isPinned ? 7 : 2)
    visual.enabled = false
    const layer: ArtLayer = {builder, visual, mat, depth, showing: tex}
    this.layers.push(layer)
    return layer
  }

  private setTexture(layer: ArtLayer, tex: Texture): void {
    if (!tex || layer.showing === tex) return
    layer.showing = tex
    layer.mat.mainPass.baseTex = tex
  }

  private popTexture(i: number): Texture {
    const list = this.popTextures || []
    return list.length > 0 ? list[Math.max(0, Math.min(list.length - 1, i))] : null
  }

  // ---------- layout (board cm) ----------

  private get halfW(): number {
    return this.board.width * 0.5
  }
  private get halfH(): number {
    return this.board.height * 0.5
  }

  /** Board x of a frame u (0..1, left to right). */
  private fx(u: number): number {
    return (u - 0.5) * this.fw
  }
  /** Board y of a frame v (0..1, top to bottom). */
  private fy(v: number): number {
    return this.fcy + (0.5 - v) * this.fh
  }

  /** Top of the meadow's soil at board x. */
  private groundY(x: number): number {
    const u = Math.max(0, Math.min(1, x / this.fw + 0.5)) * (GROUND_V.length - 1)
    const i = Math.min(GROUND_V.length - 2, Math.floor(u))
    const t = u - i
    return this.fy(GROUND_V[i] * (1 - t) + GROUND_V[i + 1] * t)
  }

  /** Board cm per gift-art pixel, and the parcel box's size (board cm). */
  private get giftK(): number {
    return (this.parcelSize * this.fw) / GIFT_BOX.w
  }
  private get boxW(): number {
    return GIFT_BOX.w * this.giftK
  }
  private get boxH(): number {
    return GIFT_BOX.h * this.giftK
  }
  /** Board cm per balloon-art pixel (before each balloon's own size). */
  private get balloonK(): number {
    return (this.balloonSize * this.fw) / BALLOON_BODY.w
  }

  /**
   * The biggest art frame (FRAME_ASPECT, centred) inside the part of the screen people can see: the middle of each
   * edge at least litThreshold visible, the corners at least half that (the light patch rounds its corners off).
   * Board cm, width and height.
   */
  private litFrame(): number[] {
    const vis = (x: number, y: number): number => this.shadows.visibilityAt(x, y)
    let w = Math.min(this.halfW * 2, this.halfH * 2 * FRAME_ASPECT)
    while (w > 10) {
      const hw = w * 0.5
      const hh = hw / FRAME_ASPECT
      const edge = this.litThreshold
      if (vis(hw, 0) >= edge && vis(0, hh) >= edge && vis(0, -hh) >= edge && vis(hw, hh) >= edge * 0.5) break
      w -= 0.5
    }
    return [w, w / FRAME_ASPECT]
  }

  /**
   * Fits the art frame inside the lit part of the screen (whole, centred, never stretched) and places the sheets
   * at their depths for the viewer's head (parallax, like the Truck and Cat levels).
   */
  private layout(force: boolean): void {
    const key = this.board.width.toFixed(1) + "x" + this.board.height.toFixed(1)
    if (!force && key === this.layoutKey) return
    this.layoutKey = key
    const frame = this.litFrame()
    this.fw = frame[0]
    this.fh = frame[1]
    this.fcy = 0
    print("[BalloonLevel] Art frame " + this.fw.toFixed(1) + " x " + this.fh.toFixed(1) + " cm on a " + this.board.width.toFixed(1) + " x " + this.board.height.toFixed(1) + " cm screen.")

    let eye = new vec3(0, 0, 60)
    const cam = WorldCameraFinderProvider.getInstance()
    if (cam) eye = this.board.getTransform().getInvertedWorldTransform().multiplyPoint(cam.getWorldPosition())
    const toward = eye.z >= 0 ? 1 : -1
    const dist = Math.max(20, Math.abs(eye.z))

    const sheets: [ArtLayer, number][] = [
      [this.far, FAR_ART_SCALE],
      [this.near, NEAR_ART_SCALE],
      [this.ground, 1]
    ]
    for (const [layer, artScale] of sheets) {
      const k = layer.depth > 0 ? (dist + layer.depth) / dist : 1
      const ox = layer.depth > 0 ? eye.x * (1 - k) : 0
      const oy = layer.depth > 0 ? eye.y * (1 - k) : 0
      const z = 0.06 - layer.depth * toward
      // The tree grows in from off screen: its sheet slides left until the art's cut left edge is at the screen's.
      const slide = layer === this.near ? Math.min(0, this.fw * artScale * 0.5 - this.halfW) : 0
      this.sheetQuad(layer.builder, artScale, ox, oy, k, z, layer === this.ground, slide)
    }
  }

  /**
   * One sheet's art: the frame scaled by artScale about its centre, drawn at (ox + k x, oy + k y, z), clipped to
   * the screen. With runOn, the quad also reaches the screen's left, right and bottom edges past the art: the
   * texture's edge pixels carry on (clamped), so the meadow's soil runs on into the light's soft edge.
   * slide shifts the art sideways, board cm.
   */
  private sheetQuad(builder: MeshBuilder, artScale: number, ox: number, oy: number, k: number, z: number, runOn: boolean, slide = 0): void {
    const ax0 = slide - this.fw * artScale * 0.5
    const ax1 = slide + this.fw * artScale * 0.5
    const ay0 = this.fcy - this.fh * artScale * 0.5
    const ay1 = this.fcy + this.fh * artScale * 0.5
    const v: number[] = []
    const idx: number[] = []
    // A rectangle of the sheet; uv from the art, or one fixed texel (solid soil) when given.
    const rect = (x0: number, y0: number, x1: number, y1: number, su = -1, sv = -1): void => {
      if (x1 <= x0 || y1 <= y0) return
      const b = v.length / FLOATS_PER_VERTEX
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
        const u = su >= 0 ? su : (x - ax0) / (ax1 - ax0)
        const t = sv >= 0 ? sv : (y - ay0) / (ay1 - ay0)
        pushVertex(v, ox + k * x, oy + k * y, z, u, t, 1, 1, 1, 1)
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
    const cx0 = Math.max(ax0, -this.halfW)
    const cx1 = Math.min(ax1, this.halfW)
    const cy0 = Math.max(ay0, -this.halfH)
    const cy1 = Math.min(ay1, this.halfH)
    rect(cx0, cy0, cx1, cy1)
    if (runOn) {
      // Solid soil past the art: under it, and to each side up to the soil line at that edge (uv near the
      // bottom-centre of the art, which is soil).
      const su = 0.5
      const sv = 0.01
      rect(-this.halfW, -this.halfH, this.halfW, cy0, su, sv)
      rect(-this.halfW, cy0, cx0, this.groundY(ax0) - this.fh * 0.01, su, sv)
      rect(cx1, cy0, this.halfW, this.groundY(ax1) - this.fh * 0.01, su, sv)
    }
    replaceMesh(builder, v, idx)
  }

  /**
   * A whole texture as one quad: art pixel (apx, apy) (y down) lands on board point (ax, ay), scaled by s (cm per
   * pixel), turned by ang (rad, CCW), mirrored left-right if asked.
   */
  private sprite(
    layer: ArtLayer,
    texW: number,
    texH: number,
    apx: number,
    apy: number,
    ax: number,
    ay: number,
    s: number,
    ang: number,
    mirror: boolean,
    z: number
  ): void {
    const c = Math.cos(ang)
    const sn = Math.sin(ang)
    // The quad as a polygon of [x, y, u, v], cut to the screen so nothing hangs off the wall.
    let poly: number[][] = []
    for (const [px, py] of [[0, texH], [texW, texH], [texW, 0], [0, 0]]) {
      let lx = (px - apx) * s
      const ly = (apy - py) * s
      if (mirror) lx = -lx
      poly.push([ax + lx * c - ly * sn, ay + lx * sn + ly * c, px / texW, 1 - py / texH])
    }
    const W = this.halfW
    const H = this.halfH
    poly = clipPoly(poly, 0, -W, 1)
    poly = clipPoly(poly, 0, W, -1)
    poly = clipPoly(poly, 1, -H, 1)
    poly = clipPoly(poly, 1, H, -1)
    const v: number[] = []
    const idx: number[] = []
    for (const p of poly) pushVertex(v, p[0], p[1], z, p[2], p[3], 1, 1, 1, 1)
    for (let i = 1; i + 1 < poly.length; i++) {
      if (mirror) idx.push(0, i + 1, i)
      else idx.push(0, i, i + 1)
    }
    replaceMesh(layer.builder, v, idx)
  }

  private clear(layer: ArtLayer): void {
    replaceMesh(layer.builder, [], [])
  }

  // ---------- game loop ----------

  private isActive(): boolean {
    if (!this.board || !this.shadows) return false
    // One rule for every level (LevelGate): on only while the book is open on this level's page.
    return isLevelOn("Balloon", this.popUpBook, this.page, this.testWithoutBook)
  }

  private setShown(on: boolean): void {
    for (const l of this.layers) l.visual.enabled = on
    this.fxVisual.enabled = on
  }

  /** About half the width of the parcel with its balloons (board cm): enough to hide it all past an edge. */
  private get rigHalfW(): number {
    return this.boxW * 0.5 + BALLOON_PX.h * this.balloonK * 1.1 * 0.6
  }

  /** Where the parcel waits during the countdown: just past the screen's left edge, out of sight. */
  private get entryX(): number {
    return -this.halfW - this.rigHalfW
  }

  private startCountdown(): void {
    this.exiting = false
    this.px = this.entryX
    this.py = this.fy(this.startV)
    this.vx = 0
    this.vy = 0
    this.pa = 0
    this.pw = 0
    this.touchedAt = -100
    this.stillFor = 0
    for (let i = 0; i < this.balloons.length; i++) {
      const b = this.balloons[i]
      b.phase = "up"
      b.t = 0
      b.ang = (-RIG[i].lean * Math.PI) / 180
      b.spin = 0
      this.setTexture(b.art, this.balloonTexture)
    }
    if (this.sfx) this.sfx.resetCountdownTicks()
    this.retry.lower()
    this.state = "countdown"
    this.timer = 3
  }

  private tick(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.time += dt
    if (!this.isActive()) {
      if (this.state !== "hidden") {
        this.state = "hidden"
        this.pageTurnAsked = false
        this.setShown(false)
        this.retry.hide()
      }
      return
    }
    if (this.state === "hidden") {
      this.layout(true)
      this.setShown(true)
      print("[BalloonLevel] Balloon: pop the balloons before the parcel blows away. 3, 2, 1...")
      this.startCountdown()
    }
    this.layout(false)
    const light = this.shadows.lightAt(0, 0)
    this.lr = light.x
    this.lg = light.y
    this.lb = light.z
    const tint = new vec4(this.lr, this.lg, this.lb, 1)
    for (const l of this.layers) l.mat.mainPass.baseColor = tint

    switch (this.state) {
      case "countdown":
        if (this.sfx) this.sfx.tickCountdown(this.timer)
        this.timer -= dt
        // Waiting off-screen on the left until "go".
        this.px = this.entryX
        this.py = this.fy(this.startV) + Math.sin(this.time * 1.6) * this.fh * 0.006
        this.pa = Math.sin(this.time * 1.1) * 0.03
        if (this.timer <= 0) {
          this.state = "flying"
          this.vx = this.entrySpeed * this.fw
          print("[BalloonLevel] Go! Pop the balloons.")
        }
        break
      case "flying":
        this.checkPops()
        this.simulate(dt)
        this.checkEnd(dt)
        break
      case "won":
        this.simulate(dt)
        this.timer -= dt
        if (this.timer <= 0 && !this.turnPageAfterWin()) this.startCountdown()
        break
      case "lost":
        this.simulate(dt)
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
    }
    this.updateBalloons(dt)
    this.draw()
    this.retry.update(this.state === "lost" ? this.timer : 0)
  }

  private turnPageAfterWin(): boolean {
    if (this.pageTurnAsked) return true
    if (!this.autoTurnOnWin || !this.popUpBook) return false
    this.pageTurnAsked = this.popUpBook.turnToNextPage(Math.max(0.3, this.autoTurnTime) * 1000)
    if (this.pageTurnAsked) print("[BalloonLevel] Won: turning to the next page.")
    return this.pageTurnAsked
  }

  // ---------- the parcel (2D rigid body) ----------

  private liftCount(): number {
    let n = 0
    for (const b of this.balloons) if (b.phase === "up") n++
    return n
  }

  /** Where balloon i's string is tied: a point on the parcel's top edge, board cm. */
  private tiePoint(i: number): number[] {
    const lx = RIG[i].attach * this.boxW
    const ly = this.boxH * 0.5
    const c = Math.cos(this.pa)
    const s = Math.sin(this.pa)
    return [this.px + lx * c - ly * s, this.py + lx * s + ly * c]
  }

  private simulate(dt: number): void {
    const steps = 4
    const h = dt / steps
    const g = this.gravity * this.fh
    const w = this.boxW
    const bh = this.boxH
    // Mass 1; moment of inertia of a solid box.
    const inertia = (w * w + bh * bh) / 12
    for (let step = 0; step < steps; step++) {
      const n = this.liftCount()
      // Reaching the frame's right edge on its balloons: a gust takes it away for good.
      if (!this.exiting && n > 0 && this.px + this.rigHalfW * 0.8 >= this.fw * 0.5) {
        this.exiting = true
        print("[BalloonLevel] The parcel reached the right edge: a gust takes it away.")
      }
      const gust = 1 + 0.15 * Math.sin(this.time * 0.7)
      let wind = this.windSpeed * this.fw * gust
      if (this.exiting) wind = this.exitSpeed * this.fw
      else if (this.px < this.fx(this.startU)) wind = Math.max(wind, this.entrySpeed * this.fw)
      const drag = this.balloonDrag * n
      const air = 0.3
      // Each intact balloon pulls straight up at its tie point; the breeze drags the balloons (and so the parcel).
      const lift = this.balloonLift * g
      const ax = drag * (wind - this.vx) - air * this.vx
      const ay = n * lift - g - (drag + air) * this.vy + (n > 0 ? Math.sin(this.time * 1.1) * g * 0.02 : 0)
      let torque = 0
      const c = Math.cos(this.pa)
      const s = Math.sin(this.pa)
      for (let i = 0; i < this.balloons.length; i++) {
        if (this.balloons[i].phase !== "up") continue
        // Lever arm of an upward pull at the tie point (the tie point's x from the centre).
        const rx = RIG[i].attach * w * c - bh * 0.5 * s
        torque += rx * lift
      }
      const alpha = torque / inertia - (this.spinDamping + drag * 0.2) * this.pw
      this.vx += ax * h
      this.vy += ay * h
      this.pw += alpha * h
      this.px += this.vx * h
      this.py += this.vy * h
      this.pa += this.pw * h
      this.collideGround(inertia, h)
    }
  }

  /**
   * The parcel's four corners against the meadow: push out, bounce a little, rub with friction. Every touching
   * corner gets its impulse each pass (so a box lying flat on two corners settles instead of rocking), and a
   * parcel lying on the meadow loses its leftover jiggle (rolling resistance).
   */
  private collideGround(inertia: number, h: number): void {
    const hw = this.boxW * 0.5
    const hh = this.boxH * 0.5
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]
    let touching = false
    for (let iter = 0; iter < 3; iter++) {
      const c = Math.cos(this.pa)
      const s = Math.sin(this.pa)
      // Push out by the deepest corner.
      let maxPen = 0
      for (const [cx, cy] of corners) {
        const pen = this.groundY(this.px + cx * c - cy * s) - (this.py + cx * s + cy * c)
        if (pen > maxPen) maxPen = pen
      }
      if (maxPen > 0) this.py += maxPen
      // Impulses at every corner on (or within a hair of) the soil.
      const slop = this.boxH * 0.02
      for (const [cx, cy] of corners) {
        const rx = cx * c - cy * s
        const ry = cx * s + cy * c
        if (this.groundY(this.px + rx) - (this.py + ry) < -slop) continue
        touching = true
        const cvx = this.vx - this.pw * ry
        const cvy = this.vy + this.pw * rx
        if (cvy >= 0) continue
        const e = iter === 0 && cvy < -this.fh * 0.1 ? this.bounce : 0
        const jn = (-(1 + e) * cvy) / (1 + (rx * rx) / inertia)
        this.vy += jn
        this.pw += (rx * jn) / inertia
        const jtMax = this.friction * jn
        let jt = -cvx / (1 + (ry * ry) / inertia)
        jt = Math.max(-jtMax, Math.min(jtMax, jt))
        this.vx += jt
        this.pw += (-ry * jt) / inertia
      }
    }
    if (touching) {
      this.touchedAt = this.time
      const damp = Math.exp(-6 * h)
      this.pw *= damp
      this.vx *= damp
    }
  }

  private checkEnd(dt: number): void {
    const n = this.liftCount()
    const resting =
      this.time - this.touchedAt < 0.1 &&
      Math.abs(this.vx) + Math.abs(this.vy) < this.fh * 0.03 &&
      Math.abs(this.pw) < 0.3
    this.stillFor = resting ? this.stillFor + dt : 0
    if (n === 0 && this.stillFor > 0.4) {
      this.state = "won"
      this.timer = 2.5
      print("[BalloonLevel] The parcel landed: success!")
      if (this.sfx) this.sfx.playSuccess()
      return
    }
    // Fail: the parcel and its balloons have left the screen (right, back out left, or up).
    const r = this.rigHalfW
    if (this.px - r > this.halfW || this.px < this.entryX - this.boxW || this.py - this.boxH > this.halfH) {
      this.state = "lost"
      this.timer = RETRY_DELAY + 3
      this.retry.raise()
      print("[BalloonLevel] The parcel blew away: fail.")
      if (this.sfx) this.sfx.playFail()
    }
  }

  // ---------- balloons ----------

  /** A finger-tip shadow inside a balloon pops it. */
  private checkPops(): void {
    for (let i = 0; i < this.balloons.length; i++) {
      const b = this.balloons[i]
      if (b.phase !== "up") continue
      const tie = this.tiePoint(i)
      const s = this.balloonK * RIG[i].size
      const c = Math.cos(-b.ang)
      const sn = Math.sin(-b.ang)
      let hit = false
      for (let hand = 0; hand < 2 && !hit; hand++) {
        if (!this.shadows.isHandShown(hand)) continue
        for (const f of FINGER_STARTS) {
          for (const j of [f + 3, f + 4]) {
            const p = this.shadows.getShadowJoint(hand, j)
            // Into the balloon art's pixels.
            const dx = p[0] - tie[0]
            const dy = p[1] - tie[1]
            const lx = dx * c - dy * sn
            const ly = dx * sn + dy * c
            const ax = BALLOON_TIE.x + lx / s
            const ay = BALLOON_TIE.y - ly / s
            const m = Math.max(0.5, p[2]) / s
            const ex = (ax - BALLOON_BODY.cx) / (BALLOON_BODY.rx + m)
            const ey = (ay - BALLOON_BODY.cy) / (BALLOON_BODY.ry + m)
            if (ex * ex + ey * ey <= 1) {
              hit = true
              break
            }
          }
          if (hit) break
        }
      }
      if (hit) this.pop(i)
    }
  }

  private pop(i: number): void {
    const b = this.balloons[i]
    if (!b || b.phase !== "up") return
    b.phase = "popping"
    b.t = 0
    if (this.sfx) this.sfx.playBalloonPop()
    print("[BalloonLevel] Pop! " + this.liftCount() + " left.")
  }

  private updateBalloons(dt: number): void {
    for (let i = 0; i < this.balloons.length; i++) {
      const b = this.balloons[i]
      b.t += dt
      if (b.phase === "up" || b.phase === "popping") {
        // Buoyant: each balloon stays near its own lean whatever the parcel does, sways a little, and lags
        // a little when the parcel swings.
        const rest = (-RIG[i].lean * Math.PI) / 180 + Math.sin(this.time * 1.3 + i * 1.7) * 0.05
        b.spin += (-(b.ang - rest) * 30 - b.spin * 5 + this.pw * 3) * dt
        b.ang += b.spin * dt
      }
      if (b.phase === "popping") {
        const frame = Math.floor(b.t / POP_FRAME_TIME)
        if (frame < 4) {
          this.setTexture(b.art, this.popTexture(frame))
        } else {
          // The limp string drops away from where the balloon was.
          b.phase = "falling"
          b.t = 0
          const tie = this.tiePoint(i)
          b.x = tie[0]
          b.y = tie[1]
          b.vx = this.vx
          b.vy = this.vy
          b.fa = b.ang
          b.fs = (Math.random() - 0.5) * 3
          this.setTexture(b.art, this.popTexture(4))
        }
      } else if (b.phase === "falling") {
        b.vy -= this.gravity * this.fh * 0.6 * dt
        b.vx *= Math.exp(-1.5 * dt)
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.fa += b.fs * dt
        if (b.t > 3 || b.y < -this.halfH - this.fh * 0.3) b.phase = "gone"
      }
    }
  }

  // ---------- drawing ----------

  private draw(): void {
    const z = 0.07
    // The cat watches the parcel: it turns to face it, and tips its head back a little as it climbs.
    const catX = this.fx(this.catPosition)
    const catY = this.groundY(catX)
    if (this.px > catX + 2) this.catRight = true
    else if (this.px < catX - 2) this.catRight = false
    const catK = (this.catSize * this.fh) / CAT_PX.h
    const look = Math.max(-0.08, Math.min(0.08, ((this.py - catY) / this.fh - 0.45) * 0.2))
    this.sprite(this.cat, CAT_PX.w, CAT_PX.h, CAT_FEET.x, CAT_FEET.y, catX, catY, catK, this.catRight ? look : -look, !this.catRight, z)

    // The parcel (the art's box is drawn tilted: turn it level).
    const tilt = (GIFT_BOX.tiltDeg * Math.PI) / 180
    this.sprite(this.gift, GIFT_PX.w, GIFT_PX.h, GIFT_BOX.cx, GIFT_BOX.cy, this.px, this.py, this.giftK, this.pa + tilt, false, z)

    for (let i = 0; i < this.balloons.length; i++) {
      const b = this.balloons[i]
      const s = this.balloonK * RIG[i].size
      if (b.phase === "up" || b.phase === "popping") {
        const tie = this.tiePoint(i)
        this.sprite(b.art, BALLOON_PX.w, BALLOON_PX.h, BALLOON_TIE.x, BALLOON_TIE.y, tie[0], tie[1], s, b.ang, false, z)
      } else if (b.phase === "falling") {
        this.sprite(b.art, BALLOON_PX.w, BALLOON_PX.h, BALLOON_TIE.x, BALLOON_TIE.y, b.x, b.y, s, b.fa, false, z)
      } else {
        this.clear(b.art)
      }
    }

    this.verts.length = 0
    this.idx.length = 0
    if (this.state === "countdown") {
      const d = Math.max(1, Math.min(3, Math.ceil(this.timer)))
      this.digit(d, 0, countdownY(this.board, this.digitHeight), this.digitHeight)
    }
    replaceMesh(this.fxBuilder, this.verts, this.idx)
  }

  private digit(d: number, cx: number, y0: number, h: number): void {
    const strokes = GLYPHS[d]
    if (!strokes) return
    const t = h * 0.12
    const x0 = cx - 0.3 * h
    for (const stroke of strokes) {
      for (let i = 0; i < stroke.length; i++) {
        const x = x0 + stroke[i][0] * h
        const y = y0 + stroke[i][1] * h
        this.disc(x, y, t * 0.5, 0.5)
        if (i > 0) this.line(x0 + stroke[i - 1][0] * h, y0 + stroke[i - 1][1] * h, x, y, t, 0.5)
      }
    }
  }

  private line(x0: number, y0: number, x1: number, y1: number, thick: number, shade: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
    const nx = (-dy / len) * thick * 0.5
    const ny = (dx / len) * thick * 0.5
    this.poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], shade)
  }

  /** Shadow colour: the lamp's light darkened (keeps its hue under Min blending). */
  private vertex(x: number, y: number, shade: number): number {
    const i = this.verts.length / FLOATS_PER_VERTEX
    pushVertex(this.verts, x, y, 0.12, 0, 0, this.lr * shade, this.lg * shade, this.lb * shade, 1)
    return i
  }

  private poly(pts: number[][], shade: number): void {
    const first = this.vertex(pts[0][0], pts[0][1], shade)
    let prev = this.vertex(pts[1][0], pts[1][1], shade)
    for (let i = 2; i < pts.length; i++) {
      const cur = this.vertex(pts[i][0], pts[i][1], shade)
      this.tri(first, prev, cur)
      prev = cur
    }
  }

  private disc(cx: number, cy: number, r: number, shade: number): void {
    const pts: number[][] = []
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    this.poly(pts, shade)
  }

  private tri(a: number, b: number, c: number): void {
    const ax = this.verts[a * FLOATS_PER_VERTEX]
    const ay = this.verts[a * FLOATS_PER_VERTEX + 1]
    const bx = this.verts[b * FLOATS_PER_VERTEX]
    const by = this.verts[b * FLOATS_PER_VERTEX + 1]
    const cx = this.verts[c * FLOATS_PER_VERTEX]
    const cy = this.verts[c * FLOATS_PER_VERTEX + 1]
    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (cross >= 0) this.idx.push(a, b, c)
    else this.idx.push(a, c, b)
  }
}
