/**
 * RockLevel: Rock Rescue on the Shadow Play screen (book page 5, after the balloon).
 *
 * The screen is the Rock Scene art (Assets/Puzzles/Rock Scene) in a 1822 x 1080 frame whose bottom edge is the
 * ground, spread out so there is a wide play gap (about a third of the screen, two hand shadows) between the cliff
 * (left 30%) and the near houses (about 60-85%), with the far houses behind them on the right. Sizes started from
 * docs/rock-placement-reference.png. Baked into shadow silhouettes (Shadows/*.png: white = no shadow, grey = ink),
 * drawn with Min blending in the lamp's light like the other levels:
 *  - the play paper: the cliff (solid dark) and the near row of houses (dark);
 *  - a tissue sheet a little behind it: the far row of houses, the pines on the cliff and behind the village
 *    (lighter, with head parallax);
 *  - further back: clouds drifting across the sky, and bats circling;
 *  - the rockfall: many small cracked rocks (rock.png), each its own size and spin; a comic burst (impact.png)
 *    flashes where one hits a house or is first blocked by a hand.
 *
 * A rockfall: after the countdown, small rocks keep rolling in from off the left of the screen. They roll
 * down the slope (the cliff's top edge, which carries on past the screen's edge), roll off the lip of the sheer
 * face and tumble down in a falling curve into the side of the near houses (no jump: they leave the lip going
 * the way the slope takes them). A small 2D simulation in board cm: circles against the cliff edge, the ground, the house roofs
 * and the hands; no physics bodies.
 * The hands are a shield: every finger bone and palm edge of each hand shadow is a capsule, swept from last
 * frame's pose to this one (like the Truck level), so rocks bounce off a hand and fall away harmlessly (a rock a
 * hand has touched no longer counts against the village).
 *
 * Win: hold a hand in the rocks' path (over the cliff's lip and the way to the houses, see GUARD) for Hold Time
 * seconds. Then the rockfall stops, the last rocks fall
 * away, confetti, and the page turns.
 * Fail: Hits To Fail rocks reach the near houses: they are smashed (02-house-bg-1-destroyed.png), shake, dust at
 * the impact, a thud, and the RETRY sign comes straight up, counting down to a new rockfall.
 */
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, PALM_LOOP} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {isLevelOn} from "./LevelGate"
import {drawCountdown} from "./Countdown"
import {addPlayTime, pageSolved, showSuccess, startPage} from "./LevelProgress"
import {RETRY_DELAY, RetrySign} from "./RetrySign"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"

type State = "hidden" | "countdown" | "falling" | "won" | "failed" | "done"

/** The art frame (the layout's 1822 x 1080, the ground on its bottom edge), px. */
const FRAME_W = 1822
const FRAME_H = 1080
/** The boulder in the reference: radius, frame px (the small rocks are a fraction of it). */
const BOULDER_R = 110
/** The mix of rock sizes, times the Inspector's sizes: every twelve rocks are these, in a random order. */
const ROCK_MIX = [1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0.7, 0.7, 1.5, 1.5]
/** rock-shadow.png: the rock's radius as a fraction of the texture's width. */
const ROCK_TEX_R = 0.484
/** The hill carries on this far past the left of the screen, cm, rising this much per cm: rocks roll in from there. */
const HILL_RUN = 25
const HILL_RISE = 0.4
/** Fastest a rock rolls down the hill, as a multiple of its speed across the gap. */
const ROLL_MAX = 1.3

/**
 * The cliff's top edge, left to right then down the sheer face to the ground: [u, v] pairs in the frame (u from the
 * left, v from the top). The hill in Shadows/rock-scene-shadow.png is drawn to the same line.
 */
