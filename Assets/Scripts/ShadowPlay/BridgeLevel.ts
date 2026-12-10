/**
 * BridgeLevel: test build of GDD Level 1 "Bridge" on the Shadow Play screen.
 *
 * Everything is drawn as shadow (Min blending, like the hand shadows), on layers of tissue paper:
 *  - The play paper: two cliffs with a gap, an exit flag, the lorry, gulls and a small 3-2-1 countdown.
 *  - Behind it, two sheets further back, each with water on it. Every extra sheet of tissue between a layer
 *    and you makes its shadows lighter and softer, and the layers sit at real depths, so moving your head
 *    shows parallax.
 * Shadows keep the light's hue (they are the light, darkened) and have a small soft drop-off at the edge.
 * When the book opens on `page` (default the first page), the scene shows, counts down from three,
 * and the lorry drives right.
 *
 * Physics (Lens Studio rigid bodies, real gravity, in board cm on the screen plane):
 *  - Lorry: a dynamic body (a capsule under the chassis acts like the wheels). Its engine pushes the
 *    velocity toward cruising speed only while the wheels touch something; in the air it just flies.
 *  - Cliffs: static box colliders.
 *  - Hands: one kinematic capsule per finger bone and palm edge, following the projected hand shadows
 *    with the shadow's own radius, so what you see is what is solid (GDD 4.2).
 *  - Everything is kept on the screen plane each frame (no z motion, rotation about z only).
 * Win: the lorry reaches the flag. Fail: it falls into the sea. Either way it resets and counts down.
 */
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, PALM_LOOP} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"

type State = "hidden" | "countdown" | "driving" | "won" | "fell"

/** Points along a circular arc, angles in degrees (y up), in digit units (1 = digit height). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number = 14): number[][] {
  const pts: number[][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

/**
 * Smooth countdown numerals: each is a list of strokes (polylines) in digit units, origin at the
 * bottom-left, height 1, width about 0.6. Drawn as round-capped lines, like a clean sans-serif.
 */
const GLYPHS: {[d: number]: number[][][]} = {
  1: [[[0.14, 0.8], [0.36, 1.0], [0.36, 0.0]]],
  2: [arc(0.3, 0.73, 0.23, 165, -35).concat([[0.06, 0.0], [0.56, 0.0]])],
  3: [arc(0.29, 0.77, 0.2, 155, -90).concat(arc(0.29, 0.3, 0.27, 90, -155).slice(1))]
}

/** One sheet of tissue paper with shadows on it. */
interface Layer {
  /** Distance behind the play paper, cm (0 = the play paper). */
  depth: number
  /** Sheets of tissue between this layer and the viewer, beyond the play paper (0 = the play paper). */
  sheets: number
  obj: SceneObject
  builder: MeshBuilder
  visual: RenderMeshVisual
  verts: number[]
  idx: number[]
}

interface BoneCollider {
  hand: number
  a: number
  b: number
  tr: Transform
  shape: CapsuleShape
  body: BodyComponent
}

@component
export class BridgeLevel extends BaseScriptComponent {
  @input board: ShadowBoard
  @input shadows: ShadowRenderer

  @input
  @allowUndefined
  @hint("The pop-up book. The level only runs while the book is open on Page. Empty = always running.")
  popUpBook: PopUpBookMain

  @input
  @hint("Unlit vertex-colour material with Min blending (use the same one as the hand shadows: ShadowCast).")
  shadowMaterial: Material

  @input
  @hint("Book spread the level lives on (1 = first page).")
  page: number = 1

  @input
  @hint("Gap between the cliffs, cm on the screen.")
  gapWidth: number = 44

  @input
  @hint("Cliff top height above the bottom of the screen, as a fraction of the screen height.")
  cliffHeight: number = 0.5

  @input
  @hint("Lorry cruising speed, cm per second on the screen.")
  lorrySpeed: number = 16

  @input
  @hint("Engine power (kg cm^2/s^3). Drive force = power / speed, so it pulls hard from standstill and less as it speeds up. Friction stays real.")
  enginePower: number = 60000

  @input
  @hint("Tyre grip: the most drive force the wheels can put down, as a multiple of the lorry's weight.")
  tyreGrip: number = 1.2

  @input
  @hint("Lorry length, cm on the screen.")
  lorryLength: number = 16

