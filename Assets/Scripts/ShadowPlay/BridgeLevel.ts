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
import {BRIDGE_LINES, NarrationLine, PROLOGUE_LINES} from "./NarrationLines"
import {NarrationPlayer} from "./NarrationPlayer"
import {ShadowRenderer} from "./ShadowRenderer"
import {IntroNarrationLevel} from "./IntroNarrationLevel"
import {ShadowSubtitleBoard} from "./ShadowSubtitleBoard"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {isLevelOn} from "./LevelGate"

type State = "hidden" | "intro" | "countdown" | "driving" | "won" | "fell"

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
  3: [arc(0.29, 0.77, 0.2, 155, -90).concat(arc(0.29, 0.3, 0.27, 90, -155).slice(1))],
  4: [[[0.42, 0.0], [0.42, 1.0], [0.06, 0.3], [0.56, 0.3]]],
  5: [[[0.5, 1.0], [0.13, 1.0], [0.09, 0.56]].concat(arc(0.3, 0.32, 0.29, 136, -150))]
}

/**
 * Letters for the hanging FAIL sign, same style as the numerals: strokes in letter units (height 1,
 * width 0.6, origin bottom-left). `hang` is the stroke point the chain's ring is wired to.
 */
const LETTERS: {[ch: string]: {strokes: number[][][]; hang: number[]}} = {
  F: {strokes: [[[0.12, 0.0], [0.12, 1.0], [0.52, 1.0]], [[0.12, 0.53], [0.44, 0.53]]], hang: [0.3, 1.0]},
  A: {strokes: [[[0.04, 0.0], [0.3, 1.0], [0.56, 0.0]], [[0.14, 0.36], [0.46, 0.36]]], hang: [0.3, 1.0]},
  I: {strokes: [[[0.3, 0.0], [0.3, 1.0]], [[0.16, 1.0], [0.44, 1.0]], [[0.16, 0.0], [0.44, 0.0]]], hang: [0.3, 1.0]},
  L: {strokes: [[[0.12, 1.0], [0.12, 0.0], [0.52, 0.0]]], hang: [0.12, 1.0]},
  // For the WAIT TO RETRY sign.
  W: {strokes: [[[0.02, 1.0], [0.15, 0.0], [0.3, 0.62], [0.45, 0.0], [0.58, 1.0]]], hang: [0.3, 1.0]},
  T: {strokes: [[[0.04, 1.0], [0.56, 1.0]], [[0.3, 1.0], [0.3, 0.0]]], hang: [0.3, 1.0]},
  O: {strokes: [[[0.3, 1.0], [0.201, 0.962], [0.116, 0.854], [0.06, 0.691], [0.04, 0.5], [0.06, 0.309], [0.116, 0.146], [0.201, 0.038], [0.3, 0.0], [0.399, 0.038], [0.484, 0.146], [0.54, 0.309], [0.56, 0.5], [0.54, 0.691], [0.484, 0.854], [0.399, 0.962], [0.3, 1.0]]], hang: [0.3, 1.0]},
  R: {strokes: [[[0.1, 0.0], [0.1, 1.0], [0.36, 1.0], [0.48, 0.92], [0.52, 0.76], [0.48, 0.6], [0.36, 0.52], [0.1, 0.52]], [[0.3, 0.52], [0.54, 0.0]]], hang: [0.3, 1.0]},
  E: {strokes: [[[0.5, 1.0], [0.1, 1.0], [0.1, 0.0], [0.5, 0.0]], [[0.1, 0.52], [0.42, 0.52]]], hang: [0.3, 1.0]},
  Y: {strokes: [[[0.04, 1.0], [0.3, 0.5], [0.56, 1.0]], [[0.3, 0.5], [0.3, 0.0]]], hang: [0.3, 1.0]}
}

/** A piece of confetti from the air cannon: position, velocity, spin angle and rate, size, shade, flutter phase, age (s). */
interface Confetti {
  x: number
  y: number
  vx: number
  vy: number
  a: number
  spin: number
  s: number
  shade: number
  ph: number
  age: number
  /** Heavy debris (explosion chunks) rather than paper: little drag, full gravity, no flutter. */
  heavy?: boolean
}

/** Unit circles for disc(), by segment count: [cos[], sin[]] (computed once). */
const DISC_TABLES: {[segs: number]: number[][]} = {}
for (const segs of [6, 10, 16]) {
  const c: number[] = []
  const sn: number[] = []
  for (let i = 0; i < segs; i++) {
    c.push(Math.cos((i / segs) * Math.PI * 2))
    sn.push(Math.sin((i / segs) * Math.PI * 2))
  }
  DISC_TABLES[segs] = [c, sn]
}

/** A point in the sign's little physics simulation (Verlet: position and previous position). */
interface SimPoint {
  x: number
  y: number
  px: number
  py: number
  /** Inverse mass: 0 = pinned (the chain's anchor). */
  w: number
}

/** One letter of the FAIL sign on its chain: points 0..n-1 are the chain (0 = anchor), then the letter's top and bottom. */
interface HangingLetter {
  ch: string
  pts: SimPoint[]
  /** Length of one chain link, cm. */
  link: number
  /** Time it starts to fall (the letters drop one after another). */
  release: number
}

/** Seconds after a fail before the RETRY sign comes up (its countdown starts then). */
const RETRY_DELAY = 1.0

/** One sheet of tissue paper with shadows on it. */
interface Layer {
  /** Distance behind the play paper, cm (0 = the play paper). */
  depth: number
  /** Sheets of tissue between this layer and the viewer, beyond the play paper (0 = the play paper). */
  sheets: number
  /**
   * Where the sheet sits (board cm): its shapes are drawn at (ox + k x, oy + k y, z). All sheets share one
   * mesh, so the placement goes into the vertices instead of a transform per sheet (one draw call).
   */
  ox: number
  oy: number
  k: number
  z: number
}

interface BoneCollider {
  hand: number
  a: number
  b: number
  tr: Transform
  shape: CapsuleShape
  body: BodyComponent
}

/** The van's tyre line in its art (Truck Scene/05-foreground.png, pixels, y down). */
const VAN_GROUND = 741

/** Top of the van's body at art column x (px, y down): rounded rear, roof, windscreen, rounded nose. */
function vanTop(x: number): number {
  if (x < 350) {
    const u = Math.min(1, (350 - x) / 100)
    return 430 - 165 * Math.sqrt(1 - u * u)
  }
  if (x < 1020) return 265
  if (x < 1050) return 265 + ((x - 1020) / 30) * 35
  if (x < 1105) return 300 + ((x - 1050) / 55) * 140
  const u = Math.min(1, (x - 1105) / 62)
  return 560 - 120 * Math.sqrt(1 - u * u)
}

/** Bottom of the van's body at art column x: the sill, raised over the two wheel arches. */
function vanBottom(x: number): number {
  let b = x < 325 || x > 1055 ? 612 : 665
  if (x > 1150) b = Math.min(b, 560 + 52 * Math.sqrt(Math.max(0, 1 - ((x - 1150) / 17) ** 2)))
  for (const wx of [416, 958]) {
    const d = Math.abs(x - wx)
    if (d < 98) b = Math.min(b, 661 - Math.sqrt(98 * 98 - d * d))
  }
  return b
}

/**
 * The body's solid runs down art column x, as [top, bottom, top, bottom, ...] (px, y down): the full height
 * minus the windows, the cab window, the side stripe and the headlight.
 */
function vanColumn(x: number, out: number[]): void {
  out.length = 0
  const holes: number[][] = []
  // Side windows and the cab window (where the cat sits).
  for (const w of [[303, 467], [490, 633], [657, 805]]) if (x > w[0] && x < w[1]) holes.push([310, 436])
  if (x > 835 && x < 1040) holes.push([305, 456])
  // Side stripe between the wheels.
  if (x > 522 && x < 848) holes.push([643, 651])
  // Headlight.
  const hx = (x - 1140) / 12
  if (Math.abs(hx) < 1) {
    const h = 30 * Math.sqrt(1 - hx * hx)
    holes.push([535 - h, 535 + h])
  }
  let y = vanTop(x)
  const bottom = vanBottom(x)
  if (bottom <= y) return
  holes.sort((a, b) => a[0] - b[0])
  for (const h of holes) {
    if (h[1] <= y || h[0] >= bottom) continue
    if (h[0] > y) out.push(y, h[0])
    y = Math.max(y, h[1])
  }
  if (bottom > y) out.push(y, bottom)
}

@component
export class BridgeLevel extends BaseScriptComponent {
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
  @hint("Optional SFX bank (lorry engine, splash, success, countdown).")
  sfx: ShadowPlaySfxBank

  @input
  @allowUndefined
  @hint("Floating shadow subtitles during Bridge intro narration (cleared when the lorry countdown starts).")
  subtitles: ShadowSubtitleBoard

  @input
  @allowUndefined
  @hint("Bridge intro line WAVs in order (bridge-01 .. bridge-06). Empty = timed text only, then countdown.")
  bridgeIntroTracks: AudioTrackAsset[]

  @input
  @allowUndefined
  @hint("The book's prologue. While it plays on this page the level stays hidden and waits.")
  prologue: IntroNarrationLevel

  @input
  @allowUndefined
  @hint("Story lines played first, before the Bridge lines: prologue-01, prologue-02, prologue-06 (in that order).")
  storyTracks: AudioTrackAsset[]

  @input
  @hint("Play the narration (story lines, then the Bridge lines) once per visit, in the background of the running game.")
  playIntroNarration: boolean = true

  @input
  @hint("Unlit vertex-colour material with Min blending (use the same one as the hand shadows: ShadowCast).")
  shadowMaterial: Material

  @input
  @hint("Book spread the level lives on (2 = the first level, after How to play).")
  page: number = 2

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
  @hint("Size of the splash when the lorry falls in the sea (1 = normal, 0 = none).")
  splashSize: number = 1

  @input
  @hint("Size of the confetti burst from the flag when the lorry makes it across (1 = normal, 0 = none).")
  confettiSize: number = 1

  @input
  @hint("Height of the hanging FAIL letters, as a fraction of the screen height.")
  failLetterSize: number = 0.16

  @input
  @hint("The RETRY sign counts down from this (1 to 5); the level restarts when it ends.")
  failTime: number = 3

  @input
  @hint("Clouds on the far sheet: how dark they are before the tissue fades them (1 = none, lower = darker).")
  cloudShade: number = 0.6

  @input
  @hint("Clouds: drift speed across the sky, cm per second.")
  cloudSpeed: number = 1.5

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
  @hint("After a win, turn to the next page by itself (else the level just starts again).")
  autoTurnOnWin: boolean = true

  @input
  @hint("How long the automatic page turn takes, s (medium = 1.4).")
  autoTurnTime: number = 1.4

  @input
  @hint("Show the physics colliders (debug).")
  debugColliders: boolean = false

  @input
  @hint("Where the flag (the finish) stands on the right cliff: 0 = at the gap, 1 = at the screen's right edge.")
  flagPosition: number = 0.4

  @input
  @hint("A shark fin crosses the sea, right to left, once the lorry is halfway to the flag.")
  sharkFin: boolean = true

