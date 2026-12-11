/**
 * CatLevel: the wet cat on the Shadow Play screen (book page 3, after the truck).
 *
 * The screen is built from the Cat Scene art (Assets/Puzzles/Cat Scene, one 1680 x 1200 frame, see
 * placement.ai), baked into shadow silhouettes (Shadows/*.png: white = no shadow, grey = ink):
 *  - far tissue sheet: the distant hills; near sheet: the mid trees (lighter, softer, with head parallax);
 *  - the play paper: the foreground meadow and the cat in the middle (sad, happy or electric).
 * Everything is drawn with Min blending in the lamp's light, like the other levels (the light's mauve tone on
 * this page comes from PageLightTone).
 *
 * Rain: physics particles. Each drop is a dynamic, intangible rigid body falling from the top of the screen at
 * its terminal speed; its overlaps with the cat's colliders and the hands' bone colliders (kinematic capsules
 * that follow the hand shadows) make it splat there; drops that reach the meadow splat on the grass.
 *
 * Behind it, on the two tissue sheets, smaller, fainter rain: just for show, one small mesh and no physics.
 *
 * Rules (one clock): a drop on the cat makes it wet. 3 s with no drop on it (the dry clock above its head) =
 * success: the happy cat and confetti from the cat. 3 s of being rained on in total before that = the
 * lightning strikes (the electric x-ray cat) and the level fails. Either way it counts down and restarts.
 */
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, PALM_LOOP} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {isLevelOn} from "./LevelGate"
import {drawCountdown} from "./Countdown"
import {addPlayTime, pageSolved, showSuccess, startPage} from "./LevelProgress"
import {RETRY_DELAY, RetrySign} from "./RetrySign"

type State = "hidden" | "countdown" | "raining" | "won" | "zapped" | "done"

/** Width / height of the art frame (placement.ai artboard, 1680 x 1200). */
const FRAME_ASPECT = 1.4
/** The cat textures show this part of the frame: [u0, v0, u1, v1], v from the top. */
const CAT_CROP = [0.315, 0.0, 0.64, 0.57]
/**
 * Frame v just above the electric cat (cat-electric-shadow.png row 168 of 400): above it the art is empty (the
 * lightning is drawn live), so it is left off.
 */
const BOLT_V = 0.57 * (168 / 400)
/** How far across the screen's half width the RETRY sign may reach, 0..1 (the light fades at the edge). */
const RETRY_LIT_W = 0.88
/** Seconds the cat must stay dry (no drop on it) to win, and of being rained on (in total) before the lightning strikes. */
const DRY_SECONDS = 3
const WET_SECONDS = 3
/**
 * The rain on the tissue sheets (all one mesh, no physics): how many drops, their height (cm), how fast they fall (cm/s)
 * and their shade (1 = no shadow). The far hills' sheet, then the mid trees'. The same few drops are used over and over.
 */
const BACK_RAIN = [
  {count: 28, height: 0.9, speed: 26, shade: 0.82},
  {count: 22, height: 1.4, speed: 36, shade: 0.72}
]
/** Seconds the lightning crackles after it strikes. */
const ZAP_TIME = 0.5
/** Frame pixel size the cat parts below are measured in (04-cat.png). */
const CAT_PX_W = 1681
const CAT_PX_H = 1200
/** The cat's colliders in 04-cat.png pixels: head (circle), body (box), tail (box). */
const CAT_HEAD = {x: 948, y: 430, r: 95}
const CAT_BODY = {x: 842, y: 560, hw: 115, hh: 112}
const CAT_TAIL = {x: 660, y: 600, hw: 55, hh: 70}
/** Where the cat sits on the meadow (04-cat.png pixels): it is scaled about this point. */
const CAT_FEET = {x: 837, y: 672}
/** Top of the foreground meadow (grass tips) across the frame, v from the top, 41 samples left to right. */
const GROUND_V = [
  0.618, 0.609, 0.582, 0.591, 0.541, 0.505, 0.589, 0.582, 0.562, 0.586, 0.527, 0.561, 0.593, 0.559, 0.538,
  0.574, 0.572, 0.567, 0.56, 0.558, 0.557, 0.558, 0.56, 0.562, 0.57, 0.529, 0.527, 0.496, 0.534, 0.59, 0.598,
  0.54, 0.574, 0.581, 0.583, 0.507, 0.549, 0.485, 0.534, 0.591, 0.577
]

interface BoneCollider {
  hand: number
  a: number
  b: number
  tr: Transform
  shape: CapsuleShape
  body: BodyComponent
}

interface Drop {
  body: BodyComponent
  tr: Transform
  live: boolean
  vx: number
  /** What it hit this frame (set by the overlap event): 0 = nothing, 1 = cat, 2 = hand. */
  hit: number
}

/** A drop of the rain on the tissue sheets (board cm): its sheet (in BACK_RAIN), its bottom, and whether it is falling. */
interface BackDrop {
  sheet: number
  x: number
  y: number
  speed: number
  live: boolean
}

/** A droplet of a splat, a drip, or a piece of confetti: position, velocity, age, life, size, shade. */
interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  s: number
  shade: number
  /** Confetti: spin angle and rate, flutter phase. */
  a: number
  spin: number
  ph: number
  confetti: boolean
}

/** One textured shadow layer (a sheet of tissue, or the play paper). */
interface ArtLayer {
  builder: MeshBuilder
  visual: RenderMeshVisual
  mat: Material
  /** Distance behind the play paper, cm (0 = the play paper). */
  depth: number
}