  @input
  @hint("Lorry mass, kg (heavier = pushed around less by the hand colliders).")
  lorryMass: number = 4

  @input
  @hint("How far forward the lorry's centre of mass sits (engine and cab), as a fraction of half its length. 0 = balanced; higher = dives nose-first off the edge.")
  frontWeight: number = 0.45

  @input
  @hint("Sea level above the bottom of the screen, as a fraction of the screen height (kept inside the light).")
  seaHeight: number = 0.2

  @input
  @hint("Countdown digit height, cm on the screen.")
  digitHeight: number = 8

  @input
  @hint("Near water sheet: distance behind the play paper, cm.")
  nearWaterDepth: number = 12

  @input
  @hint("Far water sheet: distance behind the play paper, cm.")
  farWaterDepth: number = 30

  @input
  @hint("How much each extra sheet of tissue lightens the shadows behind it (0 = none, 1 = gone).")
  tissueFade: number = 0.3

  @input
  @hint("Soft drop-off at the edge of the shadows on the play paper, cm. Each sheet further back is softer.")
  edgeSoftness: number = 0.6

  @input
  @hint("Show the physics colliders (debug).")
  debugColliders: boolean = false

  private playLayer: Layer
  private nearLayer: Layer
  private farLayer: Layer
  private layers: Layer[] = []
  /** The layer being drawn: its tissue lightening and edge softness. */
  private sheetFade = 0
  private feather = 0
  /** The light on the paper: shadows are this colour darkened, so they keep its hue under Min blending. */
  private light = new vec3(1, 1, 1)
  private physicsRoot: SceneObject
  private lorryTr: Transform
  private lorry: BodyComponent
  private lorryRadius = 2.5
  private leftCliff: ColliderComponent
  private rightCliff: ColliderComponent
  private cliffKey = ""
  private bones: BoneCollider[] = []
  private verts: number[] = []
  private idx: number[] = []
  private state: State = "hidden"
  private timer = 0
  private time = 0
  private groundedAt = -1
  /** Wheel speed the engine drives at (cm/s); rolling wheels don't slide, so friction can't scrub it off. */

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    const boardObj = this.board.getSceneObject()
    // Same render layer as the hand shadows (Min blending: order between shadows doesn't matter), the
    // sheets behind just before them.
    this.farLayer = this.makeLayer("BridgeFarWater", this.farWaterDepth, 2, 6)
    this.nearLayer = this.makeLayer("BridgeNearWater", this.nearWaterDepth, 1, 6)
    this.playLayer = this.makeLayer("BridgeLevel", 0, 0, 7)

    // Physics lives in board space (x right, y up, the screen plane at z = 0).
    this.physicsRoot = global.scene.createSceneObject("BridgePhysics")
    this.physicsRoot.setParent(boardObj)
    this.physicsRoot.enabled = false

    this.leftCliff = this.makeStatic("LeftCliff")
    this.rightCliff = this.makeStatic("RightCliff")
    this.makeLorry()
    this.makeHandColliders()

    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private makeLayer(name: string, depth: number, sheets: number, order: number): Layer {
    const obj = global.scene.createSceneObject(name)
    obj.setParent(this.board.getSceneObject())
    obj.getTransform().setLocalPosition(new vec3(0, 0, 0.08))
    const builder = createFlatBuilder()
    const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
    if (this.shadowMaterial) visual.mainMaterial = this.shadowMaterial
    visual.setRenderOrder(this.board.isPinned ? order : order - 5)
    visual.enabled = false
    const layer: Layer = {depth, sheets, obj, builder, visual, verts: [], idx: []}
    this.layers.push(layer)
    return layer
  }

  /**
   * Places the sheets behind the paper at their depths, scaled so that from where the viewer is now they
   * line up with the paper; moving your head then shows the parallax.
   */
  private layoutLayers(): void {
    let eye = new vec3(0, 0, 60)
    const cam = WorldCameraFinderProvider.getInstance()
    if (cam) eye = this.board.getTransform().getInvertedWorldTransform().multiplyPoint(cam.getWorldPosition())
    const toward = eye.z >= 0 ? 1 : -1
    const dist = Math.max(20, Math.abs(eye.z))
    for (const layer of this.layers) {
      if (layer.depth <= 0) continue
      const k = (dist + layer.depth) / dist
      const tr = layer.obj.getTransform()
      tr.setLocalPosition(new vec3(eye.x * (1 - k), eye.y * (1 - k), 0.08 - layer.depth * toward))
      tr.setLocalScale(new vec3(k, k, 1))
    }
  }