  @input
  @hint("Shark fin speed, cm per second.")
  sharkSpeed: number = 18

  @input
  @hint("Seconds of driving before time runs out and the lorry blows up.")
  levelTime: number = 30

  @input
  @hint("Seconds the lorry can sit stuck (not moving) before it blows up.")
  stuckLimit: number = 4

  @input
  @hint("Squish: seconds of pressing the lorry (onto a cliff, or between both hands) before it blows up.")
  squishTime: number = 0.5

  @input
  @hint("Pinch near the lorry's shadow to pick it up; open your fingers to drop (or throw) it.")
  pinchGrab: boolean = true

  @input
  @hint("Hand hits: how much of the hand's speed a flick gives the lorry (1 = moves with the hand, more = livelier).")
  flickStrength: number = 1.2

  @input
  @hint("Pinch grab: allowance around the lorry's outline for finger thickness, cm (the pinch must be on the lorry).")
  grabReach: number = 1.5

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
  /** The one mesh all the sheets are drawn into, and the sheet being drawn now. */
  private meshObj: SceneObject
  private builder: MeshBuilder
  private visual: RenderMeshVisual
  private cur: Layer
  /** Reusable scratch (no allocations per shape per frame). */
  private quad: number[][] = [[0, 0], [0, 0], [0, 0], [0, 0]]
  private waveX: number[] = []
  private waveY: number[] = []
  private state: State = "hidden"
  /** The book has been asked to turn the page after a win (until the page leaves). */
  private pageTurnAsked = false
  private timer = 0
  private time = 0
  /** Splash droplets in flight: position, velocity (board cm, cm/s), radius. */
  private drops: {x: number; y: number; vx: number; vy: number; r: number}[] = []
  /** Confetti from the air cannon, in flight. */
  private confetti: Confetti[] = []
  /** The hanging FAIL sign (empty when there is none), and whether it is being hauled back up. */
  private failSign: HangingLetter[] = []
  private failLifting = false
  /** WAIT TO RETRY sign: when it starts rising (s, < 0 = none) and when it starts sinking (< 0 = not yet). */
  private signUp = -1
  private signDown = -1
  private groundedAt = -1
  /** Pinch grab: the hand holding the lorry (-1 = none), last frame's pinch per hand, grip offset (cm). */
  private heldBy = -1
  private wasPinching: boolean[] = [false, false]
  /** The pinched point, in the lorry's own frame (x along it, y up from the wheels' bottom), and its swing. */
  private holdX = 0
  private holdY = 0
  private holdSpin = 0
  /** Bridge intro narration (once per visit to the page, before the first countdown). */
  private narration: NarrationPlayer
  private introPlayedThisEntry = false
  /** Squish (0..1, flattens the lorry), whether it is being pressed this frame, and contacts per hand. */
  private squash = 0
  private pressDown = false
  private handNX: number[] = [0, 0]
  private handNY: number[] = [0, 0]
  private handHit: boolean[] = [false, false]
  /** The lorry has blown up (hidden, body parked) until the next try. */
  private lorryGone = false
  /** Time-out: seconds driving, seconds stuck, and the warning fuse (s left, < 0 = not lit). */
  private driveTime = 0
  private stuckFor = 0
  private fuse = -1
  /** Explosion: smoke puffs, and the dark burst (centre, age; age < 0 = none). */
  private puffs: {x: number; y: number; vx: number; vy: number; r: number; age: number}[] = []
  private burstX = 0
  private burstY = 0
  private burstAge = -1
  private burstRot = 0
  /** Hand sweep: last frame's shadow joints per hand (board cm), and whether they are valid. */
  private prevJX = [new Float32Array(26), new Float32Array(26)]
  private prevJY = [new Float32Array(26), new Float32Array(26)]
  private curJX = [new Float32Array(26), new Float32Array(26)]
  private curJY = [new Float32Array(26), new Float32Array(26)]
  private curJR = [new Float32Array(26), new Float32Array(26)]
  private prevValid: boolean[] = [false, false]
  /**
   * Per hand: not pushing the lorry. Set for both hands when the lorry is picked up; after it's let go,
   * each hand starts pushing again only once the lorry is clear of it (no shove on release).
   */
  private handGhost: boolean[] = [false, false]
  /** Shark fin: x (board cm), swimming now, and already sent this try. */
  private finX = 0
  private finActive = false
  private finSent = false
  /** Per hand: anywhere near the lorry this frame (else its colliders and sweep are skipped). */
  private handNear: boolean[] = [false, false]
  /** Closest points between two segments (scratch): parameters along each. */
  private segS = 0
  private segT = 0
  /** Wheel speed the engine drives at (cm/s); rolling wheels don't slide, so friction can't scrub it off. */

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    const boardObj = this.board.getSceneObject()
    // Same render layer as the hand shadows (Min blending: order between shadows doesn't matter), the
    // sheets behind just before them.
    // All three sheets are drawn into this one mesh: one draw call. Min blending gives the same picture
    // in any drawing order, so the sheets don't need their own render orders.
    this.meshObj = global.scene.createSceneObject("BridgeLevel")
    this.meshObj.setParent(boardObj)
    this.builder = createFlatBuilder()
    this.visual = this.meshObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = this.builder.getMesh()
    if (this.shadowMaterial) this.visual.mainMaterial = this.shadowMaterial
    this.visual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.visual.enabled = false
    this.farLayer = this.makeLayer(this.farWaterDepth, 2)
    this.nearLayer = this.makeLayer(this.nearWaterDepth, 1)
    this.playLayer = this.makeLayer(0, 0)

    // Physics lives in board space (x right, y up, the screen plane at z = 0).
    this.physicsRoot = global.scene.createSceneObject("BridgePhysics")
    this.physicsRoot.setParent(boardObj)
    this.physicsRoot.enabled = false

    this.leftCliff = this.makeStatic("LeftCliff")
    this.rightCliff = this.makeStatic("RightCliff")
    this.makeLorry()
    this.makeHandColliders()