@component
export class CatLevel extends BaseScriptComponent {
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
  @hint("Optional SFX bank (rain, countdown, success, purr, fail).")
  sfx: ShadowPlaySfxBank

  @input
  @hint("Unlit vertex-colour material with Min blending (ShadowCast): splats, drips, confetti, countdown.")
  shadowMaterial: Material

  @input
  @hint("Unlit textured material (PopUpBookBase): cloned per art layer and switched to Min blending.")
  artMaterial: Material

  @input
  @hint("Shadows/cat-distant-shadow.png (far sheet).")
  distantTexture: Texture

  @input
  @hint("Shadows/cat-mid-shadow.png (near sheet).")
  midTexture: Texture

  @input
  @hint("Shadows/cat-foreground-shadow.png (the meadow, on the play paper).")
  foregroundTexture: Texture

  @input
  @hint("Shadows/cat-shadow.png (the sad, wet cat).")
  catTexture: Texture

  @input
  @hint("Shadows/cat-happy-shadow.png (dry and happy).")
  catHappyTexture: Texture

  @input
  @hint("Shadows/cat-electric-shadow.png (struck by lightning, x-ray).")
  catElectricTexture: Texture

  @input
  @hint("Shadows/raindrop-shadow.png.")
  raindropTexture: Texture

  @input
  @hint("Book spread the level lives on (3 = Cat, after the truck).")
  page: number = 3

  @input
  @hint("After a drop hits it, the cat counts as being rained on for this long, s.")
  wetHold: number = 0.6

  @input
  @hint("Raindrops per second.")
  rainRate: number = 16

  @input
  @hint("Share of the drops aimed around the cat (0 = spread evenly over the screen, 1 = all over the cat).")
  rainOnCat: number = 0.55

  @input
  @hint("Raindrop height on the screen, cm.")
  dropSize: number = 3

  @input
  @hint("Cat size: 1 = as in the art, 0.5 = half (scaled about its feet, so it stays on the meadow).")
  catScale: number = 0.5

  @input
  @hint("Lowers the front meadow and the cat, as a fraction of the screen height (0 = as in the art).")
  meadowLower: number = 0.1

  @input
  @hint("Raindrop terminal speed, cm per second.")
  fallSpeed: number = 50

  @input
  @hint("Wind: sideways drift of the rain, cm per second.")
  wind: number = -4

  @input
  @hint("Most raindrops in the air at once (physics bodies).")
  maxDrops: number = 40

  @input
  @hint("Size of the confetti burst from the cat when it wins (1 = normal, 0 = none).")
  confettiSize: number = 1

  @input
  @hint("Mid trees sheet: distance behind the play paper, cm.")
  nearDepth: number = 12

  @input
  @hint("Distant hills sheet: distance behind the play paper, cm.")
  farDepth: number = 30

  @input
  @hint("Countdown digit height, cm on the screen.")
  digitHeight: number = 8

  @input
  @hint("Show the physics colliders (debug).")
  debugColliders: boolean = false

  private far: ArtLayer
  private near: ArtLayer
  private ground: ArtLayer
  private cat: ArtLayer
  /** The electric cat is showing (the lightning is drawn live). */
  private catElectric = false
  private shown = false
  private catShowing: Texture = null
  private fxBuilder: MeshBuilder
  private fxVisual: RenderMeshVisual
  private dropBuilder: MeshBuilder
  private dropVisual: RenderMeshVisual
  private backBuilder: MeshBuilder
  private backVisual: RenderMeshVisual
  private backDrops: BackDrop[] = []
  /** Where each of BACK_RAIN's sheets is, for the viewer's head: scale, offset x and y (board cm), z. */
  private backSheets: number[][] = [[1, 0, 0, 0], [1, 0, 0, 0]]
  private bverts: number[] = []
  private bidx: number[] = []
  private physicsRoot: SceneObject
  private catParts: ColliderComponent[] = []
  private bones: BoneCollider[] = []
  private drops: Drop[] = []
  private bits: Bit[] = []
  private verts: number[] = []
  private idx: number[] = []
  private dverts: number[] = []
  private didx: number[] = []

  private state: State = "hidden"
  private timer = 0
  private time = 0
  private spawnAcc = 0
  /** Seconds since the last drop on the cat, seconds of being rained on, when the last drop hit. */
  private dryFor = 0
  private wetTotal = 0
  private lastHit = -100
  /** When the lightning struck (s), for the flicker. */
  /** The RETRY sign (the same on every level). */
  private retry: RetrySign
  private zapAt = 0
  /** Seed of the lightning's shape (changes every re-strike). */
  private seed = 1
  private layoutKey = ""
  /** The art frame on the board: width, height and centre (board cm). */
  private fw = 1
  private fh = 1
  private fcy = 0
  /** The lamp light at the centre of the screen: shadows keep its hue. */
  private lr = 1
  private lg = 1
  private lb = 1

  private setupStarted = false
  private setupTries = 0

  onAwake(): void {
    // Do not use OnStartEvent: hierarchy can fire CatLevel::start before ShadowBoard
    // is awake, and that native error is not catchable from script. Retry from Awake.
    const ev = this.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent
    ev.bind(() => this.setupWhenReady())
    ev.reset(0.05)
  }

