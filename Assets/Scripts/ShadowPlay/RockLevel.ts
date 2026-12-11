/**
 * RockLevel: Rock Rescue on the Shadow Play screen (book page 4, after the balloon).
 *
 * The screen is the Rock Scene art (Assets/Puzzles/Rock Scene) in a 1822 x 1080 frame whose bottom edge is the
 * ground, spread out so there is a wide play gap (about a third of the screen, two hand shadows) between the cliff
 * (left 30%) and the near houses (about 60-85%), with the far houses behind them on the right. Sizes started from
 * docs/rock-placement-reference.png. Baked into shadow silhouettes (Shadows/*.png: white = no shadow, grey = ink),
 * drawn with Min blending in the lamp's light like the other levels:
 *  - the play paper: the cliff with its pines (solid dark) and the near row of houses (dark);
 *  - a tissue sheet a little behind it: the far row of houses (lighter, with head parallax);
 *  - the rockfall: many small rocks (04-rock.png, solid black), each its own size and spin.
 *
 * A rockfall: after the countdown, small rocks keep breaking loose at the top of the cliff by the trees. They roll
 * down the slope (the cliff's top edge, traced from 01-cliff.png, trees left out), roll off the lip of the sheer
 * face and tumble down in a falling curve into the side of the near houses (no jump: they leave the lip going
 * the way the slope takes them). A small 2D simulation in board cm: circles against the cliff edge, the ground, the house roofs
 * and the hands; no physics bodies.
 * The hands are a shield: every finger bone and palm edge of each hand shadow is a capsule, swept from last
 * frame's pose to this one (like the Truck level), so rocks bounce off a hand and fall away harmlessly (a rock a
 * hand has touched no longer counts against the village).
 *
 * Win: hold a hand in the rocks' path (over the cliff's lip and the way to the houses, see GUARD) for Hold Time
 * seconds: a ring of ticks over the village fills while you hold. Then the rockfall stops, the last rocks fall
 * away, confetti, and the page turns.
 * Fail: Hits To Fail rocks reach the near houses: they are smashed (02-house-bg-1-destroyed.png), shake, dust at
 * the impact, a thud, then the RETRY sign counts down a new rockfall.
 */
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, PALM_LOOP} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {isLevelOn} from "./LevelGate"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"

type State = "hidden" | "countdown" | "falling" | "won" | "failed"

/** The art frame (the layout's 1822 x 1080, the ground on its bottom edge), px. */
const FRAME_W = 1822
const FRAME_H = 1080
/** The boulder in the reference: radius, frame px (the small rocks are a fraction of it). */
const BOULDER_R = 110
/** rock-shadow.png: the rock's radius as a fraction of the texture's width. */
const ROCK_TEX_R = 0.484
/** Where rocks break loose: on the slope by the trees, frame u range and v (above the slope). */
const SPAWN_U0 = 0.165
const SPAWN_U1 = 0.2
const SPAWN_V = 0.62

/**
 * The cliff's top edge without the pines, left to right then down the sheer face to the ground: [u, v] pairs
 * in the frame (u from the left, v from the top). Traced from 01-cliff.png's alpha.
 */
const CLIFF = [
  0.0005, 0.6083, 0.0071, 0.5961, 0.0137, 0.5718, 0.0203, 0.5596, 0.0269, 0.5598, 0.0335, 0.5599, 0.0401, 0.56,
  0.0467, 0.5601, 0.0532, 0.5602, 0.0598, 0.5603, 0.0664, 0.5604, 0.073, 0.5596, 0.0796, 0.5592, 0.0862, 0.5598,
  0.0928, 0.5603, 0.0993, 0.5609, 0.1059, 0.5614, 0.1125, 0.562, 0.1191, 0.5674, 0.1257, 0.624, 0.1323, 0.6536,
  0.1389, 0.6588, 0.1454, 0.664, 0.152, 0.671, 0.1586, 0.6788, 0.1652, 0.6797, 0.1718, 0.6806, 0.1784, 0.6815,
  0.185, 0.6824, 0.1915, 0.6849, 0.1981, 0.7189, 0.2047, 0.7241, 0.2113, 0.7319, 0.2179, 0.7398, 0.2245, 0.7432,
  0.2311, 0.7438, 0.2377, 0.7445, 0.2442, 0.7452, 0.2508, 0.7459, 0.2574, 0.7624, 0.264, 0.7633, 0.2706, 0.7676,
  0.2772, 0.8451, 0.2838, 0.8747, 0.2903, 0.9034, 0.2969, 0.9426, 0.2997, 0.9817, 0.3008, 1
]

/** Top of the two house rows (roofs, chimneys, the mounds they stand on), [u, v] pairs, left to right. */
const HOUSES = [
  0.5368, 0.9926, 0.5428, 0.9905, 0.5488, 0.9874, 0.5549, 0.9842, 0.5609, 0.981, 0.5669, 0.9779, 0.573, 0.9758,
  0.579, 0.9726, 0.5851, 0.9695, 0.5911, 0.9684, 0.5971, 0.7556, 0.6032, 0.7367, 0.6092, 0.683, 0.6152, 0.6925,
  0.6213, 0.683, 0.6273, 0.6925, 0.6334, 0.7251, 0.6394, 0.7251, 0.6454, 0.7251, 0.6515, 0.7251, 0.6575, 0.7251,
  0.6635, 0.7251, 0.6696, 0.742, 0.6756, 0.7588, 0.6817, 0.7578, 0.6877, 0.7767, 0.6937, 0.7546, 0.6998, 0.7504,
  0.7058, 0.7736, 0.7118, 0.7967, 0.7179, 0.8178, 0.7239, 0.7304, 0.73, 0.7283, 0.736, 0.7293, 0.742, 0.7588,
  0.7481, 0.7462, 0.7541, 0.7483, 0.7601, 0.7599, 0.7662, 0.7725, 0.7722, 0.783, 0.7783, 0.7946, 0.7843, 0.9695,
  0.7903, 0.9705, 0.7964, 0.9716, 0.8024, 0.9706, 0.8084, 0.9671, 0.8145, 0.9645, 0.8205, 0.9619, 0.8266, 0.9593,
  0.8326, 0.8623, 0.8386, 0.8199, 0.8447, 0.8234, 0.8507, 0.8303, 0.8567, 0.8442, 0.8628, 0.8589, 0.8688, 0.852,
  0.8748, 0.852, 0.8809, 0.8381, 0.8869, 0.8381, 0.893, 0.8658, 0.899, 0.8485, 0.905, 0.8234, 0.9111, 0.8433,
  0.9171, 0.8615, 0.9231, 0.9584, 0.9292, 0.9584, 0.9352, 0.9593, 0.9413, 0.9602, 0.9473, 0.9619, 0.9533, 0.9628,
  0.9594, 0.9636, 0.9654, 0.9645, 0.9714, 0.9654, 0.9775, 0.9671, 0.9835, 0.968, 0.9896, 0.9688
]
/** House-profile points above this v are buildings (a hit); below it, the mounds they stand on. */
const BUILDING_V = 0.94
/** The lip of the cliff (frame u, v): an untouched rock rolls off here and falls onto the near houses. */
const LIP_U = 0.262
const LIP_V = 0.775
/**
 * Where untouched rocks come down: the near village's left (tall) house, the side facing the cliff, which is the
 * one that collapses in 02-house-bg-1-destroyed.png, and the big pine shielding it (frame u range, roof line v).
 */
const LAND_U0 = 0.555
const LAND_U1 = 0.635
const LAND_V = 0.7
/**
 * Where a rock rolling off the lip falls to: the left (cliff-side) wall of the near village's tall house, below its
 * roof and above the mound it stands on (frame u range, v range). The roofs are higher than the lip, so a rock that
 * just rolls off comes down into the house's side.
 */
