/**
 * BalloonLevel: three parcels drift across the Shadow Play screen, each on one balloon (book page 4, after the Cat).
 *
 * The screen is built from the Balloon Scene art (Assets/Puzzles/Balloon Scene, a 1400 x 1000 frame, see
 * LayerArtGuidelines.md), baked into shadow silhouettes (Shadows/*.png: white = no shadow, grey = ink), on the
 * same tissue-paper sheets as the Truck and Cat levels:
 *  - far sheet (30 cm back): clouds; back sheet (20 cm back): the tree's back leaves; near sheet (12 cm back):
 *    the tree (each lighter the further back, with head parallax); leaves drift down on the back sheet;
 *  - the play paper: the meadow, the cat sitting on it watching the parcels, the parcels and their balloons.
 * Everything is drawn with Min blending in the lamp's light.
 *
 * After the countdown the parcels float in one after another, from the left, the right, then the left again.
 * Each comes in at a steady speed (no gust) and drifts on across; when it reaches the far edge of the art a
 * gust picks up and carries it off, faster and faster.
 *
 * Each parcel is a small 2D rigid body (position, velocity, angle, spin), simulated here so it stays exactly
 * on the screen plane. Its one balloon is tied to the middle of its top edge and pulls straight up, just
 * holding it, and drags it along with the breeze. A finger-tip shadow touching a balloon pops it, and the
 * parcel falls and lands on the meadow (corner contacts with friction and a little bounce). As it hits the meadow
 * it opens: its lid flies off, confetti bursts out, and its sides fold down flat on the meadow and are gone.
 *
 * Win: all three parcels resting on the meadow (the cat smiles). Fail: a parcel leaves the screen (the cat sulks).
 * Either way it counts down and starts again (after a win, the success page comes up instead).
 */
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {isLevelOn} from "./LevelGate"
import {drawCountdown} from "./Countdown"
import {addPlayTime, pageSolved, showSuccess, startPage} from "./LevelProgress"
import {RETRY_DELAY, RetrySign} from "./RetrySign"

type State = "hidden" | "countdown" | "flying" | "won" | "lost" | "done"

/** Width / height of the art frame (ground_front_1400x1000.png). */
const FRAME_ASPECT = 1.4
/** The near and back sheets' art is this much bigger than the frame (1540 x 1100), the far sheet's (840 x 600 at half res) this. */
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
/** The lid: how much of the box's height it is, how high it flies (of the frame's height), and how fast it spins (rad/s). */
const LID = 0.3
const LID_FLIGHT = 0.2
const LID_SPIN = 5
/** Seconds an opened box's sides take to fold down to the floor, and how thick they lie there (of the box's height). */
const FOLD_TIME = 0.5
const FOLD_THICK = 0.04
/** Confetti bits from each parcel. */
const CONFETTI = 45
/**
 * The falling leaves (all one mesh): how many, their half length (board cm), how fast they fall (cm/s), how far and
 * fast they swing from side to side (cm, rad/s), and their shade (1 = no shadow). The same few are used over and over.
 */
const LEAF_COUNT = 26
const LEAF_SIZE = [0.8, 1.4]
const LEAF_FALL = [4, 8]
const LEAF_SWING = 2.5
const LEAF_RATE = 1.4
const LEAF_SHADE = 0.75
/** A leaf's outline, pointed at both ends: along and across, in half lengths. */
const LEAF_SHAPE = [[-1, 0], [-0.35, -0.42], [0.35, -0.36], [1, 0], [0.35, 0.36], [-0.35, 0.42]]
/** balloon.png and its pop frames (607 x 1157): the balloon's body (ellipse) and where its string ends, px. */
const BALLOON_PX = {w: 607, h: 1157}
const BALLOON_BODY = {cx: 308, cy: 308, rx: 200, ry: 236, w: 400}
const BALLOON_TIE = {x: 294, y: 1088}
/** Shrink the balloons and parcels from the Inspector's Balloon Size and Parcel Size. */
const BALLOON_SCALE = 0.88
const PARCEL_SCALE = 0.8
/** cat.png, cat_happy.png and cat_sad.png (525 x 486): where its paws meet the ground, px. The art faces right. */
const CAT_PX = {w: 525, h: 486}
const CAT_FEET = {x: 250, y: 474}
/** How far the cat is sunk into the grass, as a fraction of the art frame's height. */
const CAT_SINK = 0.015
/** How far across the screen's half width the RETRY sign may reach, 0..1 (the light fades at the edge). */
const RETRY_LIT_W = 0.88

/**
 * The three parcels, in the order they float in: the side they come from (1 = from the left, drifting right;
 * -1 = from the right, drifting left) and how far down the frame they fly (0 = top, 1 = bottom), so two
 * parcels on the screen at once don't sit on top of each other.
 */
const FLIGHTS = [
  {dir: 1, v: 0.6},
  {dir: -1, v: 0.52},
  {dir: 1, v: 0.64}
]