  private setupWhenReady(): void {
    if (this.setupStarted) return
    if (!this.board || !this.shadows || !this.artMaterial || !this.shadowMaterial) {
      print("[CatLevel] Missing board, shadows or materials: the level is off.")
      return
    }
    this.setupTries++
    try {
      const boardObj = this.board.getSceneObject()
      this.shadows.getSceneObject()
      this.setupStarted = true
      this.setupWithBoard(boardObj)
    } catch (e) {
      if (this.setupTries > 40) {
        print("[CatLevel] Gave up waiting for ShadowBoard/ShadowRenderer to wake.")
        return
      }
      const ev = this.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent
      ev.bind(() => this.setupWhenReady())
      ev.reset(0.05)
    }
  }

  private setupWithBoard(boardObj: SceneObject): void {
    this.far = this.makeArtLayer("CatFar", this.distantTexture, this.farDepth)
    this.near = this.makeArtLayer("CatNear", this.midTexture, this.nearDepth)
    this.ground = this.makeArtLayer("CatMeadow", this.foregroundTexture, 0)
    this.cat = this.makeArtLayer("CatCat", this.catTexture, 0)
    this.catShowing = this.catTexture

    const dropObj = global.scene.createSceneObject("CatRain")
    dropObj.setParent(boardObj)
    this.dropBuilder = createFlatBuilder()
    this.dropVisual = dropObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.dropVisual.mesh = this.dropBuilder.getMesh()
    this.dropVisual.mainMaterial = this.artClone(this.raindropTexture)
    this.dropVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.dropVisual.enabled = false

    const backObj = global.scene.createSceneObject("CatBackRain")
    backObj.setParent(boardObj)
    this.backBuilder = createFlatBuilder()
    this.backVisual = backObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.backVisual.mesh = this.backBuilder.getMesh()
    this.backVisual.mainMaterial = this.shadowMaterial
    this.backVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.backVisual.enabled = false
    BACK_RAIN.forEach((rain, sheet) => {
      for (let i = 0; i < rain.count; i++) this.backDrops.push({sheet, x: 0, y: 0, speed: rain.speed, live: false})
    })

    const fxObj = global.scene.createSceneObject("CatFx")
    fxObj.setParent(boardObj)
    this.fxBuilder = createFlatBuilder()
    this.fxVisual = fxObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.fxVisual.mesh = this.fxBuilder.getMesh()
    this.fxVisual.mainMaterial = this.shadowMaterial
    this.fxVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.fxVisual.enabled = false
    this.retry = new RetrySign(this.board, this.shadows)

    this.physicsRoot = global.scene.createSceneObject("CatPhysics")
    this.physicsRoot.setParent(boardObj)
    this.physicsRoot.enabled = false
    this.makeCatColliders()
    this.makeHandColliders()
    this.makeDrops()

    this.createEvent("UpdateEvent").bind(() => this.tick())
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
    return {builder, visual, mat, depth}
  }

  private makeCatColliders(): void {
    const head = this.makeStatic("CatPartHead")
    head.shape = Shape.createSphereShape()
    const body = this.makeStatic("CatPartBody")
    body.shape = Shape.createBoxShape()
    const tail = this.makeStatic("CatPartTail")
    tail.shape = Shape.createBoxShape()
    this.catParts = [head, body, tail]
  }