  private setLayersVisible(on: boolean): void {
    for (const layer of this.layers) layer.visual.enabled = on
  }

  private makeStatic(name: string): ColliderComponent {
    const o = global.scene.createSceneObject(name)
    o.setParent(this.physicsRoot)
    const col = o.createComponent("Physics.ColliderComponent") as ColliderComponent
    col.fitVisual = false
    col.shape = Shape.createBoxShape()
    col.debugDrawEnabled = this.debugColliders
    return col
  }

  private makeLorry(): void {
    const o = global.scene.createSceneObject("Lorry")
    o.setParent(this.physicsRoot)
    this.lorryTr = o.getTransform()
    const body = o.createComponent("Physics.BodyComponent") as BodyComponent
    body.fitVisual = false
    // A capsule along the chassis: rolls over bumps and joints like wheels, tips when unsupported.
    this.lorryRadius = this.lorryLength * 0.16
    const shape = Shape.createCapsuleShape()
    shape.axis = Axis.X
    shape.radius = this.lorryRadius
    shape.length = Math.max(0.1, this.lorryLength - 2 * this.lorryRadius)
    body.shape = shape
    body.mass = this.lorryMass
    body.damping = 0.05
    body.angularDamping = 0.6
    body.dynamic = true
    body.debugDrawEnabled = this.debugColliders
    body.onCollisionEnter.add(() => (this.groundedAt = this.time))
    body.onCollisionStay.add(() => (this.groundedAt = this.time))
    this.lorry = body
  }

  private makeHandColliders(): void {
    const pairs: number[][] = []
    for (const s of FINGER_STARTS) {
      const chain = [0, s, s + 1, s + 2, s + 3, s + 4]
      for (let i = 0; i < chain.length - 1; i++) pairs.push([chain[i], chain[i + 1]])
    }
    for (let i = 0; i < PALM_LOOP.length; i++) pairs.push([PALM_LOOP[i], PALM_LOOP[(i + 1) % PALM_LOOP.length]])
    for (let hand = 0; hand < 2; hand++) {
      for (const [a, b] of pairs) {
        const o = global.scene.createSceneObject("HandBone" + hand + "_" + a + "_" + b)
        o.setParent(this.physicsRoot)
        const body = o.createComponent("Physics.BodyComponent") as BodyComponent
        body.fitVisual = false
        body.dynamic = false // kinematic: moved by the hand, pushes the lorry
        const shape = Shape.createCapsuleShape()
        shape.axis = Axis.X
        shape.radius = 1
        shape.length = 1
        body.shape = shape
        body.debugDrawEnabled = this.debugColliders
        this.bones.push({hand, a, b, tr: o.getTransform(), shape, body})
      }
    }
  }

  // ---------- layout (board cm) ----------

  private get halfW(): number {
    return this.board.width * 0.5
  }
  private get halfH(): number {
    return this.board.height * 0.5
  }
  private get cliffTop(): number {
    return -this.halfH + this.board.height * this.cliffHeight
  }
  private get startX(): number {
    return -this.halfW + 6 + this.lorryLength * 0.5
  }
  private get exitX(): number {
    return this.halfW - 12
  }

  /** Sizes the cliff boxes to the current screen (it is only known once the board has pinned). */
  private layoutCliffs(): void {
    const key = this.board.width.toFixed(1) + "x" + this.board.height.toFixed(1) + "/" + this.gapWidth
    if (key === this.cliffKey) return
    this.cliffKey = key
    const hw = this.halfW
    const g = this.gapWidth * 0.5
    const bottom = -this.halfH - 30
    const top = this.cliffTop
    const w = hw + 10 - g
    for (const [col, sign] of [[this.leftCliff, -1], [this.rightCliff, 1]] as [ColliderComponent, number][]) {
      const box = Shape.createBoxShape()
      box.size = new vec3(w, top - bottom, 20)
      col.shape = box
      col.getSceneObject().getTransform().setLocalPosition(new vec3(sign * (g + w / 2), (top + bottom) / 2, 0))
    }
  }