/** Which pitch each parcel's balloon pops at (ShadowPlaySfxBank.playBalloonPop: 0 low, 1 normal, 2 high). */
const POP_PITCH = [2, 0, 1]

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

/** A parcel's lid, flying off: its middle (board cm), velocity, angle (rad) and spin. */
interface Lid {
  x: number
  y: number
  vx: number
  vy: number
  a: number
  spin: number
  /** How far the box's sides have folded down (0 = standing, 1 = flat). */
  fold: number
}

/** A falling leaf (board cm): the middle of its swing, its height, and how it turns. */
interface Leaf {
  x: number
  y: number
  size: number
  fall: number
  a: number
  spin: number
  ph: number
}

/** A bit of confetti (board cm). */
interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  shade: number
  a: number
  spin: number
  ph: number
}

interface Parcel {
  gift: ArtLayer
  balloon: Balloon
  /** 1 = floats in from the left, drifting right; -1 = from the right, drifting left. */
  dir: number
  /** How far down the frame it flies (0 = top, 1 = bottom). */
  v: number
  /** Seconds after Go that it sets off. */
  launchAt: number
  /** Not launched yet (waiting off-screen, hidden). */
  waiting: boolean
  /** Centre (board cm), velocity, angle (rad, CCW) and spin. */
  px: number
  py: number
  vx: number
  vy: number
  pa: number
  pw: number
  /** Last time a corner touched the meadow, and how long it has lain still. */
  touchedAt: number
  stillFor: number
  /** Resting on the meadow (counts toward the win). */
  landed: boolean
  /** Its lid, once it has hit the meadow and opened (null = still shut). */
  lid: Lid | null
  /** A gust is carrying it off past the far edge, and for how long (s). */
  exiting: boolean
  exitT: number
}