  private makeStatic(name: string): ColliderComponent {
    const o = global.scene.createSceneObject(name)
    o.setParent(this.physicsRoot)
    const col = o.createComponent("Physics.ColliderComponent") as ColliderComponent
    col.fitVisual = false
    col.debugDrawEnabled = this.debugColliders
    return col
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
        body.dynamic = false // kinematic: follows the hand shadow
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

  /** The raindrops: dynamic, intangible bodies (they pass through each other and report overlaps). */
  private makeDrops(): void {
    const n = Math.max(4, Math.min(120, Math.round(this.maxDrops)))
    for (let i = 0; i < n; i++) {
      const o = global.scene.createSceneObject("RainDrop" + i)
      o.setParent(this.physicsRoot)
      const body = o.createComponent("Physics.BodyComponent") as BodyComponent
      body.fitVisual = false
      const shape = Shape.createSphereShape()
      shape.radius = Math.max(0.2, this.dropSize * 0.3)
      body.shape = shape
      body.mass = 0.05
      body.dynamic = true
      body.intangible = true
      body.debugDrawEnabled = this.debugColliders
      const drop: Drop = {body, tr: o.getTransform(), live: false, vx: 0, hit: 0}
      body.onOverlapEnter.add((e: OverlapEnterEventArgs) => {
        if (!drop.live || drop.hit) return
        const other = e.overlap.collider
        if (!other) return
        const name = other.getSceneObject().name
        if (name.indexOf("CatPart") === 0) drop.hit = 1
        else if (name.indexOf("HandBone") === 0) drop.hit = 2
      })
      body.enabled = false
      this.drops.push(drop)
    }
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

  /** Board x of a cat-art pixel column, with the cat scaled about its feet. */
  private catX(px: number): number {
    const a = this.fx(CAT_FEET.x / CAT_PX_W)
    return a + (this.fx(px / CAT_PX_W) - a) * this.catScale
  }
  /** Board y of a cat-art pixel row, with the cat scaled about its feet. */
  private catY(py: number): number {
    const a = this.fy(CAT_FEET.y / CAT_PX_H)
    return a + (this.fy(py / CAT_PX_H) - a) * this.catScale - this.lower
  }
  /** How far the meadow and the cat are lowered, board cm. */
  private get lower(): number {
    return Math.max(0, this.meadowLower) * this.board.height
  }
  /** Board cm per cat-art pixel. */
  private get catK(): number {
    return (this.fw / CAT_PX_W) * this.catScale
  }

  /** Top of the meadow (grass tips) at board x. */
  private groundY(x: number): number {
    const u = Math.max(0, Math.min(1, x / this.fw + 0.5)) * (GROUND_V.length - 1)
    const i = Math.min(GROUND_V.length - 2, Math.floor(u))
    const t = u - i
    return this.fy(GROUND_V[i] * (1 - t) + GROUND_V[i + 1] * t) - this.lower
  }

  /**
   * Fits the art frame to the screen (cover, standing on the bottom edge), places the sheets at their depths
   * for the viewer's head (parallax, like the Bridge level) and sizes the cat's colliders.
   */
  private layout(force: boolean): void {
    const key = this.board.width.toFixed(1) + "x" + this.board.height.toFixed(1)
    if (!force && key === this.layoutKey) return
    this.layoutKey = key
    const W = this.board.width
    const H = this.board.height
    this.fw = Math.max(W, H * FRAME_ASPECT)
    this.fh = this.fw / FRAME_ASPECT
    this.fcy = -H * 0.5 + this.fh * 0.5

    let eye = new vec3(0, 0, 60)
    const cam = WorldCameraFinderProvider.getInstance()
    if (cam) eye = this.board.getTransform().getInvertedWorldTransform().multiplyPoint(cam.getWorldPosition())
    const toward = eye.z >= 0 ? 1 : -1
    const dist = Math.max(20, Math.abs(eye.z))

    for (const layer of [this.far, this.near, this.ground]) {
      const k = layer.depth > 0 ? (dist + layer.depth) / dist : 1
      const ox = layer.depth > 0 ? eye.x * (1 - k) : 0
      const oy = layer.depth > 0 ? eye.y * (1 - k) : 0
      const z = 0.06 - layer.depth * toward
      if (layer === this.far) this.backSheets[0] = [k, ox, oy, z]
      if (layer === this.near) this.backSheets[1] = [k, ox, oy, z]
      this.frameQuad(layer.builder, [0, 0, 1, 1], ox, oy, k, z, layer === this.ground ? "meadow" : "frame")
    }
    this.buildCat()
    // The RETRY sign comes up between the cat and the right of the screen (where the light starts to fade).
    this.retry.x = (this.catX(CAT_HEAD.x + CAT_HEAD.r) + this.halfW * RETRY_LIT_W) / 2

    // Cat colliders, from the art's pixels (at the cat's size).
    const sx = this.catK
    const at = (px: number, py: number): vec3 => new vec3(this.catX(px), this.catY(py), 0)
    const head = Shape.createSphereShape()
    head.radius = CAT_HEAD.r * sx
    this.catParts[0].shape = head
    this.catParts[0].getSceneObject().getTransform().setLocalPosition(at(CAT_HEAD.x, CAT_HEAD.y))
    const body = Shape.createBoxShape()
    body.size = new vec3(CAT_BODY.hw * 2 * sx, CAT_BODY.hh * 2 * sx, 6)
    this.catParts[1].shape = body
    this.catParts[1].getSceneObject().getTransform().setLocalPosition(at(CAT_BODY.x, CAT_BODY.y))
    const tail = Shape.createBoxShape()
    tail.size = new vec3(CAT_TAIL.hw * 2 * sx, CAT_TAIL.hh * 2 * sx, 6)
    this.catParts[2].shape = tail
    this.catParts[2].getSceneObject().getTransform().setLocalPosition(at(CAT_TAIL.x, CAT_TAIL.y))
  }

  /**
   * One textured quad for part of the art frame (crop in frame uv, v from the top), clipped to the screen so
   * nothing spills past the light. Drawn at (ox + k x, oy + k y, z): a sheet behind the paper, scaled so it
   * lines up with the screen from the viewer's eye.
   */
  private frameQuad(
    builder: MeshBuilder,
    crop: number[],
    ox: number,
    oy: number,
    k: number,
    z: number,
    mode: "frame" | "meadow" | "cat"
  ): void {
    const [cu0, cv0, cu1, cv1] = crop
    // The landscape fills the frame; the meadow sits lower (Meadow Lower); the cat is scaled about its feet.
    const cat = mode === "cat"
    const mx = (u: number): number => (cat ? this.catX(u * CAT_PX_W) : this.fx(u))
    const my = (v: number): number => (cat ? this.catY(v * CAT_PX_H) : this.fy(v) - (mode === "meadow" ? this.lower : 0))
    let x0 = mx(cu0)
    let x1 = mx(cu1)
    let y0 = my(cv1)
    let y1 = my(cv0)
    // Texture uv (v up). The cat textures are the whole CAT_CROP, so a part of it maps into that image.
    const [tu0, tv0, tu1, tv1] = cat ? CAT_CROP : crop
    const tu = (x: number): number => (x - mx(tu0)) / Math.max(0.001, mx(tu1) - mx(tu0))
    const tv = (y: number): number => (y - my(tv1)) / Math.max(0.001, my(tv0) - my(tv1))
    x0 = Math.max(x0, -this.halfW)
    x1 = Math.min(x1, this.halfW)
    y0 = Math.max(y0, -this.halfH)
    y1 = Math.min(y1, this.halfH)
    const v: number[] = []
    if (x1 > x0 && y1 > y0) {
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
      for (const [x, y] of corners) pushVertex(v, ox + k * x, oy + k * y, z, tu(x), tv(y), 1, 1, 1, 1)
    }
    replaceMesh(builder, v, v.length > 0 ? [0, 1, 2, 0, 2, 3] : [])
  }

  /**
   * The cat sheet. The electric (x-ray) cat is cropped above its head (empty in the art): the lightning
   * itself is drawn live (drawLightning), from the top of the screen to the cat.
   */
  private buildCat(): void {
    const [cu0, , cu1, cv1] = CAT_CROP
    this.frameQuad(this.cat.builder, this.catElectric ? [cu0, BOLT_V, cu1, cv1] : CAT_CROP, 0, 0, 1, 0.07, "cat")
  }

  // ---------- game loop ----------

  private isActive(): boolean {
    if (!this.board || !this.shadows) return false
    // One rule for every level (LevelGate): on only while the book is open on this level's page.
    return isLevelOn("Cat", this.popUpBook, this.page, this.testWithoutBook)
  }

  private setShown(on: boolean): void {
    this.shown = on
    for (const l of [this.far, this.near, this.ground, this.cat]) l.visual.enabled = on
    this.fxVisual.enabled = on
    this.dropVisual.enabled = on
    this.backVisual.enabled = on
    this.physicsRoot.enabled = on
  }

  private startCountdown(): void {
    for (const d of this.drops) this.killDrop(d)
    for (const d of this.backDrops) d.live = false
    this.setCat(this.catTexture)
    this.dryFor = 0
    this.wetTotal = 0
    this.lastHit = -100
    if (this.sfx) {
      this.sfx.resetCountdownTicks()
      this.sfx.stopCatPurr()
      // Countdown: breeze only. Hard rain starts when drops fall.
      this.sfx.startCatCalmAmbient()
    }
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
        this.bits.length = 0
        for (const d of this.drops) this.killDrop(d)
        for (const d of this.backDrops) d.live = false
        this.setShown(false)
        this.retry.hide()
        if (this.sfx) {
          this.sfx.stopUmbrellaAmbient()
          this.sfx.stopCatPurr()
        }
      }
      return
    }
    if (this.state === "hidden") {
      startPage()
      this.layout(true)
      this.setShown(true)
      print("[CatLevel] Cat: keep the rain off the cat. 3, 2, 1...")
      this.startCountdown()
    }
    if (this.state === "done") return
    this.layout(false)
    const light = this.shadows.lightAt(0, 0)
    this.lr = light.x
    this.lg = light.y
    this.lb = light.z
    const tint = new vec4(this.lr, this.lg, this.lb, 1)
    for (const l of [this.far, this.near, this.ground, this.cat]) l.mat.mainPass.baseColor = tint
    ;(this.dropVisual.mainMaterial as Material).mainPass.baseColor = tint
    this.updateHandColliders()

    switch (this.state) {
      case "countdown":
        if (this.sfx) this.sfx.tickCountdown(this.timer)
        this.timer -= dt
        if (this.timer <= 0) {
          this.state = "raining"
          if (this.sfx) this.sfx.startRainHard()
          print("[CatLevel] Rain! Shield the cat with your hands.")
        }
        break
      case "raining":
        addPlayTime(dt)
        this.spawnRain(dt)
        this.updateWet(dt)
        break
      case "won":
        this.timer -= dt
        if (this.timer <= 0) this.finish()
        break
      case "zapped":
        this.spawnRain(dt)
        this.flicker()
        if (this.time - this.zapAt < ZAP_TIME) this.sparks(4)
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
    }
    this.updateDrops(dt)
    this.updateBackRain(dt)
    this.updateBits(dt)
    this.draw()
    this.retry.update(this.state === "zapped" ? this.timer : 0)
  }