  // ---------- game loop ----------

  private isActive(): boolean {
    if (!this.board || !this.shadows) return false
    if (!this.popUpBook) return true
    return this.popUpBook.getSpreadIndex() === this.page
  }

  /** Puts the lorry back at the start of the left ledge, at rest. It stays a dynamic body throughout. */
  private parkLorry(): void {
    this.lorryTr.setLocalPosition(new vec3(this.startX, this.cliffTop + this.lorryRadius + 0.05, 0))
    this.lorryTr.setLocalRotation(quat.quatIdentity())
    this.lorry.clearMotion()
    this.lorry.velocity = vec3.zero()
    this.lorry.angularVelocity = vec3.zero()
  }

  private startCountdown(): void {
    this.parkLorry()
    this.state = "countdown"
    this.timer = 3
  }

  private tick(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.time += dt
    if (!this.isActive()) {
      if (this.state !== "hidden") {
        this.state = "hidden"
        this.setLayersVisible(false)
        this.physicsRoot.enabled = false
      }
      return
    }
    if (this.state === "hidden") {
      this.layoutCliffs()
      this.layoutLayers()
      this.setLayersVisible(true)
      this.physicsRoot.enabled = true
      print("[BridgeLevel] Bridge: 3, 2, 1...")
      this.startCountdown()
    }
    this.layoutCliffs()
    this.updateHandColliders()

    switch (this.state) {
      case "countdown":
        // Parked on the ledge: gravity and friction hold it, the engine is off.
        this.timer -= dt
        if (this.timer <= 0) {
          this.state = "driving"
          this.groundedAt = this.time
          print("[BridgeLevel] Go!")
        }
        break
      case "driving":
        this.drive(dt)
        break
      case "won":
        // Engine off: friction brings it to a stop.
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
      case "fell":
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
    }
    this.keepOnPlane()
    this.draw()
  }

  /** Wheels on something: a recent contact, or resting (no vertical motion) as a fallback. */
  private get grounded(): boolean {
    return this.time - this.groundedAt < 0.12 || Math.abs(this.lorry.velocity.y) < 1.5
  }

  private drive(dt: number): void {
    // Front-heavy: the physics body's centre of mass is its middle, so add the turning effect of the
    // weight sitting forward of it (weight x offset, x cos(tilt)). On the ground the road pushes back;
    // once the front is over the edge, the nose drops first.
    if (this.frontWeight > 0) {
      const offset = this.frontWeight * this.lorryLength * 0.5
      const torque = this.lorryMass * 980 * offset * Math.cos(this.lorryAngle())
      this.lorry.addTorque(new vec3(0, 0, -torque), Physics.ForceMode.Force)
    }
    if (this.grounded) {
      // Constant engine power through the wheels (only with ground contact): F = P / v, limited by tyre
      // grip, and a governor cuts the power at cruising speed. Friction, gravity and momentum are all
      // left to the physics engine.
      const v = this.lorry.velocity
      const speed = Math.max(1, v.x)
      if (v.x < this.lorrySpeed) {
        const grip = this.tyreGrip * this.lorryMass * 980
        const force = Math.min(grip, this.enginePower / speed)
        // Push along the lorry's own forward direction, so it climbs and descends slopes properly.
        const a = this.lorryAngle()
        this.lorry.addForce(new vec3(Math.cos(a) * force, Math.sin(a) * force, 0), Physics.ForceMode.Force)
      }
    }

    const p = this.lorryTr.getLocalPosition()
    if (p.x >= this.exitX && p.y >= this.cliffTop - 1) {
      this.state = "won"
      this.timer = 2.2
      print("[BridgeLevel] The lorry made it across!")
    } else if (p.y < -this.halfH + this.board.height * this.seaHeight - 4) {
      this.state = "fell"
      this.timer = 1.4
      print("[BridgeLevel] Splash! The lorry fell into the sea.")
    }
  }