    this.narration = new NarrationPlayer(this.getSceneObject(), "BridgeNarrationVoice")
    this.narration.prepare()

    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private makeLayer(depth: number, sheets: number): Layer {
    const layer: Layer = {depth, sheets, ox: 0, oy: 0, k: 1, z: 0.08}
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
      layer.ox = eye.x * (1 - k)
      layer.oy = eye.y * (1 - k)
      layer.k = k
      layer.z = 0.08 - layer.depth * toward
    }
  }

  private setLayersVisible(on: boolean): void {
    this.visual.enabled = on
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
  /** The finish line (the flag stands just past it), well inside the lit part of the screen. */
  private get exitX(): number {
    const g = this.gapWidth * 0.5
    const f = Math.max(0.05, Math.min(0.9, this.flagPosition))
    return g + (this.halfW - g) * f - 4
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
    // One rule for every level (LevelGate): on only while the book is open on this level's page.
    return isLevelOn("Truck", this.popUpBook, this.page, this.testWithoutBook)
  }

  /** Puts the lorry back at the start of the left ledge, at rest. It stays a dynamic body throughout. */
  private parkLorry(): void {
    this.heldBy = -1
    this.handGhost[0] = this.handGhost[1] = false
    this.squash = 0
    this.driveTime = 0
    this.stuckFor = 0
    this.fuse = -1
    if (this.lorryGone) {
      this.lorryGone = false
      this.lorry.dynamic = true
    }
    this.lorryTr.setLocalPosition(new vec3(this.startX, this.cliffTop + this.lorryRadius + 0.05, 0))
    this.lorryTr.setLocalRotation(quat.quatIdentity())
    this.lorry.clearMotion()
    this.lorry.velocity = vec3.zero()
    this.lorry.angularVelocity = vec3.zero()
  }

  /** Skip remaining Bridge intro lines and start the countdown. */
  skipIntro(): void {
    if (this.narration && this.narration.isPlaying) this.narration.skip()
  }

  /**
   * First entry to the page: the game starts at once and the narration plays over it in the background, audio
   * only (no subtitles): the three story lines, then the Bridge lines. Retries don't replay it; leaving the page
   * cancels it.
   */
  private startIntro(): void {
    this.introPlayedThisEntry = true
    this.beginPlay()
    print("[BridgeLevel] Narration (in the background)")
    const story = [PROLOGUE_LINES[0], PROLOGUE_LINES[1], PROLOGUE_LINES[5]]
    const lines: NarrationLine[] = story.concat(BRIDGE_LINES)
    const tracks: AudioTrackAsset[] = []
    for (let i = 0; i < story.length; i++) tracks.push(this.storyTracks && this.storyTracks[i] ? this.storyTracks[i] : null)
    for (let i = 0; i < BRIDGE_LINES.length; i++) {
      tracks.push(this.bridgeIntroTracks && this.bridgeIntroTracks[i] ? this.bridgeIntroTracks[i] : null)
    }
    this.narration.play(lines, tracks, () => {}, () => {})
  }

  /** Shows the level and starts the first countdown. */
  private beginPlay(): void {
    this.setLayersVisible(true)
    this.physicsRoot.enabled = true
    print("[BridgeLevel] Bridge: 3, 2, 1...")
    this.startCountdown()
  }

  private startCountdown(): void {
    this.finSent = false
    // Haul the FAIL sign back up out of the way.
    if (this.failSign.length > 0) this.failLifting = true
    // And the retry sign sinks away.
    if (this.signUp >= 0 && this.signDown < 0) this.signDown = this.time
    this.parkLorry()
    if (this.sfx) {
      this.sfx.stopLorryEngine()
      this.sfx.resetCountdownTicks()
    }
    this.state = "countdown"
    this.timer = 3
  }

  private tick(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.time += dt
    if (this.narration) this.narration.tick(dt)
    if (!this.isActive()) {
      if (this.state !== "hidden") {
        if (this.narration) this.narration.cancel()
        if (this.subtitles) this.subtitles.clear()
        this.introPlayedThisEntry = false
        this.pageTurnAsked = false
        this.state = "hidden"
        this.setLayersVisible(false)
        this.physicsRoot.enabled = false
        if (this.sfx) this.sfx.stopLorryEngine()
      }
      return
    }
    if (this.state === "hidden") {
      // The prologue plays first when the book is opened; the level appears once it is done.
      if (this.prologue && this.prologue.isBusy) return
      this.layoutCliffs()
      this.layoutLayers()
      if (this.playIntroNarration && !this.introPlayedThisEntry && this.narration) this.startIntro()
      else this.beginPlay()
    }
    this.layoutCliffs()
    this.updateHandNear()
    this.updateGrab(dt)
    this.updateHandGhosts()
    if (this.state !== "fell" && !this.lorryGone) {
      this.sweepHands(dt)
      this.updateSquash(dt)
    } else {
      this.prevValid[0] = this.prevValid[1] = false
    }
    this.updateHandColliders()

    switch (this.state) {
      case "intro": {
        // Waiting for the narration: no fails yet, a knocked-off lorry just goes back on the ledge.
        const p = this.lorryTr.getLocalPosition()
        if (this.heldBy < 0 && (this.inSea(p) || this.offScreen(p))) this.parkLorry()
        break
      }
      case "countdown":
        // Parked on the ledge: gravity and friction hold it, the engine is off. Dropped in the sea = a fall.
        if (this.heldBy < 0 && this.inSea(this.lorryTr.getLocalPosition())) {
          this.fall(this.lorryTr.getLocalPosition())
          break
        }
        if (this.heldBy < 0 && this.offScreen(this.lorryTr.getLocalPosition())) {
          this.lost()
          break
        }
        if (this.sfx) this.sfx.tickCountdown(this.timer)
        this.timer -= dt
        if (this.timer <= 0) {
          this.state = "driving"
          this.groundedAt = this.time
          if (this.sfx) this.sfx.startLorryEngine()
          print("[BridgeLevel] Go!")
        }
        break
      case "driving":
        this.drive(dt)
        if (this.state === "driving") this.updateTimeout(dt)
        break
      case "won": {
        // Keep driving, off the right of the screen; the next try starts once it's gone (or at the latest
        // when the timer runs out).
        if (this.heldBy < 0 && !this.lorryGone) this.engine()
        this.timer -= dt
        const p = this.lorryTr.getLocalPosition()
        if (p.x > this.halfW + this.lorryLength) this.timer = Math.min(this.timer, 0.4)
        if (this.timer <= 0 && !this.turnPageAfterWin()) this.startCountdown()
        break
      }
      case "fell":
        this.sink(dt)
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
    }
    this.keepOnPlane()
    this.updateSplash(dt)
    this.updateConfetti(dt)
    this.updateExplosion(dt)
    this.updateShark(dt)
    this.updateFailSign(dt)
    this.draw()
  }

  /** Wheels on something: a recent contact, or resting (no vertical motion) as a fallback. */
  private get grounded(): boolean {
    return this.time - this.groundedAt < 0.12 || Math.abs(this.lorry.velocity.y) < 1.5
  }

  private drive(dt: number): void {
    this.engine()
    this.checkFinish()
  }

  /** Engine and front-heavy weight: the physics side of driving (also used to drive off after a win). */
  private engine(): void {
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

  }

  /** After a win: turn to the next page (true), or false to just play again. */
  private turnPageAfterWin(): boolean {
    if (this.pageTurnAsked) return true
    if (!this.autoTurnOnWin || !this.popUpBook) return false
    this.pageTurnAsked = this.popUpBook.turnToNextPage(Math.max(0.3, this.autoTurnTime) * 1000)
    if (this.pageTurnAsked) print("[BridgeLevel] Won: turning to the next page.")
    return this.pageTurnAsked
  }

  /** Reached the flag, fell in the sea, or left the screen. */
  private checkFinish(): void {
    const p = this.lorryTr.getLocalPosition()
    if (this.heldBy < 0 && p.x >= this.exitX && p.y >= this.cliffTop - 1) {
      this.state = "won"
      this.timer = 8 // at most: the next try starts once it has driven off the screen
      this.fireConfetti(this.exitX + 4, this.cliffTop)
      if (this.sfx) this.sfx.playSuccess(0.4) // the truck's win is quieter still
      print("[BridgeLevel] The lorry made it across!")
    } else if (this.inSea(p)) {
      this.fall(p)
    } else if (this.heldBy < 0 && this.offScreen(p)) {
      this.lost()
    }
  }

  private inSea(p: vec3): boolean {
    return p.y < -this.halfH + this.board.height * this.seaHeight - 4
  }

  private fall(p: vec3): void {
    this.release()
    this.state = "fell"
    this.timer = RETRY_DELAY + Math.max(1, Math.round(this.failTime))
    this.splash(p)
    if (this.sfx) {
      this.sfx.stopLorryEngine()
      this.sfx.playSplash()
    }
    this.dropFailSign()
    this.raiseRetrySign()
    print("[BridgeLevel] Splash! The lorry fell into the sea.")
  }

  /** Completely outside the screen (any edge), e.g. flicked away. */
  private offScreen(p: vec3): boolean {
    const m = this.lorryLength * 0.6
    return p.x < -this.halfW - m || p.x > this.halfW + m || p.y > this.halfH + m || p.y < -this.halfH - m
  }

  private lost(): void {
    this.release()
    this.state = "fell"
    this.timer = RETRY_DELAY + Math.max(1, Math.round(this.failTime))
    this.dropFailSign()
    this.raiseRetrySign()
    if (this.sfx) {
      this.sfx.stopLorryEngine()
      this.sfx.playFail()
    }
    print("[BridgeLevel] The lorry left the screen.")
  }

  // ---------- the hand as one solid, swept surface ----------

  /**
   * The physics hand colliders are teleported to each new hand pose, so a quick move (or a tracking jump)
   * can skip right past the lorry. Here the hand's shadow is swept from last frame's pose to this one in
   * small steps; wherever it crosses the lorry, the lorry is pushed out on the side the hand came from and
   * takes on the hand's speed there (a flick), with a little spin.
   */
  private sweepHands(dt: number): void {
    const R = this.lorryRadius
    const half = Math.max(0.05, (this.lorryLength - 2 * R) / 2)
    let p = this.lorryTr.getLocalPosition()
    let px = p.x
    let py = p.y
    const ang = this.lorryAngle()
    const ux = Math.cos(ang) * half
    const uy = Math.sin(ang) * half
    const v = this.lorry.velocity
    let vx = v.x
    let vy = v.y
    let spin = this.lorry.angularVelocity.z
    let hit = false
    this.pressDown = false
    this.handNX[0] = this.handNX[1] = this.handNY[0] = this.handNY[1] = 0
    this.handHit[0] = this.handHit[1] = false
    for (let h = 0; h < 2; h++) {
      const shown = this.shadows.isHandShown(h) && !this.handGhost[h]
      if (!shown) {
        this.prevValid[h] = false
        continue
      }
      const cx = this.curJX[h]
      const cy = this.curJY[h]
      const cr = this.curJR[h]
      for (let j = 0; j < 26; j++) {
        const q = this.shadows.getShadowJoint(h, j)
        cx[j] = q[0]
        cy[j] = q[1]
        cr[j] = q[2]
      }
      const ox = this.prevValid[h] ? this.prevJX[h] : cx
      const oy = this.prevValid[h] ? this.prevJY[h] : cy
      // Skip the sweep when the hand (where it was and where it is) isn't near the lorry at all.
      let minX = 1e9
      let maxX = -1e9
      let minY = 1e9
      let maxY = -1e9
      for (let j = 0; j < 26; j++) {
        minX = Math.min(minX, cx[j], ox[j])
        maxX = Math.max(maxX, cx[j], ox[j])
        minY = Math.min(minY, cy[j], oy[j])
        maxY = Math.max(maxY, cy[j], oy[j])
      }
      const reach = this.lorryLength * 0.5 + R + 4
      if (minX > px + reach || maxX < px - reach || minY > py + reach || maxY < py - reach) {
        this.prevJX[h].set(cx)
        this.prevJY[h].set(cy)
        this.prevValid[h] = true
        continue
      }
      // Enough steps that no joint moves more than half the lorry's radius per step.
      let move = 0
      for (let j = 0; j < 26; j++) move = Math.max(move, Math.abs(cx[j] - ox[j]) + Math.abs(cy[j] - oy[j]))
      const steps = Math.max(1, Math.min(16, Math.ceil(move / Math.max(0.3, R * 0.5))))
      for (let st = 1; st <= steps; st++) {
        const t = st / steps
        for (const bone of this.bones) {
          if (bone.hand !== h) continue
          const a = bone.a
          const b = bone.b
          const ax = ox[a] + (cx[a] - ox[a]) * t
          const ay = oy[a] + (cy[a] - oy[a]) * t
          const bx = ox[b] + (cx[b] - ox[b]) * t
          const by = oy[b] + (cy[b] - oy[b]) * t
          const rb = Math.max(0.3, Math.min(cr[a], cr[b]))
          // Closest points: lorry spine (px +- u) vs bone (a..b).
          this.closestSegSeg(px - ux, py - uy, px + ux, py + uy, ax, ay, bx, by)
          const lx = px - ux + 2 * ux * this.segS
          const ly = py - uy + 2 * uy * this.segS
          const hx = ax + (bx - ax) * this.segT
          const hy = ay + (by - ay) * this.segT
          let nx = lx - hx
          let ny = ly - hy
          let d = Math.sqrt(nx * nx + ny * ny)
          const pen = R + rb - d
          if (pen <= 0) continue
          // The hand's velocity at the contact.
          // (Same point of the bone, this frame minus last frame, over the frame time.)
          const cvx = cx[a] + (cx[b] - cx[a]) * this.segT
          const cvy = cy[a] + (cy[b] - cy[a]) * this.segT
          const hvx = (cvx - (ox[a] + (ox[b] - ox[a]) * this.segT)) / Math.max(0.001, dt)
          const hvy = (cvy - (oy[a] + (oy[b] - oy[a]) * this.segT)) / Math.max(0.001, dt)
          if (d < 0.0001) {
            // Right on the line: push the way the hand is moving (or up).
            const hs = Math.sqrt(hvx * hvx + hvy * hvy)
            nx = hs > 0.001 ? hvx / hs : 0
            ny = hs > 0.001 ? hvy / hs : 1
            d = 1
          } else {
            nx /= d
            ny /= d
          }
          px += nx * pen
          py += ny * pen
          // Take on the hand's speed along the push (never slower than the hand), with a little friction.
          const rel = (hvx - vx) * nx + (hvy - vy) * ny
          if (rel > 0) {
            const k = rel * this.flickStrength
            vx += nx * k
            vy += ny * k
            const tx = -ny
            const ty = nx
            const tang = ((hvx - vx) * tx + (hvy - vy) * ty) * 0.25
            vx += tx * tang
            vy += ty * tang
            // Off-centre hits spin it: torque from the contact's lever arm.
            const rx = lx - px
            const ry = ly - py
            spin += ((rx * ny - ry * nx) * k * 3) / (this.lorryLength * this.lorryLength * 0.25)
          }
          // For squishing: pushed down (onto something), and which way each hand pushes.
          if (ny < -0.4) this.pressDown = true
          this.handNX[h] += nx
          this.handNY[h] += ny
          this.handHit[h] = true
          hit = true
        }
      }
      this.prevJX[h].set(cx)
      this.prevJY[h].set(cy)
      this.prevValid[h] = true
    }
    if (!hit) return
    const sp = Math.sqrt(vx * vx + vy * vy)
    if (sp > 900) {
      vx *= 900 / sp
      vy *= 900 / sp
    }
    spin = Math.max(-15, Math.min(15, spin))
    this.lorryTr.setLocalPosition(new vec3(px, py, 0))
    this.lorry.velocity = new vec3(vx, vy, 0)
    this.lorry.angularVelocity = new vec3(0, 0, spin)
  }

  /** After a drop: a hand that was holding off starts pushing again once the lorry no longer touches it. */
  private updateHandGhosts(): void {
    if (this.heldBy >= 0) return
    for (let h = 0; h < 2; h++) {
      if (this.handGhost[h] && !this.handTouchesLorry(h)) this.handGhost[h] = false
    }
  }

  /** Whether any of a hand's bones overlaps the lorry (its capsule), with a small margin. */
  private handTouchesLorry(h: number): boolean {
    if (this.lorryGone || !this.shadows.isHandShown(h) || !this.handNear[h]) return false
    const R = this.lorryRadius
    const half = Math.max(0.05, (this.lorryLength - 2 * R) / 2)
    const p = this.lorryTr.getLocalPosition()
    const ang = this.lorryAngle()
    const ux = Math.cos(ang) * half
    const uy = Math.sin(ang) * half
    for (const bone of this.bones) {
      if (bone.hand !== h) continue
      const a = this.shadows.getShadowJoint(h, bone.a)
      const b = this.shadows.getShadowJoint(h, bone.b)
      this.closestSegSeg(p.x - ux, p.y - uy, p.x + ux, p.y + uy, a[0], a[1], b[0], b[1])
      const dx = p.x - ux + 2 * ux * this.segS - (a[0] + (b[0] - a[0]) * this.segT)
      const dy = p.y - uy + 2 * uy * this.segS - (a[1] + (b[1] - a[1]) * this.segT)
      const rb = Math.max(0.3, Math.min(a[2], b[2]))
      if (Math.sqrt(dx * dx + dy * dy) < R + rb + 0.5) return true
    }
    return false
  }

  /** Whether each hand's shadow is within about a lorry length of the lorry (a quick box test). */
  private updateHandNear(): void {
    const p = this.lorryTr.getLocalPosition()
    const reach = this.lorryLength * 1.5 + 10
    for (let h = 0; h < 2; h++) {
      this.handNear[h] = false
      // After a fail (in the sea, off the screen, blown up) the hands leave the lorry alone.
      if (this.lorryGone || this.state === "fell" || !this.shadows.isHandShown(h)) continue
      let minX = 1e9
      let maxX = -1e9
      let minY = 1e9
      let maxY = -1e9
      for (let j = 0; j < 26; j++) {
        const q = this.shadows.getShadowJoint(h, j)
        minX = Math.min(minX, q[0])
        maxX = Math.max(maxX, q[0])
        minY = Math.min(minY, q[1])
        maxY = Math.max(maxY, q[1])
      }
      this.handNear[h] = !(minX > p.x + reach || maxX < p.x - reach || minY > p.y + reach || maxY < p.y - reach)
    }
  }

  /** Closest points between segments p0-p1 and q0-q1; leaves the parameters in segS (on p) and segT (on q). */
  private closestSegSeg(p0x: number, p0y: number, p1x: number, p1y: number, q0x: number, q0y: number, q1x: number, q1y: number): void {
    const d1x = p1x - p0x
    const d1y = p1y - p0y
    const d2x = q1x - q0x
    const d2y = q1y - q0y
    const rx = p0x - q0x
    const ry = p0y - q0y
    const a = d1x * d1x + d1y * d1y
    const e = d2x * d2x + d2y * d2y
    const f = d2x * rx + d2y * ry
    let s = 0
    let t = 0
    if (a <= 1e-8 && e <= 1e-8) {
      s = t = 0
    } else if (a <= 1e-8) {
      t = Math.max(0, Math.min(1, f / e))
    } else {
      const c = d1x * rx + d1y * ry
      if (e <= 1e-8) {
        s = Math.max(0, Math.min(1, -c / a))
      } else {
        const b = d1x * d2x + d1y * d2y
        const denom = a * e - b * b
        s = denom > 1e-8 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0
        t = (b * s + f) / e
        if (t < 0) {
          t = 0
          s = Math.max(0, Math.min(1, -c / a))
        } else if (t > 1) {
          t = 1
          s = Math.max(0, Math.min(1, (b - c) / a))
        }
      }
    }
    this.segS = s
    this.segT = t
  }

  // ---------- pinch grab ----------

  /** The pinch point of a hand on the screen: between the shadows of its thumb and index tips (board cm). */
  private pinchPoint(hand: number): number[] {
    const t = this.shadows.getShadowJoint(hand, 5)
    const i = this.shadows.getShadowJoint(hand, 10)
    return [(t[0] + i[0]) * 0.5, (t[1] + i[1]) * 0.5]
  }

  /**
   * Pinch on the lorry to pick it up by that point: the pinched spot stays under the fingers, and the lorry
   * hangs and swings from it like a real thing held in the hand (driven through its velocity, so it still
   * collides and keeps its momentum). Opening the fingers drops it, or throws it if you were moving.
   */
  private updateGrab(dt: number): void {
    if (!this.pinchGrab || !this.shadows.hands) return
    const canGrab = this.state === "countdown" || this.state === "driving" || this.state === "won"
    for (let h = 0; h < 2; h++) {
      const pinching = this.shadows.isHandShown(h) && this.shadows.hands.isPinching(h)
      const started = pinching && !this.wasPinching[h]
      this.wasPinching[h] = pinching
      if (this.heldBy === h && !pinching) {
        this.release()
      } else if (started && this.heldBy < 0 && canGrab) {
        const q = this.pinchPoint(h)
        const local = this.toLorryFrame(q[0], q[1])
        if (this.onLorry(local[0], local[1])) {
          this.heldBy = h
          this.holdX = local[0]
          this.holdY = local[1]
          this.holdSpin = this.lorry.angularVelocity.z
          this.handGhost[0] = this.handGhost[1] = true
          print("[BridgeLevel] Picked up the lorry.")
        }
      }
    }
    if (this.heldBy < 0) return
    if (!canGrab || !this.shadows.isHandShown(this.heldBy)) {
      this.release()
      return
    }
    const q = this.pinchPoint(this.heldBy)
    const p = this.lorryTr.getLocalPosition()
    const ang = this.lorryAngle()
    const c = Math.cos(ang)
    const sn = Math.sin(ang)
    // The held point relative to the lorry's centre (same frame as drawLorry: wheels' bottom at -radius).
    const ly = this.holdY - this.lorryRadius
    const ax = this.holdX * c - ly * sn
    const ay = this.holdX * sn + ly * c
    // Swing: gravity turns the lorry about the held point (a pendulum), damped so it settles.
    const rx = -ax // centre relative to the held point
    const ry = -ay
    const inertia = (this.lorryLength * this.lorryLength) / 12 + rx * rx + ry * ry
    this.holdSpin += ((-rx * 980) / Math.max(1, inertia)) * dt
    this.holdSpin *= Math.max(0, 1 - 2.5 * dt)
    this.holdSpin = Math.max(-12, Math.min(12, this.holdSpin))
    this.lorry.angularVelocity = new vec3(0, 0, this.holdSpin)
    // Move the centre so the held point lands on the pinch (most of the gap each frame: no jitter).
    const k = Math.min(1, 25 * dt) / Math.max(0.001, dt)
    let vx = (q[0] - ax - p.x) * k
    let vy = (q[1] - ay - p.y) * k
    const sp = Math.sqrt(vx * vx + vy * vy)
    if (sp > 800) {
      vx *= 800 / sp
      vy *= 800 / sp
    }
    this.lorry.velocity = new vec3(vx, vy, 0)
  }

  /**
   * In the water the lorry sinks slowly: strong water drag, a gentle sinking speed and a little rocking,
   * instead of carrying on at full fall speed.
   */
  private sink(dt: number): void {
    if (this.lorryGone) return
    const p = this.lorryTr.getLocalPosition()
    if (p.y > -this.halfH + this.board.height * this.seaHeight) return
    const v = this.lorry.velocity
    const k = Math.min(1, 4 * dt)
    const vx = v.x * (1 - k)
    const vy = v.y + (-6 - v.y) * k // settle to sinking at 6 cm/s
    this.lorry.velocity = new vec3(vx, vy, 0)
    const w = this.lorry.angularVelocity.z
    this.lorry.angularVelocity = new vec3(0, 0, w * (1 - k) + Math.sin(this.time * 2.3) * 0.15 * k)
  }

  // ---------- shark ----------

  /** Sends the fin once per try when the lorry passes halfway to the flag; it swims right to left. */
  private updateShark(dt: number): void {
    if (this.sharkFin && !this.finSent && !this.lorryGone && this.state === "driving") {
      const p = this.lorryTr.getLocalPosition()
      if (p.x >= (this.startX + this.exitX) * 0.5) {
        this.finSent = true
        this.finActive = true
        this.finX = this.halfW + 8
      }
    }
    if (!this.finActive) return
    this.finX -= Math.max(1, this.sharkSpeed) * dt
    if (this.finX < -this.halfW - 8) this.finActive = false
  }

  /**
   * A curved dorsal fin at the waterline (swept back: it's swimming left), bobbing, with a little ripple.
   * Drawn on the far water sheet, behind the near water.
   */
  private drawShark(): void {
    if (!this.finActive) return
    const s = this.lorryLength * 0.32 // fin height, about a third of the lorry
    const x = this.finX
    const sea = -this.halfH + this.board.height * this.seaHeight
    const y = sea - 3.2 + Math.sin(this.time * 2.1) * 0.35
    const tilt = Math.sin(this.time * 1.3) * 0.04
    const pts = [
      [-0.55, 0],
      [-0.33, 0.45],
      [-0.04, 0.82],
      [0.26, 1.0], // tip, swept back
      [0.2, 0.62],
      [0.29, 0.26],
      [0.44, 0]
    ].map((q) => [x + (q[0] + q[1] * tilt) * s, y + q[1] * s])
    this.poly(pts, 0)
    // A hint of the shark's back under the fin (head to the left, the way it swims), arching just out of the
    // water so the fin doesn't look cut off, and the tip of its tail flicking up behind.
    const back: number[][] = []
    for (let i = 0; i <= 12; i++) {
      const t = i / 12
      back.push([x + (-1.5 + 2.7 * t) * s, y - 0.18 * s + 0.32 * s * Math.sin(Math.PI * t)])
    }
    this.poly(back, 0)
    const flick = Math.sin(this.time * 3.2) * 0.08
    this.poly([[x + 1.55 * s, y - 0.12 * s], [x + 1.95 * s, y + (0.42 + flick) * s], [x + 1.78 * s, y - 0.12 * s]], 0)
    // Ripple: a thin wake streaming back (to the right) from the fin.
    for (let i = 0; i < 3; i++) {
      const wx = x + s * (0.5 + i * 0.45)
      const lift = Math.sin(this.time * 5 + i) * 0.15
      this.line(wx, y + 0.2 + lift, wx + s * 0.32, y + 0.05 + lift, 0.3, 0.55 + i * 0.12)
    }
  }

  // ---------- squish, time-out, explosion ----------

  /**
   * Pressing the lorry down onto a cliff, or squeezing it between both hands, squishes it flat; it springs
   * back when let go, and pops if squished for long enough.
   */
  private updateSquash(dt: number): void {
    // Only while playing (a won lorry can't be squished into a fail).
    if (this.state !== "countdown" && this.state !== "driving") {
      this.squash = Math.max(0, this.squash - dt * 2)
      return
    }
    const p = this.lorryTr.getLocalPosition()
    const onCliff = Math.abs(p.x) > this.gapWidth * 0.5 && p.y - this.lorryRadius <= this.cliffTop + 1.5
    let squeezed = false
    if (this.handHit[0] && this.handHit[1]) {
      const l0 = Math.max(0.0001, Math.sqrt(this.handNX[0] ** 2 + this.handNY[0] ** 2))
      const l1 = Math.max(0.0001, Math.sqrt(this.handNX[1] ** 2 + this.handNY[1] ** 2))
      squeezed = (this.handNX[0] * this.handNX[1] + this.handNY[0] * this.handNY[1]) / (l0 * l1) < -0.3
    }
    const pressed = (this.pressDown && onCliff) || squeezed
    if (pressed) this.squash += dt / Math.max(0.05, this.squishTime)
    else this.squash = Math.max(0, this.squash - dt * 2)
    if (this.squash >= 1) this.explode("squished")
  }

  /** Too long driving, or stuck in one place: the fuse lights (it shakes), then it blows up. */
  private updateTimeout(dt: number): void {
    if (this.fuse > 0) {
      this.fuse -= dt
      if (this.fuse <= 0) this.explode(this.driveTime >= this.levelTime ? "time ran out" : "stuck")
      return
    }
    this.driveTime += dt
    const v = this.lorry.velocity
    const moving = Math.sqrt(v.x * v.x + v.y * v.y) > 3 || this.heldBy >= 0
    this.stuckFor = moving ? 0 : this.stuckFor + dt
    if (this.driveTime >= this.levelTime || this.stuckFor >= this.stuckLimit) {
      this.fuse = 1.5
      print("[BridgeLevel] Fuse lit (" + (this.driveTime >= this.levelTime ? "out of time" : "stuck") + ")")
    }
  }

  /** Blows the lorry up: a dark burst, flying chunks and smoke; it's gone until the next try (a fail). */
  private explode(why: string): void {
    if (this.lorryGone) return
    this.release()
    const p = this.lorryTr.getLocalPosition()
    const L = this.lorryLength
    const cy = p.y + L * 0.1
    this.burstX = p.x
    this.burstY = cy
    this.burstAge = 0
    this.burstRot = Math.random() * Math.PI
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 150 + Math.random() * 300
      this.confetti.push({
        x: p.x + (Math.random() - 0.5) * L * 0.5,
        y: cy + (Math.random() - 0.5) * L * 0.2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + 150,
        a: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 20,
        s: L * (0.04 + Math.random() * 0.07),
        shade: 0,
        ph: 0,
        age: 0,
        heavy: true
      })
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2
      this.puffs.push({
        x: p.x + Math.cos(a) * L * 0.2,
        y: cy + Math.sin(a) * L * 0.15,
        vx: Math.cos(a) * (20 + Math.random() * 40),
        vy: Math.sin(a) * (20 + Math.random() * 40) + 25,
        r: L * (0.12 + Math.random() * 0.12),
        age: 0
      })
    }
    // Park the body out of the way, frozen, until the next try.
    this.lorryGone = true
    this.squash = 0
    this.fuse = -1
    this.lorry.velocity = vec3.zero()
    this.lorry.angularVelocity = vec3.zero()
    this.lorry.dynamic = false
    this.lorryTr.setLocalPosition(new vec3(0, -this.halfH - 400, 0))
    this.state = "fell"
    this.timer = RETRY_DELAY + Math.max(1, Math.round(this.failTime))
    this.dropFailSign()
    this.raiseRetrySign()
    if (this.sfx) {
      this.sfx.stopLorryEngine()
      this.sfx.playFail()
    }
    print("[BridgeLevel] Boom! The lorry blew up (" + why + ").")
  }

  private updateExplosion(dt: number): void {
    if (this.burstAge >= 0) {
      this.burstAge += dt
      if (this.burstAge > 0.35) this.burstAge = -1
    }
    if (this.puffs.length === 0) return
    const next: {x: number; y: number; vx: number; vy: number; r: number; age: number}[] = []
    for (const q of this.puffs) {
      q.age += dt
      q.vx *= 1 - Math.min(0.8, 1.5 * dt)
      q.vy *= 1 - Math.min(0.8, 1.5 * dt)
      q.x += q.vx * dt
      q.y += q.vy * dt
      if (q.age < 1.4) next.push(q)
    }
    this.puffs = next
  }

  /** The dark burst (a spiky star that grows and fades fast) and the smoke puffs (grow and fade). */
  private drawExplosion(): void {
    for (const q of this.puffs) {
      const t = q.age / 1.4
      this.disc(q.x, q.y, q.r * (1 + 1.6 * t), 0.35 + 0.65 * t)
    }
    if (this.burstAge < 0) return
    const t = this.burstAge / 0.35
    const R = this.lorryLength * (0.5 + 1.3 * t)
    const inner = R * 0.45
    const shade = 0.1 + 0.85 * t
    const spikes = 11
    const c0 = this.verts.length / FLOATS_PER_VERTEX
    this.vertex(this.burstX, this.burstY, shade)
    for (let i = 0; i < spikes * 2; i++) {
      const a = this.burstRot + (i / (spikes * 2)) * Math.PI * 2
      // Uneven spikes (fixed per burst by the angle).
      const r = i % 2 === 0 ? R * (0.75 + 0.25 * this.noise(i, 13)) : inner
      this.vertex(this.burstX + Math.cos(a) * r, this.burstY + Math.sin(a) * r, shade)
    }
    for (let i = 0; i < spikes * 2; i++) {
      const j = (i + 1) % (spikes * 2)
      this.tri(c0, c0 + 1 + i, c0 + 1 + j)
    }
  }

  /** A board point in the lorry's own frame: x along the lorry from its middle, y up from the wheels' bottom. */
  private toLorryFrame(x: number, y: number): number[] {
    const p = this.lorryTr.getLocalPosition()
    const ang = this.lorryAngle()
    const c = Math.cos(ang)
    const sn = Math.sin(ang)
    const dx = x - p.x
    const dy = y - p.y
    return [dx * c + dy * sn, -dx * sn + dy * c + this.lorryRadius]
  }

  /** Whether a lorry-frame point is on the lorry's outline (cargo box, cab, chassis, wheels), within the allowance. */
  private onLorry(x: number, y: number): boolean {
    const L = this.lorryLength
    const wr = L * 0.11
    const m = Math.max(0, this.grabReach)
    const inBox = (x0: number, y0: number, x1: number, y1: number): boolean =>
      x >= x0 - m && x <= x1 + m && y >= y0 - m && y <= y1 + m
    if (inBox(-L * 0.5, wr * 1.1, L * 0.18, wr * 1.1 + L * 0.36)) return true // cargo box
    if (inBox(L * 0.2, wr * 1.1, L * 0.46, wr * 1.1 + L * 0.33)) return true // cab
    if (inBox(-L * 0.5, wr * 0.9, L * 0.5, wr * 1.4)) return true // chassis
    for (const wx of [-L * 0.3, L * 0.3]) {
      const dx = x - wx
      const dy = y - wr
      if (Math.sqrt(dx * dx + dy * dy) <= wr + m) return true // wheels
    }
    return false
  }

  /** Lets go of the lorry: it keeps its motion (a throw), within reason. */
  private release(): void {
    if (this.heldBy < 0) return
    this.heldBy = -1
    const v = this.lorry.velocity
    const sp = Math.sqrt(v.x * v.x + v.y * v.y)
    if (sp > 300) this.lorry.velocity = new vec3((v.x * 300) / sp, (v.y * 300) / sp, 0)
    print("[BridgeLevel] Dropped the lorry.")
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
      // The hand holding the lorry doesn't also push it.
      // Far hands' colliders are off: nothing for them to touch, and ~35 bodies a hand to move each frame.
      const shown = this.shadows.isHandShown(bone.hand) && !this.handGhost[bone.hand] && this.handNear[bone.hand]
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
    this.verts.length = 0
    this.idx.length = 0
    this.drawPlay()
    this.drawWater()
    replaceMesh(this.builder, this.verts, this.idx)
  }

  /** Starts drawing onto a sheet: its tissue lightening and edge softness apply to everything drawn. */
  /** Following shapes go on this sheet (its placement, tissue fade and edge softness). */
  private begin(layer: Layer): void {
    this.cur = layer
    this.sheetFade = 1 - Math.pow(1 - Math.max(0, Math.min(1, this.tissueFade)), layer.sheets)
    this.feather = this.edgeSoftness * (1 + layer.sheets * 1.5)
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

    this.drawSplash()

    this.drawConfetti()

    this.drawExplosion()

    this.drawFailSign()

    this.drawRetrySign()

    // Countdown: small shadow digit at the top middle.
    if (this.state === "countdown") {
      const d = Math.max(1, Math.min(3, Math.ceil(this.timer)))
      // Below the light's soft top edge, in the lit part of the screen.
      this.digit(d, 0, hh - Math.max(16, hh * 0.5) - this.digitHeight, this.digitHeight)
    }
  }

  /**
   * Rough sea on the two sheets behind the paper: two waves on each, sliding opposite ways, with a faster
   * ripple on top for chop. The tissue in front lightens and softens them, the far sheet more.
   */
  private drawWater(): void {
    const sea = -this.halfH + this.board.height * this.seaHeight
    const w = this.halfW + 25
    // Filled to just below the screen's bottom edge (the sheets are scaled to line up with the screen from the
    // viewer's eye, so this is the screen's bottom as you see it). Not further: the water is a Min-blended shadow,
    // and a fill hanging far below the screen darkened the pop-up book in front of the wall.
    const bottom = -this.halfH - 3
    const sheets = [
      {layer: this.farLayer, waves: [{shade: 0.45, speed: -2.3, lift: 4.2, amp: 1.3}, {shade: 0.3, speed: 0.9, lift: 2.4, amp: 1.6}]},
      {layer: this.nearLayer, waves: [{shade: 0.35, speed: -1.3, lift: 0.6, amp: 1.6}, {shade: 0.15, speed: 1.7, lift: -1.2, amp: 1.8}]}
    ]
    let l = 0
    for (const sheet of sheets) {
      this.begin(sheet.layer)
      for (const W of sheet.waves) {
        const base = sea - 4 + W.lift
        const n = 60
        const xs = this.waveX
        const ys = this.waveY
        for (let i = 0; i <= n; i++) {
          const x = -w + (2 * w * i) / n
          const swell = Math.sin(x * 0.35 + this.time * W.speed + l * 1.7)
          const chop = 0.35 * Math.sin(x * 1.1 - this.time * W.speed * 1.8 + l)
          xs[i] = x
          ys[i] = base + W.amp * (swell + chop)
        }
        this.strip(xs, ys, n + 1, bottom, W.shade)
        l++
      }
      if (sheet.layer === this.farLayer) {
        this.drawClouds()
        // The shark swims on the far sheet: the near water in front hides most of it; the fin and its back show.
        this.drawShark()
      }
    }
  }

  /**
   * The van (Assets/Puzzles/Truck Scene/05-foreground.png): a rounded camper van with three side windows,
   * the cat at the wheel in the cab window, wheel arches, bumpers, a side stripe and a headlight.
   * Shadows can't be cut (Min blending only darkens), so the body is built from thin vertical strips that
   * leave the windows, stripe, arch gaps and headlight out. Shapes are measured in the art's pixels.
   */
  private drawLorry(): void {
    if (this.lorryGone) return
    const L = this.lorryLength
    let p = this.lorryTr.getLocalPosition()
    // The fuse is lit: it shakes, harder as it runs down.
    if (this.fuse > 0) {
      const j = (1 - this.fuse / 1.5) * 0.9 + 0.2
      p = new vec3(p.x + (Math.random() - 0.5) * j, p.y + (Math.random() - 0.5) * j, 0)
    }
    const ang = this.lorryAngle()
    const c = Math.cos(ang)
    const s = Math.sin(ang)
    // Squished: flatter and a little longer, sitting on its wheels' line.
    const sx = 1 + 0.3 * this.squash
    const sy = 1 - 0.6 * this.squash
    const g0 = -this.lorryRadius // ground line under the wheels, in the body frame
    // Art pixels -> lorry frame: bumper to bumper (232..1172 px) is the lorry's length; y up from the tyres.
    const k = L / 940
    const xf = (px: number, py: number): number[] => {
      const bx = (px - 702) * k * sx
      const by = (VAN_GROUND - py) * k * sy + g0
      return [p.x + bx * c - by * s, p.y + bx * s + by * c]
    }
    const quad = (x0: number, t0: number, b0: number, x1: number, t1: number, b1: number): void => {
      this.poly([xf(x0, b0), xf(x1, b1), xf(x1, t1), xf(x0, t0)], 0)
    }
    // Body: columns from the rear (250 px) to the nose (1165 px).
    const n = 72
    const segs: number[] = []
    for (let i = 0; i < n; i++) {
      const x0 = 250 + (915 * i) / n
      const x1 = 250 + (915 * (i + 1)) / n
      const xm = (x0 + x1) / 2
      vanColumn(xm, segs)
      for (let j = 0; j < segs.length; j += 2) {
        const first = j === 0
        const last = j === segs.length - 2
        quad(
          x0, first ? vanTop(x0) : segs[j], last ? vanBottom(x0) : segs[j + 1],
          x1, first ? vanTop(x1) : segs[j], last ? vanBottom(x1) : segs[j + 1]
        )
      }
    }
    // Bumpers.
    quad(232, 620, 662, 305, 620, 662)
    quad(1065, 620, 665, 1170, 620, 665)
    // The cat at the wheel: head, ears, shoulders, and a paw on the steering wheel.
    const head = xf(915, 378)
    this.disc(head[0], head[1], 44 * k * Math.min(sx, sy), 0)
    this.poly([xf(868, 350), xf(872, 322), xf(902, 342)], 0)
    this.poly([xf(930, 340), xf(952, 314), xf(962, 352)], 0)
    this.poly([xf(872, 455), xf(888, 405), xf(950, 405), xf(965, 455)], 0)
    this.line(...(xf(950, 430) as [number, number]), ...(xf(1010, 418) as [number, number]), 12 * k, 0)
    this.line(...(xf(1000, 452) as [number, number]), ...(xf(1030, 400) as [number, number]), 9 * k, 0)
    // Wheels: tyre rings around a light hub.
    for (const wx of [416, 958]) {
      const q = xf(wx, 661)
      const squish = 1 - 0.35 * this.squash
      this.tyre(q[0], q[1], 78 * k * squish, 37 * k * squish, 0)
    }
  }

  /** A tyre: a ring (annulus) of shadow, outer and inner radius. */
  private tyre(cx: number, cy: number, ro: number, ri: number, shade: number): void {
    const segs = 16
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2
      const a1 = ((i + 1) / segs) * Math.PI * 2
      this.poly(
        [
          [cx + Math.cos(a0) * ri, cy + Math.sin(a0) * ri],
          [cx + Math.cos(a0) * ro, cy + Math.sin(a0) * ro],
          [cx + Math.cos(a1) * ro, cy + Math.sin(a1) * ro],
          [cx + Math.cos(a1) * ri, cy + Math.sin(a1) * ri]
        ],
        shade
      )
    }
  }

  /**
   * Big splash where the lorry hits the sea, all particles: a burst of droplets thrown up and out (more
   * forward, the way it was going) that arc back down into the sea.
   */
  /**
   * Splash where the lorry hits the water: from the point that went in first (its lowest end, at the
   * surface), and limited to the lorry's size: about as much water as the lorry displaces, thrown no wider
   * than the lorry and no higher than about its length (more for a faster impact).
   */
  private splash(p: vec3): void {
    const k = Math.max(0, this.splashSize)
    if (k <= 0) return
    const sea = -this.halfH + this.board.height * this.seaHeight - 3
    const L = this.lorryLength
    // The end of the lorry that's lowest is where it broke the surface.
    const ang = this.lorryAngle()
    const half = L * 0.5
    const ex = Math.cos(ang) * half
    const ey = Math.sin(ang) * half
    const hitX = ey < 0 ? p.x + ex : p.x - ex
    const v = this.lorry.velocity
    const impact = Math.min(1, Math.sqrt(v.x * v.x + v.y * v.y) / 250)
    // Highest a drop goes: up to about the lorry's length (v = sqrt(2 g h)).
    const gravity = 450
    const maxH = L * (0.5 + 0.6 * impact) * k
    const vMax = Math.sqrt(2 * gravity * maxH)
    // About a third of the lorry's side area, in drops of about 0.5 cm.
    const area = L * L * 0.45
    const count = Math.max(16, Math.min(90, Math.round((area * 0.35 * k) / 0.7)))
    const lean = Math.max(-0.35, Math.min(0.35, v.x * 0.004))
    for (let i = 0; i < count; i++) {
      // Up, fanned a little, leaning the way it was going.
      const a = Math.PI / 2 + (Math.random() - 0.5) * 1.3 - lean
      const speed = vMax * (0.35 + 0.65 * Math.random())
      this.drops.push({
        x: hitX + (Math.random() - 0.5) * L * 0.5,
        y: sea + Math.random() * 1.5,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        r: (0.3 + Math.random() * 0.45) * Math.sqrt(k)
      })
    }
  }


  private updateSplash(dt: number): void {
    const sea = -this.halfH + this.board.height * this.seaHeight - 3
    const gravity = 450 // a little floaty, so the splash hangs in the air
    const next: {x: number; y: number; vx: number; vy: number; r: number}[] = []
    for (const d of this.drops) {
      d.vy -= gravity * dt
      d.vx *= 1 - 0.6 * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      if (d.y > sea - 2 || d.vy > 0) next.push(d)
    }
    this.drops = next
  }

  private drawSplash(): void {
    for (const d of this.drops) this.disc(d.x, d.y, d.r, 0.25)
  }

  // ---------- the air cannon (win) ----------

  /**
   * Air cannon at the success point: a burst of confetti shot up in a tight cone, in two quick pops, that
   * spins and flutters as air drag slows it, then drifts down.
   */
  private fireConfetti(x: number, y: number): void {
    const k = Math.max(0, this.confettiSize)
    if (k <= 0) return
    const count = Math.round(90 * k)
    for (let i = 0; i < count; i++) {
      const second = i > count * 0.65 // a smaller second pop
      const a = Math.PI / 2 + (Math.random() - 0.5) * 0.7
      const speed = (second ? 160 : 220) + Math.random() * 160
      this.confetti.push({
        x: x + (Math.random() - 0.5) * 2,
        y: y + 1,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        a: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 18,
        s: (0.7 + Math.random() * 0.8) * Math.sqrt(k),
        shade: 0.1 + Math.random() * 0.4,
        ph: Math.random() * Math.PI * 2,
        // The second pop fires a moment later.
        age: second ? -0.22 : 0
      })
    }
  }

  private updateConfetti(dt: number): void {
    if (this.confetti.length === 0) return
    const next: Confetti[] = []
    for (const c of this.confetti) {
      c.age += dt
      if (c.age < 0) {
        next.push(c)
        continue
      }
      if (c.heavy) {
        // Debris: a little drag, full gravity.
        c.vx *= 1 - Math.min(0.5, 0.6 * dt)
        c.vy -= 900 * dt
      } else {
        // Paper: strong air drag, gentle gravity, and a side-to-side flutter as it falls.
        const drag = 1 - Math.min(0.9, 2.4 * dt)
        c.vx = c.vx * drag + Math.sin(c.age * 5 + c.ph) * 60 * dt
        c.vy = c.vy * drag - 320 * dt
      }
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.a += c.spin * dt
      if (c.y > -this.halfH - 5 && c.age < 7) next.push(c)
    }
    this.confetti = next
  }

  private drawConfetti(): void {
    for (const c of this.confetti) {
      if (c.age < 0) continue
      // A small paper rectangle, spinning; its width pulses as it flips over.
      const w = c.s * (0.25 + 0.75 * Math.abs(Math.cos(c.age * 7 + c.ph)))
      const h = c.s * 0.55
      const ca = Math.cos(c.a)
      const sa = Math.sin(c.a)
      const corner = (u: number, v: number): number[] => [c.x + u * ca - v * sa, c.y + u * sa + v * ca]
      this.poly([corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)], c.shade)
    }
  }

  // ---------- the WAIT TO RETRY sign ----------

  private raiseRetrySign(): void {
    this.signUp = this.time + RETRY_DELAY // after the splash and the FAIL letters
    this.signDown = -1
  }

  /**
   * A wooden sign in the gap between the cliffs, pushed up from below like a stage prop: three rough
   * planks (chipped, uneven edges) on two posts, "RETRY" with the seconds left below it. Pale planks
   * (light shadow) so the dark lettering reads.
   */
  private drawRetrySign(): void {
    if (this.signUp < 0 || this.time < this.signUp) return
    // Rise with a little overshoot (back-out), sink smoothly.
    const t = Math.min(1, (this.time - this.signUp) / 0.6)
    const c = 1.6
    let r = 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)
    if (this.signDown >= 0) {
      const d = Math.min(1, (this.time - this.signDown) / 0.4)
      r *= 1 - d * d * (3 - 2 * d)
      if (d >= 1) {
        this.signUp = this.signDown = -1
        return
      }
    }
    // Letter height: big, but the sign (about 5.2 letter heights wide) still fits in the gap.
    const h = Math.min(this.board.height * 0.06, Math.max(2, this.gapWidth - 2) / 5.2)
    const word = "RETRY"
    // Counts down from the moment it comes up: it rises when the timer reaches the count (5, 4, ... 1).
    const showDigit = this.state === "fell"
    const unitsOf = (txt: string): number => {
      let u = 0
      for (const ch of txt) u += ch === " " ? 0.45 : 0.72
      return u
    }
    const textW = unitsOf(word) * h
    const w = textW + h * 1.6
    const plankH = h * 1.0
    const gap = h * 0.1
    const signH = plankH * 3 + gap * 2
    // Resting in the gap just above the sea, against the lit sky: the pale planks only show where nothing
    // darker is behind them (shadows keep the darker of the two), so not down in the water.
    const restBottom = -this.halfH + this.board.height * this.seaHeight + 3
    const hidden = -this.halfH - signH - 3
    const bottom = hidden + (restBottom - hidden) * r
    // Posts, then the planks (bottom to top), each its own rough shape.
    const postW = h * 0.45
    // Posts sit behind the planks: shadows keep the darker of two shapes, so a post is only drawn where no
    // plank covers it (below the sign, and in the thin gaps between the planks).
    for (const sx of [-w * 0.3, w * 0.3]) {
      this.rect(sx - postW / 2, -this.halfH - 30, sx + postW / 2, bottom + plankH * 0.2, 0.25)
      for (let k = 1; k < 3; k++) {
        const gy = bottom + k * (plankH + gap)
        this.rect(sx - postW / 2, gy - gap - plankH * 0.08, sx + postW / 2, gy + plankH * 0.08, 0.25)
      }
    }
    for (let k = 0; k < 3; k++) {
      const y0 = bottom + k * (plankH + gap)
      // Each plank is a little offset and a different length, like hand-cut wood.
      const off = (this.noise(k, 1) - 0.5) * h * 0.5
      const lw = w * (0.96 + 0.06 * this.noise(k, 2))
      this.plank(off - lw / 2, off + lw / 2, y0, y0 + plankH, k, 0.6)
    }
    // RETRY with the countdown under it: the two lines centred, as a block, on the three planks.
    const drawLine = (txt: string, x: number, y: number): number => {
      for (const ch of txt) {
        if (ch === " ") {
          x += 0.45 * h
          continue
        }
        const g = LETTERS[ch]
        if (g) this.strokes(g.strokes, x + 0.06 * h, y, h, 0)
        x += 0.72 * h
      }
      return x
    }
    const lineGap = h * 0.4
    const blockBottom = bottom + (signH - (2 * h + lineGap)) / 2
    drawLine(word, -(unitsOf(word) * h) / 2, blockBottom + h + lineGap)
    if (showDigit) {
      const d = Math.max(1, Math.min(5, Math.ceil(this.timer)))
      const gl = GLYPHS[d]
      if (gl) this.strokes(gl, -0.3 * h, blockBottom, h, 0)
    }
  }

  /** Repeatable pseudo-random 0..1 (the planks keep the same chips every frame). */
  private noise(i: number, k: number): number {
    const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
    return v - Math.floor(v)
  }

  /**
   * One rough wooden plank from x0 to x1, y0 to y1: uneven top and bottom edges, a few chips bitten out
   * of them, slightly ragged ends, and a faint grain line. Built as a strip of columns, so the chips
   * (dents in the outline) draw correctly, with a soft edge all round.
   */
  private plank(x0: number, x1: number, y0: number, y1: number, id: number, shade: number): void {
    const n = 18
    const ph = y1 - y0
    const xs: number[] = []
    const tops: number[] = []
    const bots: number[] = []
    for (let i = 0; i <= n; i++) {
      const u = i / n
      xs.push(x0 + (x1 - x0) * u)
      // Uneven edges.
      let top = y1 - (this.noise(id * 31 + i, 3) * 0.1) * ph
      let bot = y0 + (this.noise(id * 31 + i, 4) * 0.1) * ph
      // Chips: two or three bites per plank, on either edge.
      for (let c = 0; c < 3; c++) {
        const at = 0.1 + 0.8 * this.noise(id * 7 + c, 5)
        const width = 0.04 + 0.05 * this.noise(id * 7 + c, 6)
        const depth = (0.18 + 0.2 * this.noise(id * 7 + c, 7)) * ph
        const k = Math.max(0, 1 - Math.abs(u - at) / width)
        if (k <= 0 || this.noise(id * 7 + c, 9) < 0.25) continue
        if (this.noise(id * 7 + c, 8) < 0.5) top -= depth * k
        else bot += depth * k
      }
      tops.push(top)
      bots.push(bot)
    }
    // Ragged ends: nudge the end columns in a little at one corner.
    xs[0] += (this.noise(id, 10) - 0.3) * ph * 0.25
    xs[n] -= (this.noise(id, 11) - 0.3) * ph * 0.25
    // Body: one quad per column.
    const v0 = this.verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i <= n; i++) {
      this.vertex(xs[i], tops[i], shade)
      this.vertex(xs[i], bots[i], shade)
    }
    for (let i = 0; i < n; i++) {
      const a = v0 + i * 2
      this.tri(a, a + 1, a + 3)
      this.tri(a, a + 3, a + 2)
    }
    // Soft edge: above the top, below the bottom, and past both ends.
    const f = Math.min(this.feather, ph * 0.25)
    if (f > 0) {
      const r0 = this.verts.length / FLOATS_PER_VERTEX
      for (let i = 0; i <= n; i++) {
        const ex = i === 0 ? -f : i === n ? f : 0
        this.vertex(xs[i] + ex, tops[i] + f, 1)
        this.vertex(xs[i] + ex, bots[i] - f, 1)
      }
      for (let i = 0; i < n; i++) {
        const a = v0 + i * 2
        const o = r0 + i * 2
        this.tri(a, a + 2, o + 2) // top rim
        this.tri(a, o + 2, o)
        this.tri(a + 1, o + 1, o + 3) // bottom rim
        this.tri(a + 1, o + 3, a + 3)
      }
      // Ends.
      this.tri(v0, r0, r0 + 1)
      this.tri(v0, r0 + 1, v0 + 1)
      const e = v0 + n * 2
      const eo = r0 + n * 2
      this.tri(e, e + 1, eo + 1)
      this.tri(e, eo + 1, eo)
    }
    // A faint grain line along the plank.
    const gy = y0 + ph * (0.35 + 0.3 * this.noise(id, 12))
    this.line(xs[0] + ph * 0.3, gy, xs[n] - ph * 0.3, gy + ph * 0.04, ph * 0.05, shade - 0.12)
  }

  /** Draws stroke glyphs (letter units, height 1) with round joins, at (x0, y0) bottom-left, height h. */
  private strokes(glyph: number[][][], x0: number, y0: number, h: number, shade: number): void {
    const t = h * 0.13
    for (const stroke of glyph) {
      for (let i = 0; i < stroke.length; i++) {
        const x = x0 + stroke[i][0] * h
        const y = y0 + stroke[i][1] * h
        this.disc(x, y, t * 0.5, shade)
        if (i > 0) this.line(x0 + stroke[i - 1][0] * h, y0 + stroke[i - 1][1] * h, x, y, t, shade)
      }
    }
  }

  // ---------- the hanging FAIL sign ----------

  private get failH(): number {
    return this.board.height * Math.max(0.05, this.failLetterSize)
  }

  /**
   * Drops F, A, I, L from above the screen, each on its own chain hanging from just above the top edge.
   * They fall one after another, snap taut, swing, knock into each other and settle with a small sway.
   */
  private dropFailSign(): void {
    const h = this.failH
    const top = this.halfH + 3
    const rest = this.halfH * 0.5 // where the letters' tops end up
    const spacing = h * 0.78 // close enough that swinging letters bump
    const word = "FAIL"
    const n = 8
    const lengths = [1.0, 1.08, 0.94, 1.04]
    this.failSign = []
    this.failLifting = false
    for (let i = 0; i < word.length; i++) {
      const ax = (i - (word.length - 1) / 2) * spacing
      const rope = Math.max(4, top - rest) * lengths[i]
      const link = rope / n // n links: between the n chain points, and from the last one to the letter
      const pts: SimPoint[] = []
      // Chain bunched up just above the anchor, the letter above it: all off screen, ready to fall.
      const lift = 4 + i * 2.5
      for (let k = 0; k < n; k++) {
        const x = ax + (Math.random() - 0.5) * 1.5
        const y = top + lift * (k / (n - 1))
        pts.push({x, y, px: x, py: y, w: k === 0 ? 0 : 1})
      }
      const tx = ax + (Math.random() - 0.5) * 3
      const ty = top + lift + 2
      // The letter is heavier than the chain links.
      pts.push({x: tx, y: ty, px: tx, py: ty, w: 0.25})
      pts.push({x: tx, y: ty - h, px: tx, py: ty - h, w: 0.25})
      this.failSign.push({ch: word[i], pts, link, release: this.time + i * 0.18})
    }
  }

  private updateFailSign(dt: number): void {
    if (this.failSign.length === 0) return
    const h = this.failH
    const sub = 6
    const sdt = dt / sub
    const gravity = 700
    for (let step = 0; step < sub; step++) {
      for (let li = 0; li < this.failSign.length; li++) {
        const L = this.failSign[li]
        if (this.time < L.release) continue
        // A light breeze keeps a small sway once they settle.
        const breeze = 18 * Math.sin(this.time * 0.9 + li * 1.3)
        for (const pt of L.pts) {
          if (pt.w === 0) continue
          const damp = 1 - 0.9 * sdt
          const vx = (pt.x - pt.px) * damp
          const vy = (pt.y - pt.py) * damp
          pt.px = pt.x
          pt.py = pt.y
          pt.x += vx + breeze * sdt * sdt
          pt.y += vy - gravity * sdt * sdt
        }
      }
      // Hauling the sign back up: the anchors rise.
      if (this.failLifting) {
        for (const L of this.failSign) {
          L.pts[0].y += 90 * sdt
          L.pts[0].py = L.pts[0].y
        }
      }
      for (let it = 0; it < 4; it++) {
        for (const L of this.failSign) {
          const n = L.pts.length
          // Chain links: a chain can go slack, never stretch.
          for (let k = 0; k < n - 2; k++) this.keepDistance(L.pts[k], L.pts[k + 1], L.link, true)
          // The letter itself is rigid, top to bottom.
          this.keepDistance(L.pts[n - 2], L.pts[n - 1], h, false)
        }
        // Neighbouring letters bump into each other (three circles down each letter).
        for (let li = 0; li + 1 < this.failSign.length; li++) this.bumpLetters(this.failSign[li], this.failSign[li + 1], h)
      }
    }
    if (this.failLifting) {
      let gone = true
      for (const L of this.failSign) if (L.pts[L.pts.length - 1].y < this.halfH + 6) gone = false
      if (gone) {
        this.failSign = []
        this.failLifting = false
      }
    }
  }

  /** Keeps two points `len` apart (or, for a chain, no further than `len`), moving each by its inverse mass. */
  private keepDistance(a: SimPoint, b: SimPoint, len: number, slack: boolean): void {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d < 0.0001 || (slack && d <= len)) return
    const w = a.w + b.w
    if (w <= 0) return
    const k = (d - len) / (d * w)
    a.x += dx * k * a.w
    a.y += dy * k * a.w
    b.x -= dx * k * b.w
    b.y -= dy * k * b.w
  }

  /** Pushes two hanging letters apart where they overlap, treating each as three circles down its length. */
  private bumpLetters(A: HangingLetter, B: HangingLetter, h: number): void {
    const r = h * 0.3
    const at = A.pts[A.pts.length - 2]
    const ab = A.pts[A.pts.length - 1]
    const bt = B.pts[B.pts.length - 2]
    const bb = B.pts[B.pts.length - 1]
    for (const s of [0.3, 0.6, 0.9]) {
      for (const t of [0.3, 0.6, 0.9]) {
        const ax = at.x + (ab.x - at.x) * s
        const ay = at.y + (ab.y - at.y) * s
        const bx = bt.x + (bb.x - bt.x) * t
        const by = bt.y + (bb.y - bt.y) * t
        const dx = bx - ax
        const dy = by - ay
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d >= 2 * r || d < 0.0001) continue
        // Split the push between the two letters, and along each letter by where the circles are.
        const push = (2 * r - d) * 0.5
        const nx = dx / d
        const ny = dy / d
        at.x -= nx * push * (1 - s)
        at.y -= ny * push * (1 - s)
        ab.x -= nx * push * s
        ab.y -= ny * push * s
        bt.x += nx * push * (1 - t)
        bt.y += ny * push * (1 - t)
        bb.x += nx * push * t
        bb.y += ny * push * t
      }
    }
  }

  /** The chains (links alternately face-on rings and edge-on bars) and the letters, as shadow. */
  private drawFailSign(): void {
    if (this.failSign.length === 0) return
    const h = this.failH
    for (const L of this.failSign) {
      const n = L.pts.length
      for (let k = 0; k < n - 2; k++) {
        const a = L.pts[k]
        const b = L.pts[k + 1]
        if (k % 2 === 0) this.ring((a.x + b.x) / 2, (a.y + b.y) / 2, b.x - a.x, b.y - a.y, L.link * 0.62, 0.55, 0.28)
        else this.line(a.x, a.y, b.x, b.y, 0.4, 0)
      }
      // The letter, in its own frame: down from its top point, rotated with the swing.
      const t = L.pts[n - 2]
      const bot = L.pts[n - 1]
      let dx = bot.x - t.x
      let dy = bot.y - t.y
      const dl = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
      dx /= dl
      dy /= dl
      const rx = -dy // right of "down"
      const ry = dx
      const glyph = LETTERS[L.ch]
      const g = h * 0.92 // glyph height: the ring hangs a little above it
      const ox = glyph.hang[0]
      const toWorld = (gx: number, gy: number): number[] => {
        const lx = (gx - 0.3) * g
        const ly = (1 - gy) * g + h * 0.08
        return [t.x + rx * lx + dx * ly, t.y + ry * lx + dy * ly]
      }
      // Wire from the ring to the letter's hang point, then the ring itself.
      const hp = toWorld(ox, 1.0)
      this.line(t.x, t.y, hp[0], hp[1], 0.35, 0)
      this.ring(t.x, t.y, dx, dy, h * 0.05, h * 0.05, 0.3)
      const thick = g * 0.15
      for (const stroke of glyph.strokes) {
        for (let i = 0; i < stroke.length; i++) {
          const q = toWorld(stroke[i][0], stroke[i][1])
          this.disc(q[0], q[1], thick * 0.5, 0)
          if (i > 0) {
            const q0 = toWorld(stroke[i - 1][0], stroke[i - 1][1])
            this.line(q0[0], q0[1], q[0], q[1], thick, 0)
          }
        }
      }
    }
  }

  /** An oval ring outline (a chain link seen face-on) centred at (cx, cy), long axis along (ax, ay). */
  private ring(cx: number, cy: number, ax: number, ay: number, halfLen: number, halfWidth: number, thick: number): void {
    // One closed band (soft outside, solid band, soft inside): 4 loops of 12 points.
    const l = Math.max(0.0001, Math.sqrt(ax * ax + ay * ay))
    const ux = ax / l
    const uy = ay / l
    const steps = 12
    const t = thick * 0.5
    const f = Math.min(this.feather, thick)
    const offsets = [t + f, t, -t, -t - f]
    const shades = [1, 0, 0, 1]
    const v0 = this.verts.length / FLOATS_PER_VERTEX
    for (let k = 0; k < 4; k++) {
      const off = offsets[k]
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const u = Math.cos(a) * Math.max(0.01, halfLen + off)
        const v = Math.sin(a) * Math.max(0.01, halfWidth + off)
        this.vertex(cx + ux * u - uy * v, cy + uy * u + ux * v, shades[k])
      }
    }
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < steps; i++) {
        const j = (i + 1) % steps
        const a0 = v0 + k * steps + i
        const a1 = v0 + k * steps + j
        const b0 = a0 + steps
        const b1 = a1 + steps
        this.tri(a0, a1, b1)
        this.tri(a0, b1, b0)
      }
    }
  }


  /**
   * Very faint clouds drifting across the sky, on the far sheet (the tissue in front makes them pale and
   * soft). They wrap round, so there are always a few in view.
   */
  private drawClouds(): void {
    const shade = Math.max(0, Math.min(1, this.cloudShade))
    if (shade >= 1) return
    const hw = this.halfW + 30
    const span = 2 * hw
    const low = this.cliffTop + 10
    const high = this.halfH - 6
    const clouds = [
      {phase: 0.0, height: 0.75, size: 1.0},
      {phase: 0.31, height: 0.35, size: 0.7},
      {phase: 0.58, height: 0.9, size: 0.85},
      {phase: 0.82, height: 0.55, size: 0.6}
    ]
    for (const c of clouds) {
      const x = ((((this.time * this.cloudSpeed * (0.8 + c.size * 0.4)) + c.phase * span) % span) + span) % span - hw
      const y = low + (high - low) * c.height
      const s = 6 * c.size
      // A soft lumpy cloud: a flat base and a few puffs.
      this.disc(x - s * 1.1, y, s * 0.7, shade)
      this.disc(x, y + s * 0.35, s, shade)
      this.disc(x + s * 1.2, y + s * 0.1, s * 0.75, shade)
      this.disc(x + s * 0.5, y - s * 0.2, s * 0.8, shade)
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
    const q = this.quad
    q[0][0] = x0 + nx
    q[0][1] = y0 + ny
    q[1][0] = x1 + nx
    q[1][1] = y1 + ny
    q[2][0] = x1 - nx
    q[2][1] = y1 - ny
    q[3][0] = x0 - nx
    q[3][1] = y0 - ny
    this.poly(q, shade)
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
    const L = this.cur
    pushVertex(this.verts, L.ox + L.k * x, L.oy + L.k * y, L.z, 0, 0, this.light.x * s, this.light.y * s, this.light.z * s, 1)
    return i
  }

  /**
   * Polygon as a fan from its first point (points in order), with a soft rim: a band `feather` wide
   * around the outside that fades to the plain light. Under Min blending the band never darkens what
   * another shape already covers, so overlapping rims don't show.
   */
  private poly(pts: number[][], shade: number): void {
    const n = pts.length
    const in0 = this.verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i < n; i++) this.vertex(pts[i][0], pts[i][1], shade)
    for (let i = 2; i < n; i++) this.tri(in0, in0 + i - 1, in0 + i)
    const f = this.feather
    if (f <= 0) return
    // Winding, so the rim goes outward.
    let area = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      area += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1]
    }
    const sgn = area >= 0 ? 1 : -1
    const out0 = this.verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i < n; i++) {
      const p = pts[(i + n - 1) % n]
      const c = pts[i]
      const q = pts[(i + 1) % n]
      // Outward normals of the two edges at this corner, averaged (mitred, capped on sharp corners).
      let ax = c[0] - p[0]
      let ay = c[1] - p[1]
      let l = Math.max(0.0001, Math.sqrt(ax * ax + ay * ay))
      const n1x = (ay / l) * sgn
      const n1y = (-ax / l) * sgn
      ax = q[0] - c[0]
      ay = q[1] - c[1]
      l = Math.max(0.0001, Math.sqrt(ax * ax + ay * ay))
      const n2x = (ay / l) * sgn
      const n2y = (-ax / l) * sgn
      let mx = n1x + n2x
      let my = n1y + n2y
      const ml = Math.sqrt(mx * mx + my * my)
      if (ml < 0.0001) {
        mx = n1x
        my = n1y
      } else {
        mx /= ml
        my /= ml
      }
      const cos = Math.max(0.5, mx * n1x + my * n1y)
      this.vertex(c[0] + (mx * f) / cos, c[1] + (my * f) / cos, 1)
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.tri(in0 + i, in0 + j, out0 + j)
      this.tri(in0 + i, out0 + j, out0 + i)
    }
  }


  private rect(x0: number, y0: number, x1: number, y1: number, shade: number): void {
    const q = this.quad
    q[0][0] = x0
    q[0][1] = y0
    q[1][0] = x1
    q[1][1] = y0
    q[2][0] = x1
    q[2][1] = y1
    q[3][0] = x0
    q[3][1] = y1
    this.poly(q, shade)
  }

  /** A round dot: fewer segments when small, and a soft rim no wider than the dot itself (particles). */
  private disc(cx: number, cy: number, r: number, shade: number): void {
    const segs = r < 1 ? 6 : r < 3 ? 10 : 16
    const table = DISC_TABLES[segs]
    const f = Math.min(this.feather, r * 0.6)
    const c0 = this.verts.length / FLOATS_PER_VERTEX
    this.vertex(cx, cy, shade)
    for (let i = 0; i < segs; i++) this.vertex(cx + table[0][i] * r, cy + table[1][i] * r, shade)
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      this.tri(c0, c0 + 1 + i, c0 + 1 + j)
    }
    if (f <= 0) return
    const o0 = this.verts.length / FLOATS_PER_VERTEX
    const R = r + f
    for (let i = 0; i < segs; i++) this.vertex(cx + table[0][i] * R, cy + table[1][i] * R, 1)
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      this.tri(c0 + 1 + i, c0 + 1 + j, o0 + j)
      this.tri(c0 + 1 + i, o0 + j, o0 + i)
    }
  }


  /** Filled area between a curve (left to right) and a flat bottom. */
  /**
   * Water body under a wave crest (xs, ys; n points): one strip of quads sharing their vertices, plus one
   * smooth soft edge along the top (a rim on every slice would spike at each crest).
   */
  private strip(xs: number[], ys: number[], n: number, bottom: number, shade: number): void {
    const top0 = this.verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i < n; i++) {
      this.vertex(xs[i], ys[i], shade)
      this.vertex(xs[i], bottom, shade)
    }
    for (let i = 0; i < n - 1; i++) {
      const t0 = top0 + i * 2
      this.tri(t0, t0 + 1, t0 + 3)
      this.tri(t0, t0 + 3, t0 + 2)
    }
    const f = this.feather
    if (f <= 0) return
    const rim0 = this.verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1)
      const c = Math.min(n - 1, i + 1)
      let nx = -(ys[c] - ys[a])
      let ny = xs[c] - xs[a]
      const l = Math.max(0.0001, Math.sqrt(nx * nx + ny * ny))
      nx /= l
      ny /= l
      if (ny < 0) {
        nx = -nx
        ny = -ny
      }
      this.vertex(xs[i] + nx * f, ys[i] + ny * f, 1)
    }
    for (let i = 0; i < n - 1; i++) {
      const t0 = top0 + i * 2
      const t1 = t0 + 2
      this.tri(t0, t1, rim0 + i + 1)
      this.tri(t0, rim0 + i + 1, rim0 + i)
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