const FALL_U0 = 0.585
const FALL_U1 = 0.615
const FALL_V0 = 0.82
const FALL_V1 = 0.92
/** Downward slope a rock keeps as it rolls off the lip (vy = -LIP_DROP x vx), the slope's own fall there. */
const LIP_DROP = 0.12
/** Where the rocks that smashed the houses come to rest: on the collapsed house's rubble, [u, v] frame spots. */
const RUBBLE = [
  [0.584, 0.955],
  [0.604, 0.95],
  [0.594, 0.905]
]
/** Frame u where the near row of houses (02-house-bg-1) ends and the far row's buildings begin. */
const NEAR_ROW_END_U = 0.805
/** Ground among the near houses, frame u (a rock landing here hits the village). */
const AMONG_U0 = 0.585
const AMONG_U1 = 0.805
/**
 * The guard zone, frame [u0, v0, u1, v1] (v from the top): the rocks' path from the cliff's lip to the near houses.
 * A hand shadow with a joint in here counts as holding the rockfall back.
 */
const GUARD = [0.27, 0.42, 0.52, 1.0]
/** Where the hold ring sits: in the lit sky just above the near houses' roofs (frame u, v). */
const RING_U = 0.68
const RING_V = 0.55

/**
 * The wall's forest: pines drawn one by one (Shadows/rock-trees-shadow.png, an atlas of 05-08) so each can topple
 * when a rock hits it. Cells in the atlas: [u0, v0, u1, v1] (v up) and the piece's size in px.
 */
const TREE_CELLS = [
  [0.0065, 0.0187, 0.252, 0.9673, 150, 203], // 05 large pine
  [0.2586, 0.0187, 0.4157, 0.6215, 96, 129], // 06 small pine
  [0.4223, 0.0187, 0.7103, 0.9813, 176, 206], // 07 pair, big on the left
  [0.7169, 0.0187, 0.9935, 0.8084, 169, 169] // 08 pair, big on the right
]
/**
 * Where the pines stand: [frame u of the base centre, cell, scale (frame px per art px), mirrored].
 * All right of the hand gap: the first one shields the near village's left house, where the rocks come down.
 */
const FOREST: [number, number, number, boolean][] = [
  [0.571, 0, 1.05, false],
  [0.806, 1, 1.0, true],
  [0.878, 2, 0.95, false],
  [0.968, 0, 1.0, true]
]

/** Top of the tallest piece (the cliff's pine tips), frame v: everything from here down must be in the light. */
const CONTENT_TOP_V = 0.41
/** The ground line sits this far up the lamp's bright area (from its bottom edge), so the ground reads in the light. */
const GROUND_IN_POOL = 0.17
/** "Bright": the lamp light at least this share of its brightest, down the middle of the wall. */
const POOL_BRIGHT = 0.55

/** Seconds after a fail before the RETRY sign comes down (its countdown starts then). */
const RETRY_DELAY = 1.0