  /** 2D on the screen: no motion out of the plane, rotation about the screen normal only. */
  private keepOnPlane(): void {
    const v = this.lorry.velocity
    if (v.z !== 0) this.lorry.velocity = new vec3(v.x, v.y, 0)
    const w = this.lorry.angularVelocity
    if (w.x !== 0 || w.y !== 0) this.lorry.angularVelocity = new vec3(0, 0, w.z)
    const p = this.lorryTr.getLocalPosition()
    if (Math.abs(p.z) > 0.05) this.lorryTr.setLocalPosition(new vec3(p.x, p.y, 0))
    const e = this.lorryTr.getLocalRotation().toEulerAngles()
    if (Math.abs(e.x) > 0.01 || Math.abs(e.y) > 0.01) {
      this.lorryTr.setLocalRotation(quat.angleAxis(this.lorryAngle(), vec3.forward()))
    }
  }

  /** Lorry rotation about the screen normal, radians (from its forward axis). */
  private lorryAngle(): number {
    const r = this.lorryTr.getLocalRotation().multiplyVec3(vec3.right())
    return Math.atan2(r.y, r.x)
  }

  /** Moves the kinematic bone capsules onto the projected hand shadows. */
  private updateHandColliders(): void {
    for (const bone of this.bones) {
      const shown = this.shadows.isHandShown(bone.hand)
      if (bone.body.enabled !== shown) bone.body.enabled = shown
      if (!shown) continue
      const a = this.shadows.getShadowJoint(bone.hand, bone.a)
      const b = this.shadows.getShadowJoint(bone.hand, bone.b)
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const len = Math.sqrt(dx * dx + dy * dy)
      const r = Math.max(0.3, Math.min(a[2], b[2]))
      // Reassign the shape only when its size really changes (cheap otherwise).
      if (Math.abs(bone.shape.length - len) > 0.15 || Math.abs(bone.shape.radius - r) > 0.1) {
        bone.shape.length = Math.max(0.01, len)
        bone.shape.radius = r
        bone.body.shape = bone.shape
      }
      bone.tr.setLocalPosition(new vec3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0))
      bone.tr.setLocalRotation(quat.angleAxis(Math.atan2(dy, dx), vec3.forward()))
    }
  }

  // ---------- drawing (all shadow-black) ----------

  private draw(): void {
    this.light = this.shadows ? this.shadows.lightAt(0, 0) : new vec3(1, 1, 1)
    this.drawPlay()
    this.drawWater()
  }

  /** Starts drawing onto a sheet: its tissue lightening and edge softness apply to everything drawn. */
  private begin(layer: Layer): void {
    this.verts = layer.verts
    this.idx = layer.idx
    this.verts.length = 0
    this.idx.length = 0
    this.sheetFade = 1 - Math.pow(1 - Math.max(0, Math.min(1, this.tissueFade)), layer.sheets)
    this.feather = this.edgeSoftness * (1 + layer.sheets * 1.5)
  }

  private end(layer: Layer): void {
    replaceMesh(layer.builder, this.verts, this.idx)
  }

  /** The play paper: cliffs, flag, gulls, lorry and countdown. */
  private drawPlay(): void {
    this.begin(this.playLayer)
    const hw = this.halfW
    const hh = this.halfH
    const top = this.cliffTop
    const g = this.gapWidth * 0.5
    const bottom = -hh - 2

    // Cliffs, with a ragged rock face on the gap side.
    this.poly([[-hw - 2, bottom], [-g - 3, bottom], [-g - 1, top - 14], [-g + 0.6, top - 7], [-g, top], [-hw - 2, top]], 0)
    this.poly([[g + 3, bottom], [hw + 2, bottom], [hw + 2, top], [g, top], [g - 0.6, top - 7], [g + 1, top - 14]], 0)

    // Exit flag on the right cliff.
    const fx = this.exitX + 4
    this.rect(fx - 0.4, top, fx + 0.4, top + 14, 0)
    const wave = Math.sin(this.time * 4) * 0.8
    this.poly([[fx + 0.4, top + 14], [fx + 7, top + 11.5 + wave], [fx + 0.4, top + 9]], 0)

    this.drawGulls()

    this.drawLorry()

    // Countdown: small shadow digit at the top middle.
    if (this.state === "countdown") {
      const d = Math.max(1, Math.min(3, Math.ceil(this.timer)))
      // Below the light's soft top edge, in the lit part of the screen.
      this.digit(d, 0, hh - Math.max(16, hh * 0.5) - this.digitHeight, this.digitHeight)
    }
    this.end(this.playLayer)
  }

  /**
   * Rough sea on the two sheets behind the paper: two waves on each, sliding opposite ways, with a faster
   * ripple on top for chop. The tissue in front lightens and softens them, the far sheet more.
   */
  private drawWater(): void {
    const sea = -this.halfH + this.board.height * this.seaHeight
    const w = this.halfW + 25
    const bottom = -this.halfH - 25
    const sheets = [
      {layer: this.farLayer, waves: [{shade: 0.45, speed: -2.3, lift: 4.2, amp: 1.3}, {shade: 0.3, speed: 0.9, lift: 2.4, amp: 1.6}]},
      {layer: this.nearLayer, waves: [{shade: 0.35, speed: -1.3, lift: 0.6, amp: 1.6}, {shade: 0.15, speed: 1.7, lift: -1.2, amp: 1.8}]}
    ]
    let l = 0
    for (const sheet of sheets) {
      this.begin(sheet.layer)
      for (const W of sheet.waves) {
        const base = sea - 4 + W.lift
        const pts: number[][] = []
        const n = 60
        for (let i = 0; i <= n; i++) {
          const x = -w + (2 * w * i) / n
          const swell = Math.sin(x * 0.35 + this.time * W.speed + l * 1.7)
          const chop = 0.35 * Math.sin(x * 1.1 - this.time * W.speed * 1.8 + l)
          pts.push([x, base + W.amp * (swell + chop)])
        }
        this.strip(pts, bottom, W.shade)
        l++
      }
      this.end(sheet.layer)
    }
  }

  private drawLorry(): void {
    const L = this.lorryLength
    const p = this.lorryTr.getLocalPosition()
    const ang = this.lorryAngle()
    const c = Math.cos(ang)
    const s = Math.sin(ang)
    const wr = L * 0.11
    const g0 = -this.lorryRadius // ground line under the wheels, in the body frame
    const xf = (px: number, py: number): number[] => [p.x + px * c - (py + g0) * s, p.y + px * s + (py + g0) * c]
    const box = (x0: number, y0: number, x1: number, y1: number): void => {
      this.poly([xf(x0, y0), xf(x1, y0), xf(x1, y1), xf(x0, y1)], 0)
    }
    box(-L * 0.5, wr * 1.1, L * 0.18, wr * 1.1 + L * 0.36) // cargo box
    box(L * 0.2, wr * 1.1, L * 0.46, wr * 1.1 + L * 0.26) // cab
    this.poly([xf(L * 0.2, wr * 1.1 + L * 0.26), xf(L * 0.4, wr * 1.1 + L * 0.26), xf(L * 0.2, wr * 1.1 + L * 0.33)], 0)
    box(-L * 0.5, wr * 0.9, L * 0.5, wr * 1.4) // chassis
    for (const wx of [-L * 0.3, L * 0.3]) {
      const q = xf(wx, wr)
      this.disc(q[0], q[1], wr, 0)
    }
  }

  /** A few seagulls gliding across the sky, flapping now and then, wrapping round at the edges. */
  private drawGulls(): void {
    const hw = this.halfW
    const skyLow = this.cliffTop + 14
    const skyHigh = this.halfH - 22
    const gulls = [
      {speed: 7, height: 0.75, phase: 0.0, size: 2.6, flap: 5.5},
      {speed: 5, height: 0.45, phase: 0.37, size: 2.1, flap: 6.5},
      {speed: 9, height: 0.9, phase: 0.71, size: 1.8, flap: 7.5}
    ]
    const span = this.board.width + 40
    for (const gull of gulls) {
      let x = (this.time * gull.speed + gull.phase * span) % span
      x = x - hw - 20
      const y = skyLow + (skyHigh - skyLow) * gull.height + 1.5 * Math.sin(this.time * 0.8 + gull.phase * 9)
      // Flap in bursts, glide in between.
      const burst = Math.max(0, Math.sin(this.time * 0.9 + gull.phase * 7))
      const beat = Math.sin(this.time * gull.flap + gull.phase * 5) * burst
      const s = gull.size
      const tipY = y + s * (0.45 + 0.55 * beat)
      const elbowY = y + s * (0.35 - 0.25 * beat)
      const t = Math.max(0.25, s * 0.14)
      // "M" silhouette: body - elbow - tip on each side.
      for (const side of [-1, 1]) {
        this.line(x, y, x + side * s * 0.5, elbowY, t, 0.7)
        this.line(x + side * s * 0.5, elbowY, x + side * s * 1.05, tipY, t * 0.8, 0.7)
      }
    }
  }

  /** Thick line segment as a quad. */
  private line(x0: number, y0: number, x1: number, y1: number, thick: number, shade: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
    const nx = (-dy / len) * thick * 0.5
    const ny = (dx / len) * thick * 0.5
    this.poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], shade)
  }

  /** A smooth numeral of height h, centred on cx, bottom at y0. */
  private digit(d: number, cx: number, y0: number, h: number): void {
    const strokes = GLYPHS[d]
    if (!strokes) return
    const t = h * 0.12
    const x0 = cx - 0.3 * h
    for (const stroke of strokes) {
      for (let i = 0; i < stroke.length; i++) {
        const x = x0 + stroke[i][0] * h
        const y = y0 + stroke[i][1] * h
        // Round joins and caps, so curves and corners have no steps.
        this.disc(x, y, t * 0.5, 0.5)
        if (i > 0) this.line(x0 + stroke[i - 1][0] * h, y0 + stroke[i - 1][1] * h, x, y, t, 0.5)
      }
    }
  }


  // ---------- mesh helpers ----------

  /** A vertex in the light's colour darkened to `shade`, lightened by the tissue in front of the sheet. */
  private vertex(x: number, y: number, shade: number): number {
    const i = this.verts.length / FLOATS_PER_VERTEX
    const s = shade + (1 - shade) * this.sheetFade
    pushVertex(this.verts, x, y, 0, 0, 0, this.light.x * s, this.light.y * s, this.light.z * s, 1)
    return i
  }

  /**
   * Polygon as a fan from its first point (points in order), with a soft rim: a band `feather` wide
   * around the outside that fades to the plain light. Under Min blending the band never darkens what
   * another shape already covers, so overlapping rims don't show.
   */
  private poly(pts: number[][], shade: number): void {
    const n = pts.length
    const inner: number[] = []
    for (let i = 0; i < n; i++) inner.push(this.vertex(pts[i][0], pts[i][1], shade))
    for (let i = 2; i < n; i++) this.tri(inner[0], inner[i - 1], inner[i])
    const f = this.feather
    if (f <= 0) return
    // Winding, so the rim goes outward.
    let area = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      area += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1]
    }
    const sgn = area >= 0 ? 1 : -1
    const outer: number[] = []
    for (let i = 0; i < n; i++) {
      const p = pts[(i + n - 1) % n]
      const c = pts[i]
      const q = pts[(i + 1) % n]
      // Outward normals of the two edges at this corner, averaged (mitred, capped on sharp corners).
      const n1 = this.edgeNormal(p, c, sgn)
      const n2 = this.edgeNormal(c, q, sgn)
      let mx = n1[0] + n2[0]
      let my = n1[1] + n2[1]
      const ml = Math.sqrt(mx * mx + my * my)
      if (ml < 0.0001) {
        mx = n1[0]
        my = n1[1]
      } else {
        mx /= ml
        my /= ml
      }
      const cos = Math.max(0.5, mx * n1[0] + my * n1[1])
      outer.push(this.vertex(c[0] + (mx * f) / cos, c[1] + (my * f) / cos, 1))
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.tri(inner[i], inner[j], outer[j])
      this.tri(inner[i], outer[j], outer[i])
    }
  }

  private edgeNormal(a: number[], b: number[], sgn: number): number[] {
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
    return [(dy / l) * sgn, (-dx / l) * sgn]
  }

  private rect(x0: number, y0: number, x1: number, y1: number, shade: number): void {
    this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], shade)
  }

  private disc(cx: number, cy: number, r: number, shade: number): void {
    const pts: number[][] = []
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    this.poly(pts, shade)
  }

  /** Filled area between a curve (left to right) and a flat bottom. */
  private strip(pts: number[][], bottom: number, shade: number): void {
    for (let i = 0; i < pts.length - 1; i++) {
      this.poly([[pts[i][0], bottom], [pts[i + 1][0], bottom], pts[i + 1], pts[i]], shade)
    }
  }

  /** Adds a triangle, wound counter-clockwise seen from +Z (front of the board). */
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