  /** After a win: the success page has the screen until the page is turned. */
  private finish(): void {
    this.state = "done"
    this.setShown(false)
    showSuccess()
  }

  private setCat(tex: Texture): void {
    if (!tex || this.catShowing === tex) return
    this.catShowing = tex
    this.cat.mat.mainPass.baseTex = tex
    const electric = tex === this.catElectricTexture
    if (electric !== this.catElectric) {
      this.catElectric = electric
      this.buildCat()
    }
  }

  // ---------- rain ----------

  private spawnRain(dt: number): void {
    this.spawnAcc += dt * Math.max(0, this.rainRate)
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1
      const d = this.freeDrop()
      if (!d) {
        this.spawnAcc = 0
        break
      }
      let x: number
      if (Math.random() < this.rainOnCat) {
        x = this.catX(CAT_BODY.x) + (Math.random() * 2 - 1) * Math.max(this.dropSize, this.catK * 260)
      } else {
        x = (Math.random() * 2 - 1) * this.halfW * 0.95
      }
      // Start just above the top of the screen, upwind, so the drift carries it over its mark.
      const y = this.halfH + this.dropSize + Math.random() * 3
      x -= this.wind * ((y - this.groundY(x)) / Math.max(1, this.fallSpeed))
      d.vx = this.wind * (0.8 + Math.random() * 0.4)
      d.live = true
      d.hit = 0
      d.tr.setLocalPosition(new vec3(x, y, 0))
      d.body.enabled = true
      d.body.velocity = new vec3(d.vx, -this.fallSpeed * 0.7, 0)
    }
  }

  private freeDrop(): Drop | null {
    for (const d of this.drops) if (!d.live) return d
    return null
  }

  private killDrop(d: Drop): void {
    d.live = false
    d.hit = 0
    if (d.body.enabled) d.body.enabled = false
  }

  private updateDrops(dt: number): void {
    const g = 980
    for (const d of this.drops) {
      if (!d.live) continue
      const p = d.tr.getLocalPosition()
      if (d.hit === 1) {
        this.splat(p.x, p.y, 0.4)
        this.onCatHit()
        this.killDrop(d)
        continue
      }
      if (!d.hit && this.touchesHand(p.x, p.y)) d.hit = 2
      if (d.hit === 2) {
        this.splat(p.x, p.y, 0.45)
        this.killDrop(d)
        continue
      }
      if (p.y <= this.groundY(p.x)) {
        this.splat(p.x, this.groundY(p.x), 0.5)
        this.killDrop(d)
        continue
      }
      if (p.y < -this.halfH - 4 || Math.abs(p.x) > this.halfW + 8) {
        this.killDrop(d)
        continue
      }
      // Gravity up to terminal speed, wind sideways, nothing in depth.
      const v = d.body.velocity
      const vy = Math.max(-this.fallSpeed, v.y - g * dt)
      d.body.velocity = new vec3(d.vx, vy, 0)
      if (Math.abs(p.z) > 0.05) d.tr.setLocalPosition(new vec3(p.x, p.y, 0))
    }
  }

  /**
   * True when a drop at (x, y) is touching a hand shadow bone. Checked every frame alongside the physics overlap,
   * so a drop splashes on the hand the frame it arrives rather than a frame or two later (inside the hand).
   */
  private touchesHand(x: number, y: number): boolean {
    const dr = this.dropSize * 0.3
    for (let hand = 0; hand < 2; hand++) {
      if (!this.shadows.isHandShown(hand)) continue
      for (const bone of this.bones) {
        if (bone.hand !== hand) continue
        const a = this.shadows.getShadowJoint(hand, bone.a)
        const b = this.shadows.getShadowJoint(hand, bone.b)
        const ex = b[0] - a[0]
        const ey = b[1] - a[1]
        const l2 = ex * ex + ey * ey
        const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2)) : 0
        const qx = a[0] + ex * t - x
        const qy = a[1] + ey * t - y
        const r = Math.max(0.3, Math.min(a[2], b[2])) + dr
        if (qx * qx + qy * qy <= r * r) return true
      }
    }
    return false
  }

  /**
   * A raindrop bursts into droplets that spring up and out, then shrink away near the top of their arc,
   * before they can fall back down (through a hand), plus a little flat splash.
   */
  private splat(x: number, y: number, shade: number): void {
    const n = 5 + Math.floor(Math.random() * 3)
    for (let i = 0; i < n; i++) {
      // Mostly upward: 20°-160° from the horizontal.
      const a = Math.PI * (0.11 + 0.78 * Math.random())
      const sp = 22 + Math.random() * 16
      this.bits.push({
        x, y,
        vx: Math.cos(a) * sp * 1.3 + this.wind * 0.3,
        vy: Math.sin(a) * sp,
        age: 0,
        life: 0.22 + Math.random() * 0.12,
        s: this.dropSize * (0.12 + Math.random() * 0.1),
        shade, a: 0, spin: 0, ph: 0, confetti: false
      })
    }
    // The flat splash: a short-lived wide droplet that doesn't move.
    this.bits.push({x, y: y + this.dropSize * 0.08, vx: 0, vy: 0, age: 0, life: 0.14, s: -this.dropSize * 0.45, shade, a: 0, spin: 0, ph: 0, confetti: false})
  }

  // ---------- rules ----------

  private onCatHit(): void {
    if (this.state !== "raining") return
    this.lastHit = this.time
    this.dryFor = 0
  }

  private updateWet(dt: number): void {
    const wet = this.time - this.lastHit < this.wetHold
    if (wet) this.wetTotal += dt
    else this.dryFor += dt
    // Drips from a wet cat.
    if (this.time - this.lastHit < 2.5 && Math.random() < dt * 6) this.drip()
    if (this.dryFor >= DRY_SECONDS) {
      this.win()
      return
    }
    if (this.wetTotal >= WET_SECONDS) this.zap()
  }

  private drip(): void {
    const px = CAT_BODY.x + (Math.random() * 2 - 1) * CAT_BODY.hw * 0.9
    const py = CAT_BODY.y + CAT_BODY.hh * (0.2 + Math.random() * 0.6)
    this.bits.push({x: this.catX(px), y: this.catY(py), vx: 0, vy: -4, age: 0, life: 0.5, s: this.dropSize * 0.14, shade: 0.45, a: 0, spin: 0, ph: 0, confetti: false})
  }

  private win(): void {
    this.state = "won"
    pageSolved("cat")
    this.timer = 3.5
    this.setCat(this.catHappyTexture)
    print("[CatLevel] The cat stayed dry: success!")
    if (this.sfx) {
      // The cat's win is just a soft purr (no fanfare); it stops when the next try starts or the page leaves.
      this.sfx.stopUmbrellaAmbient()
      this.sfx.playCatPurr()
    }
    this.confettiBurst()
  }

  private zap(): void {
    this.state = "zapped"
    this.timer = RETRY_DELAY + 3
    this.retry.raise()
    this.zapAt = this.time
    this.setCat(this.catElectricTexture)
    this.sparks(26)
    print("[CatLevel] Too wet for too long: ZAP! Fail.")
    if (this.sfx) this.sfx.playZap()
  }

  /** The x-ray cat flickers while the lightning crackles, then holds. */
  private flicker(): void {
    const t = this.time - this.zapAt
    const on = t > ZAP_TIME || Math.floor(t * 14) % 2 === 0
    this.setCat(on ? this.catElectricTexture : this.catTexture)
  }

  /** Where the lightning hits the cat: the top of its head (board cm). */
  private hitPoint(): number[] {
    return [this.catX(CAT_HEAD.x), this.catY(CAT_HEAD.y - CAT_HEAD.r * 0.85)]
  }

  /** Sparks fly up and out of the hit point. */
  private sparks(n: number): void {
    const [hx, hy] = this.hitPoint()
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.05 + Math.random() * 0.9)
      const sp = 25 + Math.random() * 45
      this.bits.push({
        x: hx, y: hy, vx: Math.cos(a) * sp * 1.3, vy: Math.sin(a) * sp, age: 0, life: 0.15 + Math.random() * 0.3,
        s: 0.25 + Math.random() * 0.35, shade: 0.12 + Math.random() * 0.2, a: 0, spin: 0, ph: 0, confetti: false
      })
    }
  }

  /** A small seeded random, so each lightning frame holds its shape until the next re-strike. */
  private rnd(): number {
    this.seed = (this.seed * 1664525 + 1013904223) % 4294967296
    return this.seed / 4294967296
  }

  /** A jagged line from a to b (midpoint displacement), drawn as tapering segments. */
  private jag(ax: number, ay: number, bx: number, by: number, rough: number, t0: number, t1: number, shade: number): number[][] {
    let pts = [[ax, ay], [bx, by]]
    let off = rough
    for (let k = 0; k < 5; k++) {
      const next: number[][] = [pts[0]]
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1]
        const [x1, y1] = pts[i]
        const dx = x1 - x0
        const dy = y1 - y0
        const len = Math.max(0.001, Math.sqrt(dx * dx + dy * dy))
        const d = (this.rnd() - 0.5) * 2 * off
        next.push([(x0 + x1) / 2 + (-dy / len) * d, (y0 + y1) / 2 + (dx / len) * d], pts[i])
      }
      pts = next
      off *= 0.55
    }
    for (let i = 1; i < pts.length; i++) {
      const th = t0 + ((t1 - t0) * i) / pts.length
      this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], th, shade)
      this.disc(pts[i][0], pts[i][1], th * 0.5, shade)
    }
    return pts
  }

  /**
   * The strike, for ZAP_TIME after the zap: a jagged bolt from an anchor at the top of the screen to the hit point
   * on the cat, random forks off it, and crackling arcs around the cat; it re-strikes in a new shape every 50 ms.
   */
  private drawLightning(): void {
    if (this.state !== "zapped") return
    const t = this.time - this.zapAt
    if (t > ZAP_TIME) return
    this.seed = Math.floor(t * 20) * 7919 + 17
    const [hx, hy] = this.hitPoint()
    const top = this.halfH
    const tx = hx + (this.rnd() - 0.5) * 6
    const len = top - hy
    // The top anchor: where the bolt leaves the sky.
    this.ellipse(tx, top - 0.6, 3.2, 1.4, 0.2)
    // The main bolt.
    const main = this.jag(tx, top - 1, hx, hy, len * 0.12, 1.4, 0.7, 0.1)
    // The connection point on the cat.
    this.disc(hx, hy, 1.1 + this.rnd() * 0.5, 0.1)
    // Forks off the main bolt.
    const forks = 2 + Math.floor(this.rnd() * 3)
    for (let f = 0; f < forks; f++) {
      const p = main[Math.floor(main.length * (0.2 + this.rnd() * 0.6))]
      const a = -Math.PI / 2 + (this.rnd() - 0.5) * 1.8
      const fl = len * (0.08 + this.rnd() * 0.12)
      this.jag(p[0], p[1], p[0] + Math.cos(a) * fl, p[1] + Math.sin(a) * fl, fl * 0.25, 0.6, 0.15, 0.3)
    }
    // Random electricity crackling around the cat from the hit point.
    const r = CAT_HEAD.r * this.catK
    const arcs = 3 + Math.floor(this.rnd() * 3)
    for (let i = 0; i < arcs; i++) {
      const a = this.rnd() * Math.PI * 2
      const al = r * (1.2 + this.rnd() * 1.6)
      const ex = hx + Math.cos(a) * al
      const ey = Math.max(this.catY(CAT_BODY.y + CAT_BODY.hh), hy + Math.sin(a) * al)
      this.jag(hx, hy, ex, ey, al * 0.3, 0.45, 0.12, 0.25)
    }
  }

  private confettiBurst(): void {
    const n = Math.round(60 * Math.max(0, this.confettiSize))
    const cx = this.catX(CAT_HEAD.x)
    const cy = this.catY(CAT_HEAD.y) + CAT_HEAD.r * this.catK
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.5 + (Math.random() - 0.5) * 0.9)
      const sp = 35 + Math.random() * 40
      this.bits.push({
        x: cx + (Math.random() - 0.5) * 3,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        age: 0,
        life: 3 + Math.random() * 1.5,
        s: 0.5 + Math.random() * 0.5,
        shade: 0.15 + Math.random() * 0.45,
        a: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 14,
        ph: Math.random() * Math.PI * 2,
        confetti: true
      })
    }
  }

  private updateBits(dt: number): void {
    let w = 0
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i]
      b.age += dt
      if (b.age >= b.life) continue
      if (b.confetti) {
        // Paper: drag, light gravity, flutter.
        b.vx *= Math.exp(-2.2 * dt)
        b.vy = b.vy * Math.exp(-2.2 * dt) - 30 * dt
        b.x += (b.vx + Math.sin(this.time * 6 + b.ph) * 4) * dt
        b.y += b.vy * dt
        b.a += b.spin * dt
        if (b.y < -this.halfH - 2) continue
      } else {
        // Splash droplets: light gravity, so they are still rising or at their peak when they vanish.
        b.vy -= 120 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
      }
      this.bits[w++] = b
    }
    this.bits.length = w
  }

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
      if (Math.abs(bone.shape.length - len) > 0.15 || Math.abs(bone.shape.radius - r) > 0.1) {
        bone.shape.length = Math.max(0.01, len)
        bone.shape.radius = r
        bone.body.shape = bone.shape
      }
      bone.tr.setLocalPosition(new vec3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0))
      bone.tr.setLocalRotation(quat.angleAxis(Math.atan2(dy, dx), vec3.forward()))
    }
  }

  // ---------- drawing ----------

  /** Moves and draws the rain on the tissue sheets. Drops off the bottom start again at the top while it rains. */
  private updateBackRain(dt: number): void {
    const raining = this.state === "raining" || this.state === "zapped"
    const W = this.halfW
    const H = this.halfH
    const v = this.bverts
    const idx = this.bidx
    v.length = 0
    idx.length = 0
    for (const d of this.backDrops) {
      const rain = BACK_RAIN[d.sheet]
      const h = rain.height
      if (d.live) {
        d.y -= d.speed * dt
        d.x += this.wind * dt
      }
      if (!d.live || d.y < -H) {
        if (!raining) {
          d.live = false
          continue
        }
        // Just above the screen; as the rain starts they are strung out over a screen's height, to come in evenly.
        d.y = H + Math.random() * H * (d.live ? 0.3 : 2)
        d.speed = rain.speed * (0.85 + Math.random() * 0.3)
        // Upwind, so the drift carries it across the screen.
        d.x = (Math.random() * 2 - 1) * W - (this.wind * H) / d.speed
        d.live = true
      }
      if (d.y > H - h || Math.abs(d.x) > W - h) continue
      const [k, ox, oy, z] = this.backSheets[d.sheet]
      const r = this.lr * rain.shade
      const g = this.lg * rain.shade
      const b = this.lb * rain.shade
      const x = ox + k * d.x
      const y = oy + k * d.y
      const hw = k * h * 0.2
      // A kite: wide near the bottom, its tip leaning upwind.
      const i = v.length / FLOATS_PER_VERTEX
      pushVertex(v, x, y, z, 0, 0, r, g, b, 1)
      pushVertex(v, x + hw, y + k * h * 0.3, z, 0, 0, r, g, b, 1)
      pushVertex(v, x - (k * h * this.wind) / d.speed, y + k * h, z, 0, 0, r, g, b, 1)
      pushVertex(v, x - hw, y + k * h * 0.3, z, 0, 0, r, g, b, 1)
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    replaceMesh(this.backBuilder, v, idx)
  }

  private draw(): void {
    // Raindrops: textured quads, a little stretched by their speed.
    this.dverts.length = 0
    this.didx.length = 0
    const h = this.dropSize
    const w = h * 0.62
    for (const d of this.drops) {
      if (!d.live) continue
      const p = d.tr.getLocalPosition()
      const i = this.dverts.length / FLOATS_PER_VERTEX
      pushVertex(this.dverts, p.x - w / 2, p.y - h * 0.3, 0.1, 0, 0, 1, 1, 1, 1)
      pushVertex(this.dverts, p.x + w / 2, p.y - h * 0.3, 0.1, 1, 0, 1, 1, 1, 1)
      pushVertex(this.dverts, p.x + w / 2, p.y + h * 0.7, 0.1, 1, 1, 1, 1, 1, 1)
      pushVertex(this.dverts, p.x - w / 2, p.y + h * 0.7, 0.1, 0, 1, 1, 1, 1, 1)
      this.didx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    replaceMesh(this.dropBuilder, this.dverts, this.didx)

    this.verts.length = 0
    this.idx.length = 0
    for (const b of this.bits) {
      if (b.confetti) {
        const c = Math.cos(b.a)
        const s = Math.sin(b.a)
        const hw = b.s * 0.6
        const hh = b.s * 0.35 * Math.abs(Math.cos(this.time * 7 + b.ph))
        const q = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [b.x + x * c - y * s, b.y + x * s + y * c])
        this.poly(q, b.shade)
      } else if (b.s < 0) {
        // The flat splash.
        const r = -b.s * (0.6 + b.age / b.life)
        this.ellipse(b.x, b.y, r, r * 0.3, b.shade)
      } else {
        // Droplets shrink to nothing over their short life.
        const k = 1 - b.age / b.life
        this.disc(b.x, b.y, b.s * Math.sqrt(k), b.shade)
      }
    }
    this.drawLightning()
    if (this.state === "countdown") {
      drawCountdown(this.verts, this.idx, this.board, new vec3(this.lr, this.lg, this.lb), this.timer, this.digitHeight)
    }
    replaceMesh(this.fxBuilder, this.verts, this.idx)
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

  private ellipse(cx: number, cy: number, rx: number, ry: number, shade: number): void {
    const pts: number[][] = []
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry])
    }
    this.poly(pts, shade)
  }

  private disc(cx: number, cy: number, r: number, shade: number): void {
    this.ellipse(cx, cy, r, r, shade)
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