/** Floating along, a parcel and its balloon rise and fall: how far either way (of the art's height), how fast (radians/s), and how firmly. */
const BOB_HEIGHT = 0.025
const BOB_RATE = 2.2
const BOB_SPRING = 30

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
  @allowUndefined
  @hint("Balloon Scene/Shadows/tree-back-shadow.png (the tree's back leaves, between the clouds and the tree).")
  backTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/tree-near-shadow.png (near sheet).")
  nearTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/ground-front-shadow.png (the meadow, on the play paper).")
  groundTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/gift-shadow.png (the parcels).")
  giftTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/cat-shadow.png (the cat watching from the meadow).")
  catTexture: Texture

  @input
  @allowUndefined
  @hint("Balloon Scene/Shadows/cat-happy-shadow.png: the cat once every parcel has landed.")
  catHappyTexture: Texture

  @input
  @allowUndefined
  @hint("Balloon Scene/Shadows/cat-sad-shadow.png: the cat when a parcel blows away.")
  catSadTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/balloon-shadow.png.")
  balloonTexture: Texture

  @input
  @hint("Balloon Scene/Shadows/balloon-pop-1..5-shadow.png, in order (1-4 = the burst, 5 = the limp string).")
  popTextures: Texture[]

  @input
  @hint("Book spread the level lives on (4 = Balloon, after the Cat).")
  page: number = 4

  @input
  @hint("Parcel width, as a fraction of the art frame's width.")
  parcelSize: number = 0.15

  @input
  @hint("Balloon width, as a fraction of the art frame's width.")
  balloonSize: number = 0.08

  @input
  @hint("Cat height, as a fraction of the art frame's height.")
  catSize: number = 0.2

  @input
  @hint("Where the cat sits on the meadow: 0 = left edge of the frame, 1 = right edge.")
  catPosition: number = 0.66

  @input
  @hint("Speed the parcels float in and drift across at, frame widths per second (steady: no speeding up or slowing down).")
  driftSpeed: number = 0.18

  @input
  @hint("Seconds between one parcel setting off and the next.")
  launchInterval: number = 3

  @input
  @hint("Once a parcel reaches the far edge of the art, the gust that takes it away speeds it up by this much, frame widths per second, every second.")
  exitAcceleration: number = 0.9

  @input
  @hint("Gravity, frame heights per second squared (a storybook world: softer than real).")
  gravity: number = 4.5

  @input
  @hint("Air drag from a balloon, 1/s (higher = the parcel follows the breeze more closely and swings less).")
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
  @hint("Back sheet (the tree's back leaves): distance behind the play paper, cm.")
  backDepth: number = 20

  @input
  @hint("Far sheet (clouds): distance behind the play paper, cm.")
  farDepth: number = 30

  @input
  @hint("Countdown digit height, cm on the screen.")
  digitHeight: number = 8

  private far: ArtLayer
  private back: ArtLayer
  private near: ArtLayer
  private ground: ArtLayer
  private cat: ArtLayer
  private parcels: Parcel[] = []
  private bits: Bit[] = []
  private leaves: Leaf[] = []
  private leafBuilder: MeshBuilder
  private leafVisual: RenderMeshVisual
  private leafVerts: number[] = []
  private leafIdx: number[] = []
  /** Where the leaves' sheet is, for the viewer's head: scale, offset (board cm) and z. */
  private leafK = 1
  private leafX = 0
  private leafY = 0
  private leafZ = 0
  private layers: ArtLayer[] = []
  private fxBuilder: MeshBuilder
  private fxVisual: RenderMeshVisual
  private verts: number[] = []
  private idx: number[] = []

  private state: State = "hidden"
  private timer = 0
  private time = 0
  /** Seconds since Go. */
  private playT = 0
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

  /** The cat faces right (as drawn) or left (mirrored), toward the parcel it is watching. */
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
    if (this.backTexture) this.back = this.makeArtLayer("BalloonBack", this.backTexture, this.backDepth)
    this.near = this.makeArtLayer("BalloonNear", this.nearTexture, this.nearDepth)
    this.ground = this.makeArtLayer("BalloonMeadow", this.groundTexture, 0)
    this.cat = this.makeArtLayer("BalloonCat", this.catTexture, 0)
    for (let i = 0; i < FLIGHTS.length; i++) {
      const gift = this.makeArtLayer("BalloonParcel" + i, this.giftTexture, 0)
      const art = this.makeArtLayer("Balloon" + i, this.balloonTexture, 0)
      this.parcels.push({
        gift,
        balloon: {art, phase: "up", t: 0, ang: 0, spin: 0, x: 0, y: 0, vx: 0, vy: 0, fa: 0, fs: 0},
        dir: FLIGHTS[i].dir,
        v: FLIGHTS[i].v,
        launchAt: 0,
        waiting: true,
        px: 0,
        py: 0,
        vx: 0,
        vy: 0,
        pa: 0,
        pw: 0,
        touchedAt: -100,
        stillFor: 0,
        landed: false,
        lid: null,
        exiting: false,
        exitT: 0
      })
    }

    const leafObj = global.scene.createSceneObject("BalloonLeaves")
    leafObj.setParent(this.board.getSceneObject())
    this.leafBuilder = createFlatBuilder()
    this.leafVisual = leafObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.leafVisual.mesh = this.leafBuilder.getMesh()
    this.leafVisual.mainMaterial = this.shadowMaterial
    this.leafVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.leafVisual.enabled = false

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
      // Editor shortcut for testing in the Preview: keys 1-3 pop the balloons of parcels 1-3 (in launch order).
      this.createEvent("KeyPressEvent").bind((e: KeyPressEvent) => {
        const keys = [Keys.One, Keys.Two, Keys.Three]
        const i = keys.indexOf(e.key)
        if (i >= 0 && i < this.parcels.length && this.state === "flying" && !this.parcels[i].waiting) this.pop(this.parcels[i])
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
    return (this.parcelSize * PARCEL_SCALE * this.fw) / GIFT_BOX.w
  }
  private get boxW(): number {
    return GIFT_BOX.w * this.giftK
  }
  private get boxH(): number {
    return GIFT_BOX.h * this.giftK
  }
  /** Board cm per balloon-art pixel. */
  private get balloonK(): number {
    return (this.balloonSize * BALLOON_SCALE * this.fw) / BALLOON_BODY.w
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

    // The RETRY sign comes up between the left of the screen (where the light starts to fade) and the cat.
    const catLeft = this.fx(this.catPosition) - (this.catSize * this.fh * CAT_FEET.x) / CAT_PX.h
    this.retry.x = (catLeft - this.halfW * RETRY_LIT_W) / 2

    let eye = new vec3(0, 0, 60)
    const cam = WorldCameraFinderProvider.getInstance()
    if (cam) eye = this.board.getTransform().getInvertedWorldTransform().multiplyPoint(cam.getWorldPosition())
    const toward = eye.z >= 0 ? 1 : -1
    const dist = Math.max(20, Math.abs(eye.z))

    this.leafK = (dist + this.backDepth) / dist
    this.leafX = eye.x * (1 - this.leafK)
    this.leafY = eye.y * (1 - this.leafK)
    this.leafZ = 0.06 - this.backDepth * toward

    const sheets: [ArtLayer, number][] = [
      [this.far, FAR_ART_SCALE],
      [this.near, NEAR_ART_SCALE],
      [this.ground, 1]
    ]
    if (this.back) sheets.push([this.back, NEAR_ART_SCALE])
    for (const [layer, artScale] of sheets) {
      const k = layer.depth > 0 ? (dist + layer.depth) / dist : 1
      const ox = layer.depth > 0 ? eye.x * (1 - k) : 0
      const oy = layer.depth > 0 ? eye.y * (1 - k) : 0
      const z = 0.06 - layer.depth * toward
      // The tree grows in from off screen: its sheets slide left until the art's cut left edge is at the screen's.
      const isTree = layer === this.near || layer === this.back
      const slide = isTree ? Math.min(0, this.fw * artScale * 0.5 - this.halfW) : 0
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

  /** An opened parcel: its picture cut in two, the box where it lies and the lid (with the bow) flying. */
  private openGift(p: Parcel, lid: Lid, tilt: number, z: number): void {
    const k = this.giftK
    const ct = Math.cos(tilt)
    const st = Math.sin(tilt)
    // The whole picture in the box's own (level) frame.
    const whole = [[0, GIFT_PX.h], [GIFT_PX.w, GIFT_PX.h], [GIFT_PX.w, 0], [0, 0]].map(([px, py]) => {
      const x = (px - GIFT_BOX.cx) * k
      const y = (GIFT_BOX.cy - py) * k
      return [x * ct - y * st, x * st + y * ct, px / GIFT_PX.w, 1 - py / GIFT_PX.h]
    })
    const cut = this.boxH * (0.5 - LID)
    const v: number[] = []
    const idx: number[] = []
    // Draws a polygon of the box's frame at (x, y), turned by ang, cut to the screen.
    const part = (shape: number[][], x: number, y: number, ang: number): void => {
      const c = Math.cos(ang)
      const s = Math.sin(ang)
      let poly = shape.map(([lx, ly, pu, pv]) => [x + lx * c - ly * s, y + lx * s + ly * c, pu, pv])
      poly = clipPoly(poly, 0, -this.halfW, 1)
      poly = clipPoly(poly, 0, this.halfW, -1)
      poly = clipPoly(poly, 1, -this.halfH, 1)
      poly = clipPoly(poly, 1, this.halfH, -1)
      const first = v.length / FLOATS_PER_VERTEX
      for (const q of poly) pushVertex(v, q[0], q[1], z, q[2], q[3], 1, 1, 1, 1)
      for (let i = 1; i + 1 < poly.length; i++) idx.push(first, first + i, first + i + 1)
    }
    // The lid, about its own middle.
    part(clipPoly(whole, 1, cut, 1).map(([x, y, pu, pv]) => [x, y - this.lidY, pu, pv]), lid.x, lid.y, lid.a)

    const box = clipPoly(whole, 1, cut, -1)
    if (lid.fold <= 0) {
      part(box, p.px, p.py, p.pa)
    } else if (lid.fold < 1) {
      // (Once it is flat it is gone.)
      // Folding down onto whichever side it landed on: in a frame with that side at the bottom, the front drops
      // flat toward us (it just gets shorter) and the two side walls swing out about their bottom edges.
      const turns = Math.round(p.pa / (Math.PI / 2))
      const ang = p.pa - (turns * Math.PI) / 2
      const ca = Math.round(Math.cos((turns * Math.PI) / 2))
      const sa = Math.round(Math.sin((turns * Math.PI) / 2))
      const onEnd = turns % 2 !== 0
      const hw = (onEnd ? this.boxH : this.boxW) * 0.5
      const hh = (onEnd ? this.boxW : this.boxH) * 0.5
      const open = lid.fold * lid.fold * Math.PI * 0.5
      const thick = this.boxH * FOLD_THICK
      const tall = Math.max(thick / (2 * hh), Math.cos(open))
      part(box.map(([x, y, pu, pv]) => [x * ca - y * sa, (x * sa + y * ca + hh) * tall - hh, pu, pv]), p.px, p.py, ang)
      const len = this.boxH * (1 - LID)
      const su = GIFT_BOX.cx / GIFT_PX.w
      const sv = 1 - GIFT_BOX.cy / GIFT_PX.h
      for (const d of [-1, 1]) {
        const ux = d * Math.sin(open) * len
        const uy = Math.cos(open) * len
        const nx = -d * Math.cos(open) * thick
        const ny = Math.sin(open) * thick
        const wall = [
          [d * hw, -hh, su, sv],
          [d * hw + ux, -hh + uy, su, sv],
          [d * hw + ux + nx, -hh + uy + ny, su, sv],
          [d * hw + nx, -hh + ny, su, sv]
        ]
        if (d < 0) wall.reverse()
        part(wall, p.px, p.py, ang)
      }
    }
    replaceMesh(p.gift.builder, v, idx)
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
    this.leafVisual.enabled = on
  }

  /** About half the width of a parcel with its balloon (board cm): enough to hide it all past an edge. */
  private get rigHalfW(): number {
    return Math.max(this.boxW * 0.5, BALLOON_PX.w * 0.5 * this.balloonK) * 1.15
  }

  /** Where a parcel waits before it sets off: just past the screen's edge on its side, out of sight. */
  private entryX(p: Parcel): number {
    return -p.dir * (this.halfW + this.rigHalfW)
  }

  private startCountdown(): void {
    for (let i = 0; i < this.parcels.length; i++) {
      const p = this.parcels[i]
      p.launchAt = i * Math.max(0, this.launchInterval)
      p.waiting = true
      p.px = this.entryX(p)
      p.py = this.fy(p.v)
      p.vx = 0
      p.vy = 0
      p.pa = 0
      p.pw = 0
      p.touchedAt = -100
      p.stillFor = 0
      p.landed = false
      p.lid = null
      p.exiting = false
      p.exitT = 0
      const b = p.balloon
      b.phase = "up"
      b.t = 0
      b.ang = 0
      b.spin = 0
      this.setTexture(b.art, this.balloonTexture)
    }
    this.bits.length = 0
    this.setTexture(this.cat, this.catTexture)
    if (this.sfx) this.sfx.resetCountdownTicks()
    this.retry.lower()
    this.state = "countdown"
    this.timer = 3
    this.playT = 0
  }

  private tick(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.time += dt
    if (!this.isActive()) {
      if (this.state !== "hidden") {
        this.state = "hidden"
        this.setShown(false)
        this.retry.hide()
      }
      return
    }
    if (this.state === "hidden") {
      startPage()
      this.layout(true)
      this.setShown(true)
      this.makeLeaves()
      print("[BalloonLevel] Balloon: pop each parcel's balloon before it blows away. 3, 2, 1...")
      this.startCountdown()
    }
    if (this.state === "done") return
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
        if (this.timer <= 0) {
          this.state = "flying"
          this.playT = 0
          print("[BalloonLevel] Go! Pop the balloons.")
        }
        break
      case "flying":
        addPlayTime(dt)
        this.playT += dt
        this.launchDue()
        this.checkPops()
        this.simulateAll(dt)
        this.checkEnd(dt)
        break
      case "won":
        this.simulateAll(dt)
        this.timer -= dt
        if (this.timer <= 0) this.finish()
        break
      case "lost":
        this.simulateAll(dt)
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
    }
    this.updateBalloons(dt)
    this.updateOpened(dt)
    this.updateLeaves(dt)
    this.draw()
    this.retry.update(this.state === "lost" ? this.timer : 0)
  }

  /** After a win: the success page has the screen until the page is turned. */
  private finish(): void {
    this.state = "done"
    this.setShown(false)
    showSuccess()
  }

  /** Sets off the parcels whose turn has come: already at full drift speed, so they float in steadily. */
  private launchDue(): void {
    for (let i = 0; i < this.parcels.length; i++) {
      const p = this.parcels[i]
      if (!p.waiting || this.playT < p.launchAt) continue
      p.waiting = false
      p.px = this.entryX(p)
      p.py = this.fy(p.v)
      p.vx = p.dir * this.driftSpeed * this.fw
      print("[BalloonLevel] Parcel " + (i + 1) + " floats in from the " + (p.dir > 0 ? "left." : "right."))
    }
  }

  // ---------- the parcels (2D rigid bodies) ----------

  /** Where the balloon's string is tied: the middle of the parcel's top edge, board cm. */
  private tiePoint(p: Parcel): number[] {
    const ly = this.boxH * 0.5
    return [p.px - ly * Math.sin(p.pa), p.py + ly * Math.cos(p.pa)]
  }

  private simulateAll(dt: number): void {
    for (const p of this.parcels) {
      if (p.waiting) {
        // Bobbing gently out of sight until its turn.
        p.px = this.entryX(p)
        p.py = this.fy(p.v) + Math.sin(this.time * 1.6) * this.fh * 0.006
        continue
      }
      this.simulate(p, dt)
      if (!p.lid && p.balloon.phase !== "up" && p.touchedAt === this.time) this.openParcel(p)
    }
  }

  private simulate(p: Parcel, dt: number): void {
    const steps = 4
    const h = dt / steps
    const g = this.gravity * this.fh
    const w = this.boxW
    const bh = this.boxH
    // Mass 1; moment of inertia of a solid box.
    const inertia = (w * w + bh * bh) / 12
    const holding = p.balloon.phase === "up"
    for (let step = 0; step < steps; step++) {
      // Reaching the far edge of the art on its balloon: a gust takes it away for good, faster and faster.
      if (!p.exiting && holding && p.dir * p.px + this.rigHalfW * 0.8 >= this.fw * 0.5) {
        p.exiting = true
        p.exitT = 0
        print("[BalloonLevel] A parcel reached the edge: a gust takes it away.")
      }
      if (p.exiting) p.exitT += h
      // A steady breeze while it drifts across; a building gust once it is leaving.
      const speed = this.driftSpeed + (p.exiting ? this.exitAcceleration * p.exitT : 0)
      const wind = p.dir * speed * this.fw
      const drag = holding ? this.balloonDrag : 0
      const air = 0.3
      // The balloon pulls straight up at the tie point with the parcel's weight (it just holds it, rising and
      // falling along its wave), and the breeze drags it along; the parcel's own air drag is made up by the breeze while it floats.
      const ax = drag * (wind - p.vx) + (holding ? air * wind : 0) - air * p.vx
      let ay = -g - air * p.vy
      if (holding) {
        // A soft spring onto the wave, so it eases up and down as it goes along.
        const t = BOB_RATE * (this.playT - p.launchAt)
        const y = this.fy(p.v) + BOB_HEIGHT * this.fh * Math.sin(t)
        const vy = BOB_HEIGHT * this.fh * BOB_RATE * Math.cos(t)
        ay = BOB_SPRING * (y - p.py) + 2 * Math.sqrt(BOB_SPRING) * (vy - p.vy)
      }
      // Lever arm of the upward pull at the top-centre tie point: rights the parcel like a pendulum.
      const torque = holding ? -bh * 0.5 * Math.sin(p.pa) * g : 0
      const alpha = torque / inertia - (this.spinDamping + drag * 0.2) * p.pw
      p.vx += ax * h
      p.vy += ay * h
      p.pw += alpha * h
      p.px += p.vx * h
      p.py += p.vy * h
      p.pa += p.pw * h
      this.collideGround(p, inertia, h)
    }
  }

  /**
   * A parcel's four corners against the meadow: push out, bounce a little, rub with friction. Every touching
   * corner gets its impulse each pass (so a box lying flat on two corners settles instead of rocking), and a
   * parcel lying on the meadow loses its leftover jiggle (rolling resistance).
   */
  private collideGround(p: Parcel, inertia: number, h: number): void {
    const hw = this.boxW * 0.5
    const hh = this.boxH * 0.5
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]
    let touching = false
    for (let iter = 0; iter < 3; iter++) {
      const c = Math.cos(p.pa)
      const s = Math.sin(p.pa)
      // Push out by the deepest corner.
      let maxPen = 0
      for (const [cx, cy] of corners) {
        const pen = this.groundY(p.px + cx * c - cy * s) - (p.py + cx * s + cy * c)
        if (pen > maxPen) maxPen = pen
      }
      if (maxPen > 0) p.py += maxPen
      // Impulses at every corner on (or within a hair of) the soil.
      const slop = this.boxH * 0.02
      for (const [cx, cy] of corners) {
        const rx = cx * c - cy * s
        const ry = cx * s + cy * c
        if (this.groundY(p.px + rx) - (p.py + ry) < -slop) continue
        touching = true
        const cvx = p.vx - p.pw * ry
        const cvy = p.vy + p.pw * rx
        if (cvy >= 0) continue
        const e = iter === 0 && !p.lid && cvy < -this.fh * 0.1 ? this.bounce : 0
        const jn = (-(1 + e) * cvy) / (1 + (rx * rx) / inertia)
        p.vy += jn
        p.pw += (rx * jn) / inertia
        const jtMax = this.friction * jn
        let jt = -cvx / (1 + (ry * ry) / inertia)
        jt = Math.max(-jtMax, Math.min(jtMax, jt))
        p.vx += jt
        p.pw += (-ry * jt) / inertia
      }
    }
    if (touching) {
      p.touchedAt = this.time
      const damp = Math.exp(-6 * h)
      p.pw *= damp
      p.vx *= damp
    }
  }

  /** The middle of the lid in the box's own frame (board cm from the box's centre). */
  private get lidY(): number {
    return this.boxH * (0.5 - LID * 0.5)
  }

  /** It has hit the meadow: the lid flies off and confetti bursts out of the top. */
  private openParcel(p: Parcel): void {
    const c = Math.cos(p.pa)
    const s = Math.sin(p.pa)
    const x = p.px - this.lidY * s
    const y = p.py + this.lidY * c
    const side = Math.random() < 0.5 ? -1 : 1
    p.lid = {
      x, y, vx: side * this.fh * 0.14, vy: Math.sqrt(2 * this.gravity * LID_FLIGHT) * this.fh,
      a: p.pa, spin: -side * LID_SPIN, fold: 0
    }
    // No bounce: it stays down, for its sides to fold.
    p.vy = Math.min(0, p.vy)
    p.pw *= 0.3
    for (let i = 0; i < CONFETTI; i++) {
      // Up and out, whichever way up the box came down.
      const a = Math.PI * (0.15 + Math.random() * 0.7)
      const speed = 25 + Math.random() * 45
      const across = (Math.random() - 0.5) * this.boxW * 0.8
      this.bits.push({
        x: x + across * c, y: y + across * s, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        age: 0, life: 1.6 + Math.random(), size: 0.6 + Math.random() * 0.6, shade: 0.15 + Math.random() * 0.45,
        a: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 14, ph: Math.random() * Math.PI * 2
      })
    }
    if (this.sfx) {
      this.sfx.playBoxDrop()
      this.sfx.playPopUp()
    }
    print("[BalloonLevel] Parcel " + (this.parcels.indexOf(p) + 1) + " opens.")
  }

  /** The lids and confetti in flight. */
  private updateOpened(dt: number): void {
    for (const p of this.parcels) {
      const l = p.lid
      if (!l) continue
      l.fold = Math.min(1, l.fold + dt / FOLD_TIME)
      if (l.y < -this.halfH - this.fh) continue
      l.vy -= this.gravity * this.fh * dt
      l.x += l.vx * dt
      l.y += l.vy * dt
      l.a += l.spin * dt
    }
    const drag = Math.exp(-2.2 * dt)
    let n = 0
    for (const b of this.bits) {
      b.age += dt
      if (b.age >= b.life) continue
      b.vx *= drag
      b.vy = b.vy * drag - 30 * dt
      b.x += (b.vx + Math.sin(b.age * 6 + b.ph) * 4) * dt
      b.y += b.vy * dt
      b.a += b.spin * dt
      this.bits[n++] = b
    }
    this.bits.length = n
  }

  private drawConfetti(): void {
    for (const b of this.bits) {
      // Fluttering, and shrinking away at the end.
      const k = Math.min(1, (b.life - b.age) / 0.4)
      const hw = b.size * 0.6 * k
      const hh = b.size * 0.4 * k * Math.abs(Math.cos(b.age * 7 + b.ph))
      const c = Math.cos(b.a)
      const s = Math.sin(b.a)
      const v = this.verts.length / FLOATS_PER_VERTEX
      for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
        pushVertex(this.verts, b.x + x * c - y * s, b.y + x * s + y * c, 0.12, 0, 0,
          this.lr * b.shade, this.lg * b.shade, this.lb * b.shade, 1)
      }
      this.idx.push(v, v + 1, v + 2, v, v + 2, v + 3)
    }
  }

  private checkEnd(dt: number): void {
    let landed = 0
    for (let i = 0; i < this.parcels.length; i++) {
      const p = this.parcels[i]
      if (p.waiting) continue
      if (!p.landed && p.balloon.phase !== "up") {
        const resting =
          this.time - p.touchedAt < 0.1 && Math.abs(p.vx) + Math.abs(p.vy) < this.fh * 0.03 && Math.abs(p.pw) < 0.3
        p.stillFor = resting ? p.stillFor + dt : 0
        if (p.stillFor > 0.4) {
          p.landed = true
          print("[BalloonLevel] Parcel " + (i + 1) + " landed.")
        }
      }
      if (p.landed) landed++
      // Fail: a parcel and its balloon have left the screen (out the far side, back out its own side, or up).
      const r = this.rigHalfW
      if (Math.abs(p.px) - r > this.halfW || p.py - this.boxH > this.halfH) {
        this.state = "lost"
        this.timer = RETRY_DELAY + 3
        this.retry.raise()
        this.setTexture(this.cat, this.catSadTexture)
        print("[BalloonLevel] Parcel " + (i + 1) + " blew away: fail.")
        if (this.sfx) this.sfx.playFail()
        return
      }
    }
    if (landed === this.parcels.length) {
      this.state = "won"
      pageSolved("balloon")
      this.timer = 2.5
      this.setTexture(this.cat, this.catHappyTexture)
      print("[BalloonLevel] Every parcel landed: success!")
      if (this.sfx) this.sfx.playSuccess()
    }
  }

  // ---------- leaves ----------

  /** The leaves, already all the way down the screen. */
  private makeLeaves(): void {
    this.leaves.length = 0
    for (let i = 0; i < LEAF_COUNT; i++) {
      const leaf = {x: 0, y: 0, size: 1, fall: 1, a: 0, spin: 0, ph: 0}
      this.dropLeaf(leaf)
      leaf.y = (Math.random() * 2 - 1) * this.halfH
      this.leaves.push(leaf)
    }
  }

  /** Starts a leaf off just above the screen. */
  private dropLeaf(l: Leaf): void {
    l.size = LEAF_SIZE[0] + Math.random() * (LEAF_SIZE[1] - LEAF_SIZE[0])
    l.fall = LEAF_FALL[0] + Math.random() * (LEAF_FALL[1] - LEAF_FALL[0])
    l.x = (Math.random() * 2 - 1) * (this.halfW - LEAF_SWING - l.size)
    l.y = this.halfH + Math.random() * 6
    l.a = Math.random() * Math.PI * 2
    l.spin = (Math.random() - 0.5) * 2.4
    l.ph = Math.random() * Math.PI * 2
  }

  /** Moves and draws the leaves; one that has gone off the bottom starts again at the top. */
  private updateLeaves(dt: number): void {
    const v = this.leafVerts
    const idx = this.leafIdx
    v.length = 0
    idx.length = 0
    const r = this.lr * LEAF_SHADE
    const g = this.lg * LEAF_SHADE
    const b = this.lb * LEAF_SHADE
    for (const l of this.leaves) {
      l.y -= l.fall * dt
      l.a += l.spin * dt
      if (l.y < -this.halfH + l.size) this.dropLeaf(l)
      if (l.y > this.halfH - l.size) continue
      const swing = this.time * LEAF_RATE + l.ph
      const x = l.x + Math.sin(swing) * LEAF_SWING
      const cos = Math.cos(l.a) * l.size
      const sin = Math.sin(l.a) * l.size
      // Turning over as it falls: it looks thinner, then wider again.
      const turn = 0.25 + 0.75 * Math.abs(Math.cos(swing * 1.3))
      const first = v.length / FLOATS_PER_VERTEX
      for (const p of LEAF_SHAPE) {
        const across = p[1] * turn
        pushVertex(v, this.leafX + this.leafK * (x + p[0] * cos - across * sin),
          this.leafY + this.leafK * (l.y + p[0] * sin + across * cos), this.leafZ, 0, 0, r, g, b, 1)
      }
      for (let i = 1; i + 1 < LEAF_SHAPE.length; i++) idx.push(first, first + i, first + i + 1)
    }
    replaceMesh(this.leafBuilder, v, idx)
  }

  // ---------- balloons ----------

  /** A finger-tip shadow inside a balloon pops it. */
  private checkPops(): void {
    for (const p of this.parcels) {
      const b = p.balloon
      if (p.waiting || b.phase !== "up") continue
      const tie = this.tiePoint(p)
      const s = this.balloonK
      const c = Math.cos(-b.ang)
      const sn = Math.sin(-b.ang)
      let hit = false
      for (let hand = 0; hand < 2 && !hit; hand++) {
        if (!this.shadows.isHandShown(hand)) continue
        for (const f of FINGER_STARTS) {
          for (const j of [f + 3, f + 4]) {
            const pt = this.shadows.getShadowJoint(hand, j)
            // Into the balloon art's pixels.
            const dx = pt[0] - tie[0]
            const dy = pt[1] - tie[1]
            const lx = dx * c - dy * sn
            const ly = dx * sn + dy * c
            const ax = BALLOON_TIE.x + lx / s
            const ay = BALLOON_TIE.y - ly / s
            const m = Math.max(0.5, pt[2]) / s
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
      if (hit) this.pop(p)
    }
  }

  private pop(p: Parcel): void {
    const b = p.balloon
    if (b.phase !== "up") return
    b.phase = "popping"
    b.t = 0
    // Each balloon has its own pitch (high, low, normal) so three pops in a row don't sound the same.
    if (this.sfx) this.sfx.playBalloonPop(POP_PITCH[this.parcels.indexOf(p) % POP_PITCH.length])
    let left = 0
    for (const q of this.parcels) if (!q.waiting && q.balloon.phase === "up") left++
    print("[BalloonLevel] Pop! " + left + " balloon(s) still flying.")
  }

  private updateBalloons(dt: number): void {
    for (let i = 0; i < this.parcels.length; i++) {
      const p = this.parcels[i]
      const b = p.balloon
      b.t += dt
      if (b.phase === "up" || b.phase === "popping") {
        // Buoyant: the balloon stays upright whatever the parcel does, trails the breeze a touch, sways a little,
        // and lags a little when the parcel swings.
        const rest = -p.dir * 0.06 + Math.sin(this.time * 1.3 + i * 1.7) * 0.05
        b.spin += (-(b.ang - rest) * 30 - b.spin * 5 + p.pw * 3) * dt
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
          const tie = this.tiePoint(p)
          b.x = tie[0]
          b.y = tie[1]
          b.vx = p.vx
          b.vy = p.vy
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

  /** The parcel the cat keeps its eyes on: the earliest one still in the air on its balloon. */
  private watched(): Parcel {
    for (const p of this.parcels) if (!p.waiting && p.balloon.phase === "up") return p
    for (const p of this.parcels) if (!p.waiting && !p.landed) return p
    return null
  }

  private draw(): void {
    const z = 0.07
    // The cat watches the parcels: it turns to face one, and tips its head back a little as it climbs.
    // Once it is happy or sad it just sits.
    const catX = this.fx(this.catPosition)
    const catY = this.groundY(catX) - this.fh * CAT_SINK
    const moody = this.cat.showing !== this.catTexture
    const target = moody ? null : this.watched()
    let look = 0
    if (target) {
      if (target.px > catX + 2) this.catRight = true
      else if (target.px < catX - 2) this.catRight = false
      look = Math.max(-0.08, Math.min(0.08, ((target.py - catY) / this.fh - 0.45) * 0.2))
    }
    const catK = (this.catSize * this.fh) / CAT_PX.h
    this.sprite(this.cat, CAT_PX.w, CAT_PX.h, CAT_FEET.x, CAT_FEET.y, catX, catY, catK, this.catRight ? look : -look, !this.catRight, z)

    const tilt = (GIFT_BOX.tiltDeg * Math.PI) / 180
    for (const p of this.parcels) {
      const b = p.balloon
      if (p.waiting) {
        this.clear(p.gift)
        this.clear(b.art)
        continue
      }
      // The parcel (the art's box is drawn tilted: turn it level).
      if (p.lid) this.openGift(p, p.lid, tilt, z)
      else this.sprite(p.gift, GIFT_PX.w, GIFT_PX.h, GIFT_BOX.cx, GIFT_BOX.cy, p.px, p.py, this.giftK, p.pa + tilt, false, z)
      const s = this.balloonK
      if (b.phase === "up" || b.phase === "popping") {
        const tie = this.tiePoint(p)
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
      drawCountdown(this.verts, this.idx, this.board, new vec3(this.lr, this.lg, this.lb), this.timer, this.digitHeight)
    }
    this.drawConfetti()
    replaceMesh(this.fxBuilder, this.verts, this.idx)
  }

}