function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number = 14): number[][] {
  const pts: number[][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

/** Countdown numerals (strokes in digit units, height 1, origin bottom-left), as in the Truck level. */
const GLYPHS: {[d: number]: number[][][]} = {
  1: [[[0.14, 0.8], [0.36, 1.0], [0.36, 0.0]]],
  2: [arc(0.3, 0.73, 0.23, 165, -35).concat([[0.06, 0.0], [0.56, 0.0]])],
  3: [arc(0.29, 0.77, 0.2, 155, -90).concat(arc(0.29, 0.3, 0.27, 90, -155).slice(1))],
  4: [[[0.42, 0.0], [0.42, 1.0], [0.06, 0.3], [0.56, 0.3]]],
  5: [[[0.5, 1.0], [0.13, 1.0], [0.09, 0.56]].concat(arc(0.3, 0.32, 0.29, 136, -150))]
}

/** Letters for the RETRY sign, same style as the Truck level's. */
const LETTERS: {[ch: string]: number[][][]} = {
  R: [[[0.1, 0.0], [0.1, 1.0], [0.36, 1.0], [0.48, 0.92], [0.52, 0.76], [0.48, 0.6], [0.36, 0.52], [0.1, 0.52]], [[0.3, 0.52], [0.54, 0.0]]],
  E: [[[0.5, 1.0], [0.1, 1.0], [0.1, 0.0], [0.5, 0.0]], [[0.1, 0.52], [0.42, 0.52]]],
  T: [[[0.04, 1.0], [0.56, 1.0]], [[0.3, 1.0], [0.3, 0.0]]],
  Y: [[[0.04, 1.0], [0.3, 0.5], [0.56, 1.0]], [[0.3, 0.5], [0.3, 0.0]]]
}

/** A joint-to-joint bone of a hand shadow (a capsule). */
interface Bone {
  hand: number
  a: number
  b: number
}

/** One falling rock. */
interface Rock {
  x: number
  y: number
  vx: number
  vy: number
  ang: number
  spin: number
  r: number
  /** Rolled off the lip already (once). */
  launched: boolean
  /** While falling from the lip untouched: the fall's own gravity (cm/s^2), timed to reach the house; 0 = normal. */
  fallG: number
  /** Seconds since it rolled off the lip (grazing the lip's edge right after doesn't end the fall). */
  fallAge: number
  /** A hand has touched it: harmless from then on. */
  deflected: boolean
  /** It hit the village and stopped there (rubble). */
  stuck: boolean
  /** It has hit the village once: from then on it just bounces and rolls, harmless. */
  spent: boolean
  /** Its hit counted against the village: it stays (no fading) so it can end up in the ruins if the house falls. */
  counted: boolean
  /** Seconds it has been (nearly) still, and since it was stuck. */
  rest: number
  /** Fading out (seconds left, < 0 = not fading). */
  fade: number
}

/** Dust, a piece of confetti: position, velocity, age, life, size, shade, spin, flutter. */
interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  s: number
  shade: number
  a: number
  spin: number
  ph: number
  kind: "dust" | "confetti"
}

/** One pine of the wall's forest. */
interface Tree {
  /** Base centre (board cm), width and height (cm), atlas cell, mirrored. */
  x: number
  y: number
  w: number
  h: number
  cell: number
  mirror: boolean
  /** Lean from upright, radians (0..PI / 2 = lying flat), its rate, and which way it falls (+1 right, -1 left). */
  ang: number
  spin: number
  dir: number
  /** It has been hit this round (falling or fallen). */
  down: boolean
}

interface ArtLayer {
  builder: MeshBuilder
  visual: RenderMeshVisual
  mat: Material
  depth: number
}

@component
export class RockLevel extends BaseScriptComponent {
  @input board: ShadowBoard
  @input shadows: ShadowRenderer

  @input
  @allowUndefined
  @hint("The pop-up book. The level only runs while the book is open on Page (no book = off).")
  popUpBook: PopUpBookMain

  @input
  @hint("Testing only: run this level on every page without the book. Leave off; it logs a warning when on.")
  testWithoutBook: boolean = false

  @input
  @allowUndefined
  @hint("Optional SFX bank (countdown, success, thud).")
  sfx: ShadowPlaySfxBank

  @input
  @hint("Unlit vertex-colour material with Min blending (ShadowCast): dust, confetti, countdown, hold ring, RETRY sign.")
  shadowMaterial: Material

  @input
  @hint("Unlit textured material (PopUpBookBase): cloned per art layer and switched to Min blending.")
  artMaterial: Material

  @input
  @hint("Shadows/rock-scene-shadow.png (the cliff and the near houses, on the play paper).")
  sceneTexture: Texture

  @input
  @allowUndefined
  @hint("Shadows/rock-scene-destroyed-shadow.png (the same, with the near houses smashed): shown after the village is hit.")
  sceneDestroyedTexture: Texture

  @input
  @allowUndefined
  @hint("Shadows/rock-trees-shadow.png (the wall's pines, one cell each: they topple when a rock hits them).")
  treesTexture: Texture

  @input
  @hint("Shadows/rock-far-shadow.png (the far houses, lighter).")
  farTexture: Texture

  @input
  @hint("Shadows/rock-shadow.png (a rock).")
  rockTexture: Texture

  @input
  @hint("Book spread the level lives on (4 = Rock Rescue).")
  page: number = 4

  @input
  @hint("Smallest and largest rock, as a fraction of the reference boulder's size.")
  rockSizeMin: number = 0.25

  @input
  rockSizeMax: number = 0.33

  @input
  @hint("Rocks breaking loose per second.")
  spawnRate: number = 2.5

  @input
  @hint("Most rocks in the air at once.")
  maxRocks: number = 24

  @input
  @hint("Seconds a hand must hold the rockfall back to win.")
  holdTime: number = 3

  @input
  @hint("Seconds the hand may leave the rocks' path before the hold timer resets.")
  holdGrace: number = 0.4

  @input
  @hint("Rocks that may hit the near houses before they are smashed (the round fails).")
  hitsToFail: number = 3

  @input
  @hint("Gravity, in screen heights per second squared (lower = slower rocks).")
  gravity: number = 1.2

  @input
  @hint("How bouncy the rocks are on the cliff and the ground (0 = dead, 1 = rubber ball).")
  bounce: number = 0.25

  @input
  @hint("How bouncy the rocks are on a hand.")
  handBounce: number = 0.35

  @input
  @hint("Seconds an untouched rock takes to fall from the cliff's lip into the near house (the window to block it).")
  flightTime: number = 1.3

  @input
  @hint("Far houses sheet: distance behind the play paper, cm (parallax).")
  farDepth: number = 8

  @input
  @hint("Size of the confetti burst when the village is saved (1 = normal, 0 = none).")
  confettiSize: number = 1

  @input
  @hint("Countdown digit height, cm on the screen.")
  digitHeight: number = 8

  @input
  @hint("The RETRY sign counts down from this (1 to 5); a new rockfall comes when it ends.")
  retryTime: number = 3

  @input
  @hint("After a win, turn to the next page by itself (else the level just starts again).")
  autoTurnOnWin: boolean = true

  @input
  @hint("How long the automatic page turn takes, s (medium = 1.4).")
  autoTurnTime: number = 1.4

  /** The near houses are shown smashed (after the village is hit, until the next rockfall). */
  private smashed = false
  private far: ArtLayer
  private paper: ArtLayer
  private rockLayer: ArtLayer
  private treeLayer: ArtLayer
  private trees: Tree[] = []
  private fxBuilder: MeshBuilder
  private fxVisual: RenderMeshVisual
  private bones: Bone[] = []
  private bits: Bit[] = []
  private rocks: Rock[] = []
  private verts: number[] = []
  private idx: number[] = []
  private rverts: number[] = []
  private tverts: number[] = []
  private tidx: number[] = []
  private ridx: number[] = []

  private state: State = "hidden"
  private pageTurnAsked = false
  private timer = 0
  private time = 0
  private layoutKey = ""
  /** The frame on the board: width, height (board cm). */
  private fw = 1
  private fh = 1
  /** The ground line (the frame's bottom edge), board y: set from the lamp's bright area. */
  private groundY = 0
  /** Collision outlines in board cm, [x, y, x, y, ...]. */
  private cliffPts: number[] = []
  private housePts: number[] = []
  private lr = 1
  private lg = 1
  private lb = 1

  private spawnAcc = 0
  /** Rocks that have hit the near houses this round. */
  private hits = 0
  /** Seconds the rockfall has been held back, and when a hand last counted as holding (s). */
  private held = 0
  private holdingAt = -100
  /** When a hand last blocked a rock (s). */
  private blockedAt = -100
  /** Shake after a hit: when it started (s), and how hard. */
  private shakeAt = -100
  private shakeAmp = 1.2
  /** RETRY sign: when it starts coming down (s, < 0 = none). */
  private signAt = -1

  // Hand sweep: last frame's joints per hand.
  private prevJX: Float32Array[] = [new Float32Array(26), new Float32Array(26)]
  private prevJY: Float32Array[] = [new Float32Array(26), new Float32Array(26)]
  private curJX: Float32Array[] = [new Float32Array(26), new Float32Array(26)]
  private curJY: Float32Array[] = [new Float32Array(26), new Float32Array(26)]
  private curJR: Float32Array[] = [new Float32Array(26), new Float32Array(26)]
  private prevValid = [false, false]
  /** Each hand's shadow bounding box this frame (with last frame's pose), board cm: [x0, y0, x1, y1]. */
  private handBox: number[][] = [[0, 0, 0, 0], [0, 0, 0, 0]]

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    if (!this.board || !this.shadows || !this.artMaterial || !this.shadowMaterial) {
      print("[RockLevel] Missing board, shadows or materials: the level is off.")
      return
    }
    this.far = this.makeArtLayer("RockFar", this.farTexture, this.farDepth)
    this.paper = this.makeArtLayer("RockPaper", this.sceneTexture, 0)
    this.treeLayer = this.makeArtLayer("RockForest", this.treesTexture, 0)
    this.rockLayer = this.makeArtLayer("RockFall", this.rockTexture, 0)

    const fxObj = global.scene.createSceneObject("RockFx")
    fxObj.setParent(this.board.getSceneObject())
    this.fxBuilder = createFlatBuilder()
    this.fxVisual = fxObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.fxVisual.mesh = this.fxBuilder.getMesh()
    this.fxVisual.mainMaterial = this.shadowMaterial
    this.fxVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.fxVisual.enabled = false

    for (const s of FINGER_STARTS) {
      const chain = [0, s, s + 1, s + 2, s + 3, s + 4]
      for (let i = 0; i < chain.length - 1; i++) {
        this.bones.push({hand: 0, a: chain[i], b: chain[i + 1]}, {hand: 1, a: chain[i], b: chain[i + 1]})
      }
    }
    for (let i = 0; i < PALM_LOOP.length; i++) {
      const a = PALM_LOOP[i]
      const b = PALM_LOOP[(i + 1) % PALM_LOOP.length]
      this.bones.push({hand: 0, a, b}, {hand: 1, a, b})
    }
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private makeArtLayer(name: string, tex: Texture, depth: number): ArtLayer {
    const o = global.scene.createSceneObject(name)
    o.setParent(this.board.getSceneObject())
    const builder = createFlatBuilder()
    const visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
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
    visual.mainMaterial = mat
    visual.setRenderOrder(this.board.isPinned ? 7 : 2)
    visual.enabled = false
    return {builder, visual, mat, depth}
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
  /** Board y of a frame v (0..1, top to bottom): the frame's bottom is the ground line. */
  private fy(v: number): number {
    return this.groundY + (1 - v) * this.fh
  }
  /** The reference boulder's radius on the board, cm. */
  private get boulderR(): number {
    return (BOULDER_R / FRAME_W) * this.fw
  }
  private get g(): number {
    return Math.max(0.1, this.gravity) * this.board.height
  }

  /**
   * Fits the frame into the lamp's light: the ground line stands GROUND_IN_POOL up the bright area (found by
   * sampling the actual light down the middle of the wall, so it follows the lamp patch on any device), and the
   * frame spans the screen's width unless the pine tips would then reach above the light, in which case the whole
   * scene is scaled down (centred) rather than letting the ground drop into the dark.
   */
  private layout(force: boolean): void {
    const key = this.board.width.toFixed(1) + "x" + this.board.height.toFixed(1)
    if (!force && key === this.layoutKey) return
    this.layoutKey = key
    const H = this.board.height
    let lo = -this.halfH
    let hi = this.halfH
    const n = 80
    const lum: number[] = []
    let max = 0
    for (let i = 0; i <= n; i++) {
      const l = this.shadows.visibleLightAt(0, -this.halfH + (H * i) / n)
      lum.push(l)
      max = Math.max(max, l)
    }
    if (max > 0.01) {
      let a = -1
      let b = -1
      for (let i = 0; i <= n; i++) {
        if (lum[i] < max * POOL_BRIGHT) continue
        if (a < 0) a = i
        b = i
      }
      lo = -this.halfH + (H * a) / n
      hi = -this.halfH + (H * b) / n
    }
    this.groundY = lo + (hi - lo) * GROUND_IN_POOL
    this.fw = this.board.width
    this.fh = (this.fw * FRAME_H) / FRAME_W
    const room = hi - this.groundY
    const need = (1 - CONTENT_TOP_V) * this.fh
    if (need > room && room > 1) {
      this.fh *= room / need
      this.fw = (this.fh * FRAME_W) / FRAME_H
    }
    print("[RockLevel] Light: bright from y " + lo.toFixed(1) + " to " + hi.toFixed(1) + " cm; ground at " + this.groundY.toFixed(1) + ", scene " + this.fw.toFixed(1) + " cm wide.")
    this.cliffPts = []
    for (let i = 0; i < CLIFF.length; i += 2) this.cliffPts.push(this.fx(CLIFF[i]), this.fy(CLIFF[i + 1]))
    // Run the cliff's last point well below the screen, so nothing slips under the face.
    this.cliffPts.push(this.fx(CLIFF[CLIFF.length - 2]), -this.halfH - 50)
    this.housePts = []
    for (let i = 0; i < HOUSES.length; i += 2) this.housePts.push(this.fx(HOUSES[i]), this.fy(HOUSES[i + 1]))
    const k = this.fw / FRAME_W
    const old = this.trees
    this.trees = FOREST.map(([u, cell, sc, mirror], i) => ({
      x: this.fx(u),
      y: this.groundY,
      w: TREE_CELLS[cell][4] * sc * k,
      h: TREE_CELLS[cell][5] * sc * k,
      cell,
      mirror,
      ang: old[i] ? old[i].ang : 0,
      spin: old[i] ? old[i].spin : 0,
      dir: old[i] ? old[i].dir : 1,
      down: old[i] ? old[i].down : false
    }))
  }

  private drawArt(): void {
    let eye = new vec3(0, 0, 60)
    const cam = WorldCameraFinderProvider.getInstance()
    if (cam) eye = this.board.getTransform().getInvertedWorldTransform().multiplyPoint(cam.getWorldPosition())
    const toward = eye.z >= 0 ? 1 : -1
    const dist = Math.max(20, Math.abs(eye.z))
    const sh = this.shake()
    for (const layer of [this.far, this.paper]) {
      const k = layer.depth > 0 ? (dist + layer.depth) / dist : 1
      const ox = (layer.depth > 0 ? eye.x * (1 - k) : 0) + sh[0]
      const oy = (layer.depth > 0 ? eye.y * (1 - k) : 0) + sh[1]
      this.frameQuad(layer.builder, ox, oy, k, 0.06 - layer.depth * toward)
    }
    // The rocks: one square each around its centre (same width and height: round), turned by its angle.
    this.rverts.length = 0
    this.ridx.length = 0
    for (const r of this.rocks) {
      // Fading rocks shrink away over their last 0.4 s (never grow: a fade can be longer than that).
      const s = r.fade >= 0 ? Math.max(0, Math.min(1, r.fade / 0.4)) : 1
      if (s <= 0) continue
      // Half the quad's width: the rock's radius is ROCK_TEX_R of the texture's full width.
      const h = (r.r * s) / (ROCK_TEX_R * 2)
      const c = Math.cos(r.ang) * h
      const sn = Math.sin(r.ang) * h
      const i = this.rverts.length / FLOATS_PER_VERTEX
      const cx = r.x + sh[0]
      const cy = r.y + sh[1]
      pushVertex(this.rverts, cx - c + sn, cy - sn - c, 0.08, 0, 0, 1, 1, 1, 1)
      pushVertex(this.rverts, cx + c + sn, cy + sn - c, 0.08, 1, 0, 1, 1, 1, 1)
      pushVertex(this.rverts, cx + c - sn, cy + sn + c, 0.08, 1, 1, 1, 1, 1, 1)
      pushVertex(this.rverts, cx - c - sn, cy - sn + c, 0.08, 0, 1, 1, 1, 1, 1)
      this.ridx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    replaceMesh(this.rockLayer.builder, this.rverts, this.ridx)

    // The pines: each a quad standing on its foot, turned about the foot as it topples.
    this.tverts.length = 0
    this.tidx.length = 0
    for (const t of this.trees) {
      const c = TREE_CELLS[t.cell]
      const [u0, u1] = t.mirror ? [c[2], c[0]] : [c[0], c[2]]
      // Lean: falling right is a clockwise turn.
      const a = -t.dir * t.ang
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const bx = t.x + sh[0]
      const by = t.y + sh[1]
      const i = this.tverts.length / FLOATS_PER_VERTEX
      const corner = (lx: number, ly: number, tu: number, tv: number): void => {
        pushVertex(this.tverts, bx + lx * ca - ly * sa, by + lx * sa + ly * ca, 0.07, tu, tv, 1, 1, 1, 1)
      }
      corner(-t.w / 2, 0, u0, c[1])
      corner(t.w / 2, 0, u1, c[1])
      corner(t.w / 2, t.h, u1, c[3])
      corner(-t.w / 2, t.h, u0, c[3])
      this.tidx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    replaceMesh(this.treeLayer.builder, this.tverts, this.tidx)
  }

  /** The whole frame as one textured quad, clipped to the screen. */
  private frameQuad(builder: MeshBuilder, ox: number, oy: number, k: number, z: number): void {
    const fx0 = this.fx(0)
    const fx1 = this.fx(1)
    const fy0 = this.fy(1)
    const fy1 = this.fy(0)
    const x0 = Math.max(fx0, -this.halfW)
    const x1 = Math.min(fx1, this.halfW)
    const y0 = Math.max(fy0, -this.halfH)
    const y1 = Math.min(fy1, this.halfH)
    const tu = (x: number): number => (x - fx0) / Math.max(0.001, fx1 - fx0)
    const tv = (y: number): number => (y - fy0) / Math.max(0.001, fy1 - fy0)
    const v: number[] = []
    if (x1 > x0 && y1 > y0) {
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
        pushVertex(v, ox + k * x, oy + k * y, z, tu(x), tv(y), 1, 1, 1, 1)
      }
    }
    replaceMesh(builder, v, v.length > 0 ? [0, 1, 2, 0, 2, 3] : [])
  }

  // ---------- game loop ----------

  private isActive(): boolean {
    if (!this.board || !this.shadows) return false
    // One rule for every level (LevelGate): on only while the book is open on this level's page.
    return isLevelOn("Rock", this.popUpBook, this.page, this.testWithoutBook)
  }

  private setShown(on: boolean): void {
    for (const l of [this.far, this.paper, this.treeLayer, this.rockLayer]) l.visual.enabled = on
    this.fxVisual.enabled = on
  }

  private startCountdown(): void {
    this.resetRound()
    if (this.sfx) this.sfx.resetCountdownTicks()
    this.state = "countdown"
    this.timer = 3
  }

  private resetRound(): void {
    this.setSmashed(false)
    for (const t of this.trees) {
      t.ang = 0
      t.spin = 0
      t.down = false
    }
    this.rocks.length = 0
    this.hits = 0
    this.held = 0
    this.holdingAt = -100
    this.blockedAt = -100
    this.spawnAcc = 0
    this.signAt = -1
  }

  /** The rockfall starts (after the countdown or the RETRY sign). */
  private startFalling(): void {
    this.resetRound()
    this.state = "falling"
    this.spawnAcc = 1 // the first rock at once
    print("[RockLevel] Rockfall! Hold your hand in the way for " + this.holdTime + " s.")
  }

  private tick(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.time += dt
    if (!this.isActive()) {
      if (this.state !== "hidden") {
        this.state = "hidden"
        this.pageTurnAsked = false
        this.bits.length = 0
        this.resetRound()
        this.prevValid[0] = this.prevValid[1] = false
        this.setShown(false)
        if (this.sfx) this.sfx.stopBridgeAmbient()
      }
      return
    }
    if (this.state === "hidden") {
      this.layout(true)
      this.setShown(true)
      if (this.sfx) this.sfx.startBalloonAmbient()
      print("[RockLevel] Rock Rescue: save the village. 3, 2, 1...")
      this.startCountdown()
    }
    this.layout(false)
    const light = this.shadows.lightAt(0, 0)
    this.lr = light.x
    this.lg = light.y
    this.lb = light.z
    const tint = new vec4(this.lr, this.lg, this.lb, 1)
    for (const l of [this.far, this.paper, this.treeLayer, this.rockLayer]) l.mat.mainPass.baseColor = tint

    this.readHands()
    switch (this.state) {
      case "countdown":
        if (this.sfx) this.sfx.tickCountdown(this.timer)
        this.timer -= dt
        if (this.timer <= 0) this.startFalling()
        break
      case "falling":
        this.spawn(dt)
        this.simulate(dt, true)
        this.updateHold(dt)
        break
      case "won":
        this.simulate(dt, false)
        this.timer -= dt
        if (this.timer <= 0 && !this.turnPageAfterWin()) this.startCountdown()
        break
      case "failed":
        this.simulate(dt, false)
        this.timer -= dt
        if (this.timer <= 0) this.startFalling()
        break
    }
    this.updateTrees(dt)
    this.updateBits(dt)
    this.drawArt()
    this.draw()
  }

  private turnPageAfterWin(): boolean {
    if (this.pageTurnAsked) return true
    if (!this.autoTurnOnWin || !this.popUpBook) return false
    this.pageTurnAsked = this.popUpBook.turnToNextPage(Math.max(0.3, this.autoTurnTime) * 1000)
    if (this.pageTurnAsked) print("[RockLevel] Won: turning to the next page.")
    return this.pageTurnAsked
  }

  // ---------- holding the rockfall back ----------

  /**
   * Holding = a hand shadow with any joint in the rocks' path (GUARD), or a hand (still shown) that blocked a rock in
   * the last half second. The hold time builds while holding; a gap longer than Hold Grace starts it again from zero.
   */
  private updateHold(dt: number): void {
    let inPath = false
    let present = false
    const gx0 = this.fx(GUARD[0])
    const gx1 = this.fx(GUARD[2])
    const gy0 = this.fy(GUARD[3])
    const gy1 = this.fy(GUARD[1])
    for (let h = 0; h < 2 && !inPath; h++) {
      if (!this.prevValid[h]) continue
      present = true
      for (let j = 0; j < 26; j++) {
        const x = this.curJX[h][j]
        const y = this.curJY[h][j]
        if (x > gx0 && x < gx1 && y > gy0 && y < gy1) {
          inPath = true
          break
        }
      }
    }
    // A hand that just blocked a rock still counts for a moment (it may have swung a little out of the path), but
    // only while it is there at all.
    if (inPath || (present && this.time - this.blockedAt < 0.5)) this.holdingAt = this.time
    const holding = this.time - this.holdingAt <= Math.max(0.05, this.holdGrace)
    if (!holding) {
      if (this.held > 0) print("[RockLevel] Hand gone: the hold starts again.")
      this.held = 0
      return
    }
    // Only real holding time counts (not the grace gap).
    if (this.holdingAt === this.time) this.held += dt
    if (this.held >= Math.max(0.5, this.holdTime)) this.win()
  }

  // ---------- the rocks ----------

  private spawn(dt: number): void {
    this.spawnAcc += dt * Math.max(0, this.spawnRate)
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1
      if (this.rocks.length >= Math.max(1, Math.round(this.maxRocks))) break
      const lo = Math.max(0.05, Math.min(this.rockSizeMin, this.rockSizeMax))
      const hi = Math.max(lo, this.rockSizeMax)
      const r = this.boulderR * (lo + Math.random() * (hi - lo))
      // Breaks loose on the slope itself (resting on its surface) and starts rolling down it.
      const x = this.fx(SPAWN_U0 + Math.random() * (SPAWN_U1 - SPAWN_U0))
      const vx = 4 + Math.random() * 10
      this.rocks.push({
        x,
        y: this.cliffTopAt(x) + r + 0.1,
        vx,
        vy: 0,
        ang: Math.random() * Math.PI * 2,
        spin: -vx / Math.max(0.1, r),
        r,
        launched: false,
        fallG: 0,
        fallAge: 0,
        spent: false,
        counted: false,
        deflected: false,
        stuck: false,
        rest: 0,
        fade: -1
      })
    }
  }

  /** Substeps: gravity, the hands (swept), the cliff and the ground, the roofs. `live`: hits count. */
  private simulate(dt: number, live: boolean): void {
    const n = 3
    const h = dt / n
    let w = 0
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i]
      if (r.fade >= 0) {
        r.fade -= dt
        if (r.fade <= 0) continue
      }
      if (!r.stuck) {
        for (let s = 1; s <= n && !r.stuck; s++) this.step(r, s / n, h, live)
        const sp = Math.abs(r.vx) + Math.abs(r.vy)
        r.rest = sp < 3 ? r.rest + dt : 0
        // Rocks at rest outside the village, or gone off the screen, fade away (keeps the count low). Rocks that hit
        // the houses stay while the rockfall is on: if the houses fall, they end up in the ruins.
        const off = r.y < -this.halfH - r.r || Math.abs(r.x) > this.halfW + r.r
        const keep = r.counted && this.state === "falling"
        if (r.fade < 0 && (off || (r.rest > 1 && !keep))) r.fade = 0.4
      }
      this.rocks[w++] = r
    }
    this.rocks.length = w
  }

  private step(r: Rock, t: number, h: number, live: boolean): void {
    r.vy -= (r.fallG > 0 ? r.fallG : this.g) * h
    if (r.fallG > 0) r.fallAge += h
    r.x += r.vx * h
    r.y += r.vy * h
    r.ang += r.spin * h
    this.collideHands(r, t, h)
    // A hand that turns a falling rock away hands it back to normal gravity.
    if (r.deflected) r.fallG = 0
    let touching = false
    // The cliff only reaches x of its last point: skip it for rocks well past it.
    if (r.x - r.r < this.cliffPts[this.cliffPts.length - 2] + 1) touching = this.collidePolyline(r, this.cliffPts)
    const groundY = this.groundAt(r.x)
    if (r.y - r.r < groundY) {
      this.surfaceHit(r, 0, 1, groundY - (r.y - r.r))
      touching = true
      if (!r.spent && r.x > this.fx(AMONG_U0) && r.x < this.fx(AMONG_U1)) this.hitVillage(r, r.x, groundY, live)
    }
    if (this.hitTree(r)) return
    // The houses are solid: a rock hits (counted once), bounces off the walls and rolls down the roofs and mounds.
    const hp = this.housePts
    if (r.x + r.r > hp[0] && r.x - r.r < hp[hp.length - 2]) {
      if (!r.spent) {
        const hit = this.hitsBuilding(r)
        if (hit) this.hitVillage(r, hit[0], hit[1], live)
      }
      if (this.collidePolyline(r, hp)) touching = true
    }
    if (touching) {
      if (r.fallAge > 0.15) r.fallG = 0
      r.spin += (-r.vx / Math.max(0.1, r.r) - r.spin) * Math.min(1, 30 * h)
    }
    this.rollOffLip(r)
  }

  /** Height of the cliff's top surface at board x (the slope the rocks roll down), cm. */
  private cliffTopAt(x: number): number {
    const p = this.cliffPts
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (x >= p[i] && x <= p[i + 2] && p[i + 2] > p[i]) return p[i + 1] + ((x - p[i]) / (p[i + 2] - p[i])) * (p[i + 3] - p[i + 1])
    }
    return p[1]
  }

  /**
   * An untouched rock rolling over the lip at the top of the sheer face rolls off it: it keeps going the way the
   * slope takes it (forward and a little down, never up) and falls in a curve into the near house's cliff-side wall
   * (a random spot on it) in Flight Time seconds. The fall's gravity is timed for that, so the hand gets the same
   * window to block it whatever the screen size.
   */
  private rollOffLip(r: Rock): void {
    if (r.launched || r.x < this.fx(LIP_U)) return
    r.launched = true
    if (r.deflected || r.y < this.fy(LIP_V)) return
    const T = Math.max(0.3, this.flightTime) * (0.9 + Math.random() * 0.2)
    const tx = this.fx(FALL_U0 + Math.random() * (FALL_U1 - FALL_U0))
    const ty = this.fy(FALL_V0 + Math.random() * (FALL_V1 - FALL_V0))
    r.vx = (tx - r.x) / T
    r.vy = -LIP_DROP * r.vx
    // y(T) = y0 + vy T - g T^2 / 2 = ty
    r.fallG = Math.max(1, (2 * (r.y + r.vy * T - ty)) / (T * T))
    r.fallAge = 0
    r.spin = -r.vx / Math.max(0.1, r.r)
  }

  /**
   * A rock reaches the village: it hits (dust), knocks back off the house and falls, rolling to a stop (the house
   * surfaces bounce it). Untouched rocks count while the rockfall is on, once each: a shake each time, and at Hits To
   * Fail the near houses are smashed and the round fails.
   */
  private hitVillage(r: Rock, x: number, y: number, live: boolean): void {
    // Once the houses are smashed, a rock that reaches them stays in the ruins.
    if (this.smashed) {
      r.stuck = true
      r.spent = true
      r.vx = r.vy = r.spin = 0
      r.fade = -1
      this.dustPuff(x, y, r.r, 6)
      return
    }
    r.spent = true
    r.fallG = 0
    // Knocked back the way it came, with a little hop, spinning the other way.
    r.vx = -Math.abs(r.vx) * 0.35
    r.vy = Math.max(r.vy * 0.2, 6)
    r.spin = -r.vx / Math.max(0.1, r.r)
    const counts = live && !r.deflected && this.state === "falling"
    this.dustPuff(x, y, r.r, counts ? 14 : 5)
    if (!counts) return
    if (x >= this.fx(NEAR_ROW_END_U)) return // the far row has no smashed art: just the dust
    r.counted = true
    this.hits++
    this.shakeAt = this.time
    this.shakeAmp = 0.5
    print("[RockLevel] A rock hit the houses (" + this.hits + " of " + Math.round(this.hitsToFail) + ").")
    if (this.hits >= Math.max(1, Math.round(this.hitsToFail))) this.crash(x, y, r.r)
  }

  /** Pushes a rock out of a static surface (normal nx, ny, depth pen) and bounces / rolls it. */
  private surfaceHit(r: Rock, nx: number, ny: number, pen: number): void {
    r.x += nx * pen
    r.y += ny * pen
    const vn = r.vx * nx + r.vy * ny
    if (vn < 0) {
      const e = Math.abs(vn) > 20 ? Math.max(0, this.bounce) : 0
      r.vx -= (1 + e) * vn * nx
      r.vy -= (1 + e) * vn * ny
    }
    // Rolling resistance along the surface.
    const tx = -ny
    const ty = nx
    const vt = r.vx * tx + r.vy * ty
    r.vx -= tx * vt * 0.01
    r.vy -= ty * vt * 0.01
  }

  /** A rock against a polyline (board cm pairs). True when touching. */
  private collidePolyline(r: Rock, pts: number[]): boolean {
    let hit = false
    const R = r.r
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const ax = pts[i]
      const ay = pts[i + 1]
      const bx = pts[i + 2]
      const by = pts[i + 3]
      // Quick reject: the segment's box, grown by the radius.
      if (r.x + R < Math.min(ax, bx) || r.x - R > Math.max(ax, bx) || r.y + R < Math.min(ay, by) || r.y - R > Math.max(ay, by)) continue
      const dx = bx - ax
      const dy = by - ay
      const l2 = dx * dx + dy * dy
      if (l2 < 1e-6) continue
      const t = Math.max(0, Math.min(1, ((r.x - ax) * dx + (r.y - ay) * dy) / l2))
      let nx = r.x - (ax + dx * t)
      let ny = r.y - (ay + dy * t)
      const d = Math.sqrt(nx * nx + ny * ny)
      if (d >= R) continue
      if (d < 1e-4) {
        const len = Math.sqrt(l2)
        nx = -dy / len
        ny = dx / len
        if (ny < 0) {
          nx = -nx
          ny = -ny
        }
      } else {
        nx /= d
        ny /= d
      }
      this.surfaceHit(r, nx, ny, R - d)
      hit = true
    }
    return hit
  }

  /** Ground height at board x: the mound under the houses, else the bottom of the screen. */
  private groundAt(x: number): number {
    const p = this.housePts
    if (x <= p[0] || x >= p[p.length - 2]) return this.groundY
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (x > p[i + 2]) continue
      const t = (x - p[i]) / Math.max(0.001, p[i + 2] - p[i])
      // Buildings are not ground (they are hits): use the mound height under them.
      const vy0 = this.fy(Math.max(HOUSES[i + 1], BUILDING_V + 0.02))
      const vy1 = this.fy(Math.max(HOUSES[i + 3], BUILDING_V + 0.02))
      return Math.max(this.groundY, vy0 + (vy1 - vy0) * t)
    }
    return this.groundY
  }

  /** Where a rock touches a house (a roof column under it), [x, y], or null. */
  private hitsBuilding(r: Rock): number[] | null {
    const R = r.r
    const p = this.housePts
    if (r.x + R < p[0] || r.x - R > p[p.length - 2]) return null
    for (let i = 0; i < p.length; i += 2) {
      if (HOUSES[i + 1] >= BUILDING_V) continue
      const dx = p[i] - r.x
      if (Math.abs(dx) >= R) continue
      if (r.y - Math.sqrt(R * R - dx * dx) < p[i + 1]) return [p[i], p[i + 1]]
    }
    return null
  }

  /**
   * A rock against the standing pines (each a cone: narrow at the top, its full width at the foot). A hit topples
   * the tree away from the impact, puffs a little dust, and uses up the rock: it bounces off, harmless.
   */
  private hitTree(r: Rock): boolean {
    for (const t of this.trees) {
      if (t.down) continue
      const above = r.y - r.r - t.y
      if (above > t.h || r.y + r.r < t.y) continue
      const hgt = Math.max(0, Math.min(t.h, r.y - t.y))
      const half = (t.w * 0.5) * (1 - hgt / t.h) * 0.85
      if (Math.abs(r.x - t.x) > half + r.r * 0.8) continue
      t.down = true
      // Away from the impact: rocks come from the cliff (left), so mostly to the right.
      t.dir = r.x <= t.x + half * 0.3 ? 1 : -1
      t.spin = 0.6 + Math.min(2, Math.abs(r.vx) / 60)
      this.dustPuff(r.x, Math.min(r.y, t.y + t.h * 0.7), r.r, 8)
      // The rock bounces back off the trunk, slowed.
      r.vx = -t.dir * Math.abs(r.vx) * 0.35
      r.vy = Math.max(r.vy, 0) * 0.3
      r.deflected = true
      r.launched = true
      print("[RockLevel] A rock knocked a tree down.")
      return true
    }
    return false
  }

  /** Toppling trees: they fall faster as they lean (like a real tree) and land flat with a small dying bounce. */
  private updateTrees(dt: number): void {
    const flat = Math.PI * 0.5
    for (const t of this.trees) {
      if (!t.down || (t.ang >= flat && t.spin === 0)) continue
      t.spin += (1 + 9 * Math.sin(t.ang)) * dt
      t.ang += t.spin * dt
      if (t.ang >= flat) {
        t.ang = flat
        t.spin = t.spin > 1.5 ? -t.spin * 0.15 : 0
      }
    }
  }

  private win(): void {
    this.state = "won"
    this.timer = 3.5
    print("[RockLevel] The rockfall is held back: the village is saved!")
    if (this.sfx) this.sfx.playSuccess()
    const k = Math.max(0, this.confettiSize)
    // Confetti from the rooftops of both rows: the village cheers.
    this.confettiBurst(this.fx(0.53), this.fy(0.68), Math.round(45 * k))
    this.confettiBurst(this.fx(0.8), this.fy(0.78), Math.round(30 * k))
  }

  /** The village is hit too often: the near houses are smashed, the screen shakes, dust, a thud. */
  private crash(x: number, y: number, size: number): void {
    this.setSmashed(true)
    this.buryInRuins()
    this.shakeAt = this.time
    this.shakeAmp = 1.2
    this.dustPuff(x, y, size * 1.6, 18)
    this.state = "failed"
    this.timer = RETRY_DELAY + Math.max(1, Math.min(5, Math.round(this.retryTime)))
    this.signAt = this.time + RETRY_DELAY
    if (this.sfx) {
      this.sfx.resetCountdownTicks()
      this.sfx.playFail()
    }
    print("[RockLevel] Crash! The rocks smashed the houses. Fail: retry.")
  }

  /**
   * The rocks that smashed the houses come to rest in the ruins of the collapsed (cliff-side) house, piled on its
   * rubble, and stay there until the retry.
   */
  private buryInRuins(): void {
    let i = 0
    for (const r of this.rocks) {
      if (!r.counted) continue
      const spot = RUBBLE[i % RUBBLE.length]
      const lift = Math.floor(i / RUBBLE.length) * 1.4
      r.x = this.fx(spot[0])
      r.y = this.fy(spot[1]) + r.r * (1 + lift)
      r.vx = r.vy = r.spin = 0
      r.stuck = true
      r.fade = -1
      i++
    }
  }

  private setSmashed(on: boolean): void {
    if (on === this.smashed || !this.paper) return
    if (on && !this.sceneDestroyedTexture) return
    this.smashed = on
    this.paper.mat.mainPass.baseTex = on ? this.sceneDestroyedTexture : this.sceneTexture
  }

  private shake(): number[] {
    const t = this.time - this.shakeAt
    if (t < 0 || t > 0.5) return [0, 0]
    const a = this.shakeAmp * (1 - t / 0.5)
    return [Math.sin(t * 90) * a, Math.cos(t * 73) * a * 0.6]
  }

  // ---------- hands ----------

  /** This frame's hand joints (and last frame's, for the sweep), plus each hand's bounding box. */
  private readHands(): void {
    for (let h = 0; h < 2; h++) {
      if (!this.shadows.isHandShown(h)) {
        this.prevValid[h] = false
        continue
      }
      if (this.prevValid[h]) {
        this.prevJX[h].set(this.curJX[h])
        this.prevJY[h].set(this.curJY[h])
      }
      for (let j = 0; j < 26; j++) {
        const q = this.shadows.getShadowJoint(h, j)
        this.curJX[h][j] = q[0]
        this.curJY[h][j] = q[1]
        this.curJR[h][j] = q[2]
      }
      // A tracking jump (a joint moving more than 20 cm in one frame) is a teleport, not a swing: no sweep.
      let jump = 0
      for (let j = 0; j < 26; j++) {
        jump = Math.max(jump, Math.abs(this.curJX[h][j] - this.prevJX[h][j]) + Math.abs(this.curJY[h][j] - this.prevJY[h][j]))
      }
      if (!this.prevValid[h] || jump > 20) {
        this.prevJX[h].set(this.curJX[h])
        this.prevJY[h].set(this.curJY[h])
        this.prevValid[h] = true
      }
      const b = this.handBox[h]
      b[0] = b[1] = 1e9
      b[2] = b[3] = -1e9
      for (let j = 0; j < 26; j++) {
        const m = this.curJR[h][j] + 0.5
        b[0] = Math.min(b[0], this.curJX[h][j] - m, this.prevJX[h][j] - m)
        b[1] = Math.min(b[1], this.curJY[h][j] - m, this.prevJY[h][j] - m)
        b[2] = Math.max(b[2], this.curJX[h][j] + m, this.prevJX[h][j] + m)
        b[3] = Math.max(b[3], this.curJY[h][j] + m, this.prevJY[h][j] + m)
      }
    }
  }

  /**
   * A rock against every bone of both hand shadows, at fraction t of the way from last frame's pose to this one:
   * pushed out on the side the hand came from, bounced off with the hand's speed along the push.
   */
  private collideHands(r: Rock, t: number, h: number): void {
    const R = r.r
    const frameDt = Math.max(0.001, getDeltaTime())
    for (let hd = 0; hd < 2; hd++) {
      if (!this.prevValid[hd]) continue
      const box = this.handBox[hd]
      if (r.x + R < box[0] || r.x - R > box[2] || r.y + R < box[1] || r.y - R > box[3]) continue
      const cx = this.curJX[hd]
      const cy = this.curJY[hd]
      const ox = this.prevJX[hd]
      const oy = this.prevJY[hd]
      for (const bone of this.bones) {
        if (bone.hand !== hd) continue
        const ax = ox[bone.a] + (cx[bone.a] - ox[bone.a]) * t
        const ay = oy[bone.a] + (cy[bone.a] - oy[bone.a]) * t
        const bx = ox[bone.b] + (cx[bone.b] - ox[bone.b]) * t
        const by = oy[bone.b] + (cy[bone.b] - oy[bone.b]) * t
        const rb = Math.max(0.3, Math.min(this.curJR[hd][bone.a], this.curJR[hd][bone.b]))
        const dx = bx - ax
        const dy = by - ay
        const l2 = dx * dx + dy * dy
        const s = l2 > 1e-6 ? Math.max(0, Math.min(1, ((r.x - ax) * dx + (r.y - ay) * dy) / l2)) : 0
        let nx = r.x - (ax + dx * s)
        let ny = r.y - (ay + dy * s)
        const d = Math.sqrt(nx * nx + ny * ny)
        const pen = R + rb - d
        if (pen <= 0) continue
        // The hand's velocity at the contact point (a real flick tops out around 3.5 m/s; faster is noise).
        let hvx = (cx[bone.a] + (cx[bone.b] - cx[bone.a]) * s - (ox[bone.a] + (ox[bone.b] - ox[bone.a]) * s)) / frameDt
        let hvy = (cy[bone.a] + (cy[bone.b] - cy[bone.a]) * s - (oy[bone.a] + (oy[bone.b] - oy[bone.a]) * s)) / frameDt
        const hsp = Math.sqrt(hvx * hvx + hvy * hvy)
        if (hsp > 350) {
          hvx *= 350 / hsp
          hvy *= 350 / hsp
        }
        if (d < 1e-4) {
          nx = 0
          ny = 1
        } else {
          nx /= d
          ny /= d
        }
        r.x += nx * pen
        r.y += ny * pen
        const rel = (hvx - r.vx) * nx + (hvy - r.vy) * ny
        if (rel > 0) {
          const e = rel > 20 ? Math.max(0, this.handBounce) : 0
          r.vx += nx * rel * (1 + e)
          r.vy += ny * rel * (1 + e)
          r.spin += (Math.random() - 0.5) * 8
        }
        if (!r.deflected) {
          r.deflected = true
          r.launched = true
        }
        this.blockedAt = this.time
      }
    }
  }

  // ---------- effects ----------

  private dustPuff(x: number, y: number, size: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.05 + 0.9 * Math.random())
      const sp = 10 + Math.random() * 25
      this.bits.push({
        x: x + (Math.random() - 0.5) * size,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.7,
        age: 0,
        life: 0.7 + Math.random() * 0.6,
        s: size * (0.3 + Math.random() * 0.3),
        shade: 0.6 + Math.random() * 0.2,
        a: 0,
        spin: 0,
        ph: 0,
        kind: "dust"
      })
    }
  }

  private confettiBurst(cx: number, cy: number, n: number): void {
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
        kind: "confetti"
      })
    }
  }

  private updateBits(dt: number): void {
    let w = 0
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i]
      b.age += dt
      if (b.age >= b.life) continue
      if (b.kind === "confetti") {
        b.vx *= Math.exp(-2.2 * dt)
        b.vy = b.vy * Math.exp(-2.2 * dt) - 30 * dt
        b.x += (b.vx + Math.sin(this.time * 6 + b.ph) * 4) * dt
        b.y += b.vy * dt
        b.a += b.spin * dt
        if (b.y < -this.halfH - 2) continue
      } else {
        // Dust: slows down, drifts up a little, grows.
        b.vx *= Math.exp(-3 * dt)
        b.vy = b.vy * Math.exp(-3 * dt) + 4 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
      }
      this.bits[w++] = b
    }
    this.bits.length = w
  }

  // ---------- drawing ----------

  private draw(): void {
    this.verts.length = 0
    this.idx.length = 0
    // The earth under the ground line, down to the bottom of the screen: the scene stands on solid ground.
    if (this.groundY > -this.halfH) {
      const sh = this.shake()
      const g = this.groundY + sh[1] + 0.05
      this.poly([[-this.halfW, -this.halfH], [this.halfW, -this.halfH], [this.halfW, g], [-this.halfW, g]], 0.07)
    }
    for (const b of this.bits) {
      if (b.kind === "confetti") {
        const c = Math.cos(b.a)
        const s = Math.sin(b.a)
        const hw = b.s * 0.6
        const hh = b.s * 0.35 * Math.abs(Math.cos(this.time * 7 + b.ph))
        const q = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [b.x + x * c - y * s, b.y + x * s + y * c])
        this.poly(q, b.shade)
      } else {
        const f = b.age / b.life
        // Fades toward the light (shade -> 1) as it spreads.
        this.disc(b.x, b.y, b.s * (1 + f * 1.5), b.shade + (1 - b.shade) * f)
      }
    }
    if (this.state === "countdown") {
      const d = Math.max(1, Math.min(3, Math.ceil(this.timer)))
      this.strokes(GLYPHS[d], this.fx(0.66) - 0.3 * this.digitHeight, Math.min(this.halfH - this.digitHeight - 4, this.fy(0.25)), this.digitHeight, 0.5)
    }
    this.drawHoldRing()
    this.drawRetrySign()
    replaceMesh(this.fxBuilder, this.verts, this.idx)
  }

  /**
   * The hold ring in the sky over the village (like the Cat level's dry clock): one tick per tenth of the hold
   * time, filling while a hand holds the rockfall back; faint while nothing is held.
   */
  private drawHoldRing(): void {
    if (this.state !== "falling" && this.state !== "won") return
    const n = 12
    const T = Math.max(0.5, this.holdTime)
    const done = this.state === "won" ? n : Math.min(n, Math.floor((this.held / T) * n))
    const holding = this.state === "won" || this.time - this.holdingAt <= Math.max(0.05, this.holdGrace)
    const cx = this.fx(RING_U)
    const cy = this.fy(RING_V)
    const r = Math.max(2.5, this.board.height * 0.05)
    for (let i = 0; i < n; i++) {
      // Clockwise from the top, like a clock.
      const a = Math.PI * 0.5 - (i / n) * Math.PI * 2
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      if (i < done) this.disc(x, y, r * 0.16, 0.3)
      else this.disc(x, y, r * 0.07, holding ? 0.55 : 0.75)
    }
  }

  /**
   * The RETRY sign: three pale planks let down on two ropes into the sky over the village, "RETRY" with the
   * seconds left below it (as in the Truck level), pulled back up as the new rockfall comes.
   */
  private drawRetrySign(): void {
    if (this.signAt < 0 || this.time < this.signAt) return
    const t = Math.min(1, (this.time - this.signAt) / 0.6)
    const c = 1.6
    const r = 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)
    const h = Math.min(this.board.height * 0.06, 6)
    const word = "RETRY"
    const w = word.length * 0.72 * h + h * 1.6
    const plankH = h
    const gap = h * 0.1
    const signH = plankH * 3 + gap * 2
    const cx = this.fx(0.66)
    const restTop = Math.min(this.halfH - 4, this.fy(0.2))
    const hiddenTop = this.halfH + signH + 3
    const top = hiddenTop + (restTop - hiddenTop) * r
    const bottom = top - signH
    // Ropes from the top of the screen.
    for (const sx of [-w * 0.3, w * 0.3]) this.line(cx + sx, this.halfH + 30, cx + sx, top - plankH * 0.3, h * 0.12, 0.3)
    for (let k = 0; k < 3; k++) {
      const y0 = bottom + k * (plankH + gap)
      const off = (this.noise(k, 1) - 0.5) * h * 0.5
      const lw = w * (0.96 + 0.06 * this.noise(k, 2))
      this.plank(cx + off - lw / 2, cx + off + lw / 2, y0, y0 + plankH, k, 0.62)
    }
    const lineGap = h * 0.4
    const blockBottom = bottom + (signH - (2 * h + lineGap)) / 2
    let x = cx - (word.length * 0.72 * h) / 2
    for (const ch of word) {
      const g = LETTERS[ch]
      if (g) this.strokes(g, x + 0.06 * h, blockBottom + h + lineGap, h, 0)
      x += 0.72 * h
    }
    if (this.state === "failed") {
      const d = Math.max(1, Math.min(5, Math.ceil(this.timer)))
      const gl = GLYPHS[d]
      if (gl) this.strokes(gl, cx - 0.3 * h, blockBottom, h, 0)
    }
  }

  private noise(i: number, k: number): number {
    const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
    return v - Math.floor(v)
  }

  /** A rough wooden plank: uneven top and bottom edges, a couple of chips, a faint grain line. */
  private plank(x0: number, x1: number, y0: number, y1: number, id: number, shade: number): void {
    const n = 14
    const ph = y1 - y0
    const v0 = this.verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i <= n; i++) {
      const u = i / n
      let top = y1 - this.noise(id * 31 + i, 3) * 0.1 * ph
      let bot = y0 + this.noise(id * 31 + i, 4) * 0.1 * ph
      for (let c = 0; c < 2; c++) {
        const at = 0.1 + 0.8 * this.noise(id * 7 + c, 5)
        const k = Math.max(0, 1 - Math.abs(u - at) / 0.06)
        if (this.noise(id * 7 + c, 8) < 0.5) top -= 0.25 * ph * k
        else bot += 0.25 * ph * k
      }
      const x = x0 + (x1 - x0) * u
      this.vertex(x, top, shade)
      this.vertex(x, bot, shade)
    }
    for (let i = 0; i < n; i++) {
      const a = v0 + i * 2
      this.tri(a, a + 1, a + 3)
      this.tri(a, a + 3, a + 2)
    }
    const gy = y0 + ph * (0.35 + 0.3 * this.noise(id, 12))
    this.line(x0 + ph * 0.3, gy, x1 - ph * 0.3, gy + ph * 0.04, ph * 0.05, shade - 0.12)
  }

  /** Stroke glyphs (height 1) with round joins, at (x0, y0) bottom-left, height h. */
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
    const s = Math.max(0, Math.min(1, shade))
    pushVertex(this.verts, x, y, 0.12, 0, 0, this.lr * s, this.lg * s, this.lb * s, 1)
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