const CLIFF = [
  0, 0.53, 0.0215, 0.545, 0.07, 0.58, 0.115, 0.634, 0.135, 0.652, 0.158, 0.677, 0.195, 0.71, 0.2246, 0.743, 0.254, 0.758,
  0.2706, 0.7676,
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
 * one that collapses in 02-house-bg-1-destroyed.png (frame u range, roof line v).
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
/** The RETRY sign stands midway between the cliff's side and the smashed house's rubble (frame u). */
const RETRY_U0 = 0.29
const RETRY_U1 = 0.565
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

/**
 * The pines behind the village and on the cliff (Shadows/rock-trees-shadow.png, an atlas of 05-08), on the back sheet: scenery only,
 * the rocks pass in front. Cells in the atlas: [u0, v0, u1, v1] (v up) and the piece's size in px.
 */
const TREE_CELLS = [
  [0.0065, 0.0187, 0.252, 0.9673, 150, 203], // 05 large pine
  [0.2586, 0.0187, 0.4157, 0.6215, 96, 129], // 06 small pine
  [0.4223, 0.0187, 0.7103, 0.9813, 176, 206], // 07 pair, big on the left
  [0.7169, 0.0187, 0.9935, 0.8084, 169, 169] // 08 pair, big on the right
]
/**
 * Where the pines stand: [frame u of the base centre, cell, scale (frame px per art px), mirrored, frame v of the
 * base]. The ones on the cliff are rooted below its edge, so the cliff in front hides their feet.
 */
const FOREST: [number, number, number, boolean, number][] = [
  [0.045, 0, 0.95, false, 0.61],
  [0.094, 0, 1.0, true, 0.66],
  [0.174, 1, 1.05, false, 0.74],
  [0.238, 1, 0.88, true, 0.79],
  [0.578, 0, 1.35, false, 1],
  [0.705, 2, 1.75, false, 1],
  [0.806, 1, 1.2, true, 1],
  [0.878, 2, 0.95, false, 1],
  [0.968, 0, 1.0, true, 1]
]

/** The Balloon level's clouds (an 840 x 600 sheet), one by one: [x0, y0, x1, y1] px. */
const CLOUD_TEX: Texture = requireAsset("../../Puzzles/Balloon Scene/Shadows/clouds-far-shadow.png") as Texture
const CLOUD_W = 840
const CLOUD_H = 600
const CLOUD_CELLS = [
  [186, 178, 400, 244],
  [662, 83, 766, 120],
  [103, 277, 200, 306],
  [651, 304, 782, 346]
]
/**
 * The clouds, back layer first: [cell, start across the sky 0..1, height (fraction of the screen's half height),
 * scale, speed (cm/s, to the right), distance behind the play paper (cm)].
 */
const CLOUDS = [
  [3, 0.12, 0.66, 0.8, 1.6, 30],
  [1, 0.45, 0.5, 0.8, 1.8, 30],
  [2, 0.78, 0.62, 0.9, 1.5, 30],
  [0, 0.28, 0.36, 0.85, 3.2, 15],
  [3, 0.68, 0.28, 1.1, 3.6, 15],
  [1, 0.95, 0.44, 1.2, 3.0, 15]
]

/** The burst where a rock hits (baked from impact.png: black outline, lit middle, clear outside). */
const IMPACT_TEX: Texture = requireAsset("../../Puzzles/Rock Scene/Shadows/impact-shadow.png") as Texture
/** Width of a burst, in radii of the rock that hit, and how long it shows, s. */
const IMPACT_SIZE = 6.5
const IMPACT_LIFE = 0.45

/**
 * The bats, far behind: [circle centre x (fraction of the half width), y (of the half height), circle radius (cm),
 * seconds per lap (negative = the other way round), where on it it starts (0..1), wingspan (cm)].
 */
const BATS = [
  [-0.1, 0.42, 17, 7, 0, 5],
  [-0.1, 0.42, 15, 7.6, 0.36, 4.2],
  [-0.1, 0.42, 18, 6.6, 0.68, 4.6],
  [0.42, 0.5, 10, -5.2, 0.1, 3.8],
  [0.42, 0.5, 11, -5.8, 0.6, 4.2]
]
/** How far behind the play paper they fly (cm), how dark they are, and their circles' height for their width. */
const BAT_DEPTH = 20
const BAT_SHADE = 0.45
const BAT_TILT = 0.32
/** A bat's right wing and its body, in half wingspans from its middle (the left wing is mirrored). */
const BAT_WING = [[0.45, 0.32], [1, 0.12], [0.78, -0.02], [0.62, -0.16], [0.5, -0.02], [0.34, -0.2], [0.2, -0.05], [0.06, -0.2], [0.06, 0.14]]
const BAT_BODY = [[0, -0.35], [0.1, 0.05], [0.09, 0.3], [0.03, 0.2], [-0.03, 0.2], [-0.09, 0.3], [-0.1, 0.05]]

/** Top of the tallest piece (the cliff's pine tips), frame v: everything from here down must be in the light. */
const CONTENT_TOP_V = 0.41
/** The ground line sits this far up the lamp's bright area (from its bottom edge), so the ground reads in the light. */
const GROUND_IN_POOL = 0.17
/** How far the art is sunk into the ground, cm: its faded bottom edge would show as a thin line of light. */
const ART_SINK = 0.8
/** "Bright": the lamp light at least this share of its brightest, down the middle of the wall. */
const POOL_BRIGHT = 0.55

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

/** A burst where a rock hit: centre, width (cm), turn, age (s). */
interface Impact {
  x: number
  y: number
  w: number
  ang: number
  age: number
}

/** One pine behind the village. */
interface Tree {
  /** Base centre (board cm), width and height (cm), atlas cell, mirrored. */
  x: number
  y: number
  w: number
  h: number
  cell: number
  mirror: boolean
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
  @hint("Unlit vertex-colour material with Min blending (ShadowCast): dust, confetti, countdown, RETRY sign.")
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
  @hint("Shadows/rock-trees-shadow.png (the pines behind the village, one cell each).")
  treesTexture: Texture

  @input
  @hint("Shadows/rock-far-shadow.png (the far houses, lighter).")
  farTexture: Texture

  @input
  @hint("Shadows/rock-shadow.png (a rock).")
  rockTexture: Texture

  @input
  @hint("Book spread the level lives on (5 = Rock Rescue).")
  page: number = 5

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

  /** The near houses are shown smashed (after the village is hit, until the next rockfall). */
  private smashed = false
  private far: ArtLayer
  private paper: ArtLayer
  private rockLayer: ArtLayer
  private impactLayer: ArtLayer
  private batBuilder: MeshBuilder
  private batVisual: RenderMeshVisual
  private bverts: number[] = []
  private bidx: number[] = []
  private impacts: Impact[] = []
  private iverts: number[] = []
  private iidx: number[] = []
  private treeLayer: ArtLayer
  private cloudLayer: ArtLayer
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
  private cverts: number[] = []
  private cidx: number[] = []
  private ridx: number[] = []

  private state: State = "hidden"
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
  /** The sizes still to come from this run of ROCK_MIX. */
  private mix: number[] = []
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
  /** The RETRY sign (the same on every level). */
  private retry: RetrySign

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
    this.cloudLayer = this.makeArtLayer("RockClouds", CLOUD_TEX, 0)
    this.far = this.makeArtLayer("RockFar", this.farTexture, this.farDepth)
    this.paper = this.makeArtLayer("RockPaper", this.sceneTexture, 0)
    this.treeLayer = this.makeArtLayer("RockForest", this.treesTexture, this.farDepth)
    this.rockLayer = this.makeArtLayer("RockFall", this.rockTexture, 0)
    // Drawn over the art, not Min blended: its lit middle has to show on the dark houses.
    this.impactLayer = this.makeArtLayer("RockImpacts", IMPACT_TEX, 0)
    this.impactLayer.mat.mainPass.blendMode = BlendMode.Normal

    const batObj = global.scene.createSceneObject("RockBats")
    batObj.setParent(this.board.getSceneObject())
    this.batBuilder = createFlatBuilder()
    this.batVisual = batObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.batVisual.mesh = this.batBuilder.getMesh()
    this.batVisual.mainMaterial = this.shadowMaterial
    this.batVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.batVisual.enabled = false

    const fxObj = global.scene.createSceneObject("RockFx")
    fxObj.setParent(this.board.getSceneObject())
    this.fxBuilder = createFlatBuilder()
    this.fxVisual = fxObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.fxVisual.mesh = this.fxBuilder.getMesh()
    this.fxVisual.mainMaterial = this.shadowMaterial
    this.fxVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.fxVisual.enabled = false
    this.retry = new RetrySign(this.board, this.shadows)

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
    this.retry.x = this.fx((RETRY_U0 + RETRY_U1) / 2)
    // The hill carries on up and off the left of the screen.
    const hillX = Math.min(this.fx(0), -this.halfW) - HILL_RUN
    this.cliffPts = [hillX, this.fy(CLIFF[1]) + (this.fx(0) - hillX) * HILL_RISE]
    for (let i = 0; i < CLIFF.length; i += 2) this.cliffPts.push(this.fx(CLIFF[i]), this.fy(CLIFF[i + 1]))
    // Run the cliff's last point well below the screen, so nothing slips under the face.
    this.cliffPts.push(this.fx(CLIFF[CLIFF.length - 2]), -this.halfH - 50)
    this.housePts = []
    for (let i = 0; i < HOUSES.length; i += 2) this.housePts.push(this.fx(HOUSES[i]), this.fy(HOUSES[i + 1]))
    const k = this.fw / FRAME_W
    this.trees = FOREST.map(([u, cell, sc, mirror, v]) => ({
      x: this.fx(u),
      y: this.fy(v),
      w: TREE_CELLS[cell][4] * sc * k,
      h: TREE_CELLS[cell][5] * sc * k,
      cell,
      mirror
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
      const oy = (layer.depth > 0 ? eye.y * (1 - k) : 0) + sh[1] - ART_SINK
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
    this.drawImpacts(sh)

    // The pines, on the same back sheet as the far houses.
    this.tverts.length = 0
    this.tidx.length = 0
    {
      const k = (dist + this.treeLayer.depth) / dist
      const ox = eye.x * (1 - k) + sh[0]
      const oy = eye.y * (1 - k) + sh[1] - ART_SINK
      const z = 0.06 - this.treeLayer.depth * toward
      for (const t of this.trees) {
        const c = TREE_CELLS[t.cell]
        const [u0, u1] = t.mirror ? [c[2], c[0]] : [c[0], c[2]]
        const x0 = Math.max(-this.halfW, t.x - t.w / 2)
        const x1 = Math.min(this.halfW, t.x + t.w / 2)
        if (x1 <= x0) continue
        const tu = (x: number): number => u0 + ((x - (t.x - t.w / 2)) / t.w) * (u1 - u0)
        const i = this.tverts.length / FLOATS_PER_VERTEX
        for (const [x, y, v] of [[x0, t.y, c[1]], [x1, t.y, c[1]], [x1, t.y + t.h, c[3]], [x0, t.y + t.h, c[3]]]) {
          pushVertex(this.tverts, ox + k * x, oy + k * y, z, tu(x), v, 1, 1, 1, 1)
        }
        this.tidx.push(i, i + 1, i + 2, i, i + 2, i + 3)
      }
    }
    replaceMesh(this.treeLayer.builder, this.tverts, this.tidx)
    this.drawClouds(eye, dist, toward)
    this.drawBats(eye, dist, toward)
  }

  /** The bats: each flaps round its own flattened circle, a little bigger on the near side of it. */
  private drawBats(eye: vec3, dist: number, toward: number): void {
    this.bverts.length = 0
    this.bidx.length = 0
    const k = (dist + BAT_DEPTH) / dist
    const ox = eye.x * (1 - k)
    const oy = eye.y * (1 - k)
    const z = 0.06 - BAT_DEPTH * toward
    BATS.forEach(([cx, cy, radius, lap, start, span], n) => {
      const a = (this.time / lap + start) * Math.PI * 2
      const x = cx * this.halfW + Math.cos(a) * radius
      const y = cy * this.halfH + Math.sin(a) * radius * BAT_TILT + Math.sin(this.time * 2.3 + n * 2) * 0.7
      const size = span * 0.5 * (1 - 0.2 * Math.sin(a))
      const flap = Math.sin(this.time * (13 + n * 0.8) + n * 1.7) * 0.75
      // Leans into the turn.
      const lean = -Math.sin(a) * 0.3 * Math.sign(lap)
      const c = Math.cos(lean) * size
      const sn = Math.sin(lean) * size
      const fan = (pts: number[][], side: number, wing: boolean): void => {
        const first = this.bverts.length / FLOATS_PER_VERTEX
        for (const [px, py] of pts) {
          const qx = side * px * (wing ? 1 - 0.2 * Math.abs(flap) : 1)
          const qy = py + (wing ? px * flap : 0)
          const bx = x + qx * c - qy * sn
          const by = y + qx * sn + qy * c
          pushVertex(this.bverts, ox + k * bx, oy + k * by, z, 0, 0, this.lr * BAT_SHADE, this.lg * BAT_SHADE, this.lb * BAT_SHADE, 1)
        }
        for (let i = 1; i + 1 < pts.length; i++) {
          // Both ways round: a flapping or mirrored wing turns its triangles over.
          this.bidx.push(first, first + i, first + i + 1, first, first + i + 1, first + i)
        }
      }
      fan(BAT_WING, 1, true)
      fan(BAT_WING, -1, true)
      fan(BAT_BODY, 1, false)
    })
    replaceMesh(this.batBuilder, this.bverts, this.bidx)
  }

  /** The bursts: each pops up past its full size, settles, then shrinks away. */
  private drawImpacts(sh: number[]): void {
    this.iverts.length = 0
    this.iidx.length = 0
    for (const m of this.impacts) {
      const f = m.age / IMPACT_LIFE
      const s = f < 0.2 ? (f / 0.2) * 1.15 : f < 0.35 ? 1.15 - (f - 0.2) : f < 0.65 ? 1 : Math.max(0, (1 - f) / 0.35)
      if (s <= 0) continue
      const c = Math.cos(m.ang) * m.w * 0.5 * s
      const sn = Math.sin(m.ang) * m.w * 0.5 * s
      const cx = m.x + sh[0]
      const cy = m.y + sh[1]
      // Its middle is as bright as the lamp's light on the wall there.
      const l = this.shadows.lightAt(m.x, m.y)
      const a = this.shadows.visibilityAt(m.x, m.y)
      const i = this.iverts.length / FLOATS_PER_VERTEX
      pushVertex(this.iverts, cx - c + sn, cy - sn - c, 0.1, 0, 0, l.x * a, l.y * a, l.z * a, 1)
      pushVertex(this.iverts, cx + c + sn, cy + sn - c, 0.1, 1, 0, l.x * a, l.y * a, l.z * a, 1)
      pushVertex(this.iverts, cx + c - sn, cy + sn + c, 0.1, 1, 1, l.x * a, l.y * a, l.z * a, 1)
      pushVertex(this.iverts, cx - c - sn, cy - sn + c, 0.1, 0, 1, l.x * a, l.y * a, l.z * a, 1)
      this.iidx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    replaceMesh(this.impactLayer.builder, this.iverts, this.iidx)
  }

  /** The clouds: each drifts right at its own speed, off one edge of the screen and back in at the other. */
  private drawClouds(eye: vec3, dist: number, toward: number): void {
    this.cverts.length = 0
    this.cidx.length = 0
    const cm = (this.board.width / CLOUD_W) * 0.9
    for (const [cell, start, height, scale, speed, depth] of CLOUDS) {
      const c = CLOUD_CELLS[cell]
      const hw = (c[2] - c[0]) * cm * scale * 0.5
      const hh = (c[3] - c[1]) * cm * scale * 0.5
      const span = (this.halfW + hw) * 2
      const x = ((start * span + this.time * speed) % span) - span * 0.5
      const y = height * this.halfH
      // Cut to the screen's edges.
      const x0 = Math.max(-this.halfW, x - hw)
      const x1 = Math.min(this.halfW, x + hw)
      if (x1 <= x0) continue
      const tu = (px: number): number => (c[0] + ((px - (x - hw)) / (hw * 2)) * (c[2] - c[0])) / CLOUD_W
      const k = (dist + depth) / dist
      const ox = eye.x * (1 - k)
      const oy = eye.y * (1 - k)
      const z = 0.06 - depth * toward
      const v0 = 1 - c[3] / CLOUD_H
      const v1 = 1 - c[1] / CLOUD_H
      const i = this.cverts.length / FLOATS_PER_VERTEX
      for (const [px, py, v] of [[x0, y - hh, v0], [x1, y - hh, v0], [x1, y + hh, v1], [x0, y + hh, v1]]) {
        pushVertex(this.cverts, ox + k * px, oy + k * py, z, tu(px), v, 1, 1, 1, 1)
      }
      this.cidx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    replaceMesh(this.cloudLayer.builder, this.cverts, this.cidx)
  }

  /** The whole frame as one textured quad, clipped to the screen. */
  private frameQuad(builder: MeshBuilder, ox: number, oy: number, k: number, z: number): void {
    const fx0 = this.fx(0)
    const fx1 = this.fx(1)
    const fy0 = this.fy(1)
    const fy1 = this.fy(0)
    // To the screen's left edge even if the frame is narrower: its edge (the hill) stretches out to it.
    const x0 = -this.halfW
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
    for (const l of [this.cloudLayer, this.far, this.treeLayer, this.paper, this.rockLayer, this.impactLayer]) l.visual.enabled = on
    this.fxVisual.enabled = on
    this.batVisual.enabled = on
  }

  private startCountdown(): void {
    this.resetRound()
    if (this.sfx) this.sfx.resetCountdownTicks()
    this.retry.lower()
    this.state = "countdown"
    this.timer = 3
  }

  private resetRound(): void {
    this.setSmashed(false)
    this.rocks.length = 0
    this.impacts.length = 0
    this.hits = 0
    this.held = 0
    this.holdingAt = -100
    this.blockedAt = -100
    this.spawnAcc = 0
  }

  /** The rockfall starts (after the countdown or the RETRY sign). */
  private startFalling(): void {
    this.resetRound()
    this.retry.lower()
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
        this.bits.length = 0
        this.resetRound()
        this.prevValid[0] = this.prevValid[1] = false
        this.setShown(false)
        this.retry.hide()
        if (this.sfx) this.sfx.stopRockAmbient()
      }
      return
    }
    if (this.state === "hidden") {
      startPage()
      this.layout(true)
      this.setShown(true)
      if (this.sfx) this.sfx.startRockAmbient()
      print("[RockLevel] Rock Rescue: save the village. 3, 2, 1...")
      this.startCountdown()
    }
    if (this.state === "done") return
    this.layout(false)
    const light = this.shadows.lightAt(0, 0)
    this.lr = light.x
    this.lg = light.y
    this.lb = light.z
    const tint = new vec4(this.lr, this.lg, this.lb, 1)
    for (const l of [this.cloudLayer, this.far, this.treeLayer, this.paper, this.rockLayer]) l.mat.mainPass.baseColor = tint

    this.readHands()
    switch (this.state) {
      case "countdown":
        if (this.sfx) this.sfx.tickCountdown(this.timer)
        this.timer -= dt
        if (this.timer <= 0) this.startFalling()
        break
      case "falling":
        addPlayTime(dt)
        this.spawn(dt)
        this.simulate(dt, true)
        // A rock may just have smashed the houses: that is a fail, however long the hold was.
        if (this.state === "falling") this.updateHold(dt)
        break
      case "won":
        this.simulate(dt, false)
        this.timer -= dt
        if (this.timer <= 0) this.finish()
        break
      case "failed":
        this.simulate(dt, false)
        this.timer -= dt
        if (this.timer <= 0) this.startFalling()
        break
    }
    this.updateBits(dt)
    this.drawArt()
    this.draw()
    this.retry.update(this.state === "failed" ? this.timer : 0)
  }

  /** After a win: the success page has the screen until the page is turned. */
  private finish(): void {
    this.state = "done"
    this.setShown(false)
    showSuccess()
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
      if (this.mix.length === 0) this.mix = ROCK_MIX.slice()
      const size = this.mix.splice(Math.floor(Math.random() * this.mix.length), 1)[0]
      const r = this.boulderR * (lo + Math.random() * (hi - lo)) * size
      // Rolling down the hill, off the left of the screen.
      const x = -this.halfW - r - 1 - Math.random() * 4
      const vx = 15 + Math.random() * 10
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
        const off = r.y < -this.halfH - r.r || r.x > this.halfW + r.r || r.x < -this.halfW - HILL_RUN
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
    // The houses are solid: a rock hits (counted once), bounces off the walls and rolls down the roofs and mounds.
    const hp = this.housePts
    if (r.x + r.r > hp[0] && r.x - r.r < hp[hp.length - 2]) {
      if (!r.spent) {
        const hit = this.hitsBuilding(r)
        if (hit) this.hitVillage(r, hit[0], hit[1], live)
      }
      if (this.collidePolyline(r, hp)) touching = true
    }
    // Rolling down the hill: no faster than it will cross the gap (or it would brake hard at the lip).
    if (touching && !r.launched && !r.deflected) {
      const max = ((this.fx(FALL_U0) - this.fx(LIP_U)) / Math.max(0.3, this.flightTime)) * ROLL_MAX
      const sp = Math.sqrt(r.vx * r.vx + r.vy * r.vy)
      if (sp > max) {
        r.vx *= max / sp
        r.vy *= max / sp
      }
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
    // The burst shows where the rock touches: (x, y) can be the roof line, well above a rock hitting the wall.
    const dx = x - r.x
    const dy = Math.min(y, r.y) - r.y
    const reach = r.r / Math.max(0.001, Math.sqrt(dx * dx + dy * dy))
    const ix = r.x + dx * reach
    const iy = r.y + dy * reach
    // Once the houses are smashed, a rock that reaches them stays in the ruins.
    if (this.smashed) {
      r.stuck = true
      r.spent = true
      r.vx = r.vy = r.spin = 0
      r.fade = -1
      this.dustPuff(x, y, r.r, 6)
      this.impact(ix, iy, r.r)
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
    this.impact(ix, iy, r.r)
    if (!counts) return
    if (x >= this.fx(NEAR_ROW_END_U)) return // the far row has no smashed art: just the dust
    r.counted = true
    this.hits++
    this.shakeAt = this.time
    this.shakeAmp = 0.5 * this.sizeOf(r.r)
    print("[RockLevel] A rock hit the houses (" + this.hits + " of " + Math.round(this.hitsToFail) + ").")
    if (this.sfx) this.sfx.playRockHitBuilding()
    if (this.hits >= Math.max(1, Math.round(this.hitsToFail))) {
      this.crash(x, y, r.r)
    }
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

  /** Where a rock touches a house (a wall, a roof, or a roof column under it), [x, y], or null. */
  private hitsBuilding(r: Rock): number[] | null {
    const R = r.r
    const p = this.housePts
    if (r.x + R < p[0] || r.x - R > p[p.length - 2]) return null
    const top = this.fy(BUILDING_V)
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (HOUSES[i + 1] >= BUILDING_V && HOUSES[i + 3] >= BUILDING_V) continue
      const sx = p[i + 2] - p[i]
      const sy = p[i + 3] - p[i + 1]
      const t = Math.max(0, Math.min(1, ((r.x - p[i]) * sx + (r.y - p[i + 1]) * sy) / Math.max(1e-6, sx * sx + sy * sy)))
      const qx = p[i] + sx * t
      const qy = p[i + 1] + sy * t
      if (qy > top && (r.x - qx) * (r.x - qx) + (r.y - qy) * (r.y - qy) < R * R) return [qx, qy]
    }
    for (let i = 0; i < p.length; i += 2) {
      if (HOUSES[i + 1] >= BUILDING_V) continue
      const dx = p[i] - r.x
      if (Math.abs(dx) >= R) continue
      if (r.y - Math.sqrt(R * R - dx * dx) < p[i + 1]) return [p[i], p[i + 1]]
    }
    return null
  }

  private win(): void {
    this.state = "won"
    pageSolved("rock")
    this.timer = 3.5
    print("[RockLevel] The rockfall is held back: the village is saved!")
    if (this.sfx) this.sfx.playSuccess()
    const k = Math.max(0, this.confettiSize)
    // Confetti from the rooftops of both rows: the village cheers.
    this.confettiBurst(this.fx(0.53), this.fy(0.68), Math.round(45 * k))
    this.confettiBurst(this.fx(0.8), this.fy(0.78), Math.round(30 * k))
  }

  /** The village is hit too often: the near houses are smashed, the screen shakes, dust, a thud, FAIL and RETRY. */
  private crash(x: number, y: number, size: number): void {
    this.setSmashed(true)
    this.buryInRuins()
    this.shakeAt = this.time
    this.shakeAmp = 1.2
    this.dustPuff(x, y, size * 1.6, 18)
    this.state = "failed"
    this.timer = RETRY_DELAY + Math.max(1, Math.min(5, Math.round(this.retryTime)))
    this.retry.raise()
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
          this.impact(r.x - nx * R, r.y - ny * R, R * 0.8)
          if (this.sfx) this.sfx.playRockHitHand()
        }
        this.blockedAt = this.time
      }
    }
  }

  // ---------- effects ----------

  /** A burst where a rock (radius `size`) hit something. */
  private impact(x: number, y: number, size: number): void {
    this.impacts.push({x, y, w: size * IMPACT_SIZE, ang: (Math.random() - 0.5) * 1.2, age: 0})
  }

  /** A rock's radius next to a normal rock's (1 = normal). */
  private sizeOf(radius: number): number {
    return radius / Math.max(0.01, this.boulderR * (this.rockSizeMin + this.rockSizeMax) * 0.5)
  }

  /** A puff of dust, its spread and bits in proportion to `size` (the rock's radius). */
  private dustPuff(x: number, y: number, size: number, n: number): void {
    const k = this.sizeOf(size)
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.05 + 0.9 * Math.random())
      const sp = (10 + Math.random() * 25) * k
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
    for (const m of this.impacts) m.age += dt
    this.impacts = this.impacts.filter((m) => m.age < IMPACT_LIFE)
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
      drawCountdown(this.verts, this.idx, this.board, new vec3(this.lr, this.lg, this.lb), this.timer, this.digitHeight)
    }
    replaceMesh(this.fxBuilder, this.verts, this.idx)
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
