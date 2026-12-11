/**
 * CoverHands: the book's lock. On the How to play page (HANDS_SPREAD, under its instructions) the screen shows the
 * dashed outline of two open hands; the page can't be turned on until the player's hand shadows have filled both
 * outlines for HOLD_TIME seconds, and then the book turns to the first level by itself. The outlines hide as soon as
 * both are filled, and come back if the hands slip out. Going back to the cover locks it again.
 *
 * Made and updated by ShadowRenderer (so it needs no scene set-up); talks to the book through PopUpBookRuntime.
 * Editor: the book is never locked (pull it open as usual). To try the pose, hold the mouse on the screen to raise both hands,
 * and drag them into place.
 */
import {getSpreadIndex, requestOpen, setOpenLocked} from "../../PopUpBook/Scripts/PopUpBookRuntime"
import {LAYOUT, SHADOW} from "../../PopUpBook/Scripts/PopUpBookSceneContracts"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, HAND_LAYOUT, HandPoseSource, PALM_LOOP} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"

/** The spread the hands are asked for: How to play. */
const HANDS_SPREAD = 1
/** Seconds both hands must stay in the outlines, and how long they may slip out without starting again. */
const HOLD_TIME = 3
const HOLD_GRACE = 0.3
/** How close the shadow must be, board cm: the checked joints' average distance from the pose, and the worst one. */
const FIT_AVERAGE = 6
const FIT_WORST = 13
/** Wrist, index / middle / pinky knuckles and the five fingertips. */
const CHECKED = [0, 7, 12, 22, 5, 10, 15, 20, 25]

/** Where the hands go, board cm: their middle fingers' distance from the centre, and the height of the wrists. */
const HAND_X = 22
const WRIST_Y = -18
/** How far each finger is spread, degrees toward the thumb (thumb, index, middle, ring, pinky). */
const SPREAD_DEG = [26, 15, 2, -13, -32]

/** The outline's gap round the hand, and the height of its flat bottom at the wrist (hand cm, 0 = the wrist joint). */
const OUTLINE_GAP = 0.15
const FLAT_BOTTOM = -0.6
/** The flat bottom's half width, hand cm. */
const BOTTOM_HALF_WIDTH = 2.7
/** The outline's dashes: one dash and gap, board cm, cut into steps to follow the curves; how many are dash. */
const DASH_PERIOD = 4
const DASH_STEPS = 8
const DASH_ON = 5
const DASH_WIDTH = 0.75
/** Darkness of the dashes: waiting, and round a hand that is in place. */
const DASH_WAITING = 0.5
const DASH_FITS = 0.7

const SCALE = SHADOW.factor * SHADOW.magnify

/** The open hand, hand cm: [toward the thumb, toward the fingertips] per joint. */
const POSE: number[][] = HAND_LAYOUT.map((p, j) => {
  const finger = Math.floor((j - 1) / 5)
  if (j === 0 || (j - 1) % 5 < 2) return p
  const base = HAND_LAYOUT[FINGER_STARTS[finger] + 1]
  const a = (SPREAD_DEG[finger] * Math.PI) / 180
  const dx = p[0] - base[0]
  const dy = p[1] - base[1]
  return [base[0] + dx * Math.cos(a) + dy * Math.sin(a), base[1] - dx * Math.sin(a) + dy * Math.cos(a)]
})

export class CoverHands {
  private builder: MeshBuilder
  private visual: RenderMeshVisual
  /** Per hand (0 = left, 1 = right): the pose's joints and the outline's points (DASH_STEPS per dash), board cm. */
  private target: number[][][] = []
  private outline: number[][][] = []
  private fits = [false, false]
  private held = 0
  private slipped = 0
  /** The pose was held: the book has been told to open. */
  private opened = false
  private drawnKey = ""
  private isEditor = global.deviceInfoSystem.isEditor()

  constructor(private board: ShadowBoard, private shadows: ShadowRenderer, private hands: HandPoseSource) {
    const o = global.scene.createSceneObject("CoverHands")
    o.setParent(board.getSceneObject())
    this.builder = createFlatBuilder()
    this.visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = this.builder.getMesh()
    this.visual.mainMaterial = shadows.shadowMaterial
    this.visual.setRenderOrder(7)
    this.visual.enabled = false

    const outline = resample(this.traceOutline(), DASH_PERIOD / SCALE, DASH_STEPS)
    for (let hand = 0; hand < 2; hand++) {
      // The backs of the hands face the player: the thumbs point in, toward each other.
      const toThumb = hand === 0 ? 1 : -1
      const place = (p: number[]): number[] => [-toThumb * HAND_X + toThumb * p[0] * SCALE, WRIST_Y + p[1] * SCALE]
      this.target.push(POSE.map(place))
      this.outline.push(outline.map(place))
    }
    setOpenLocked(!this.isEditor, HANDS_SPREAD)
  }

  /** Call every frame, after the hand shadows have been worked out. */
  update(): void {
    const spread = getSpreadIndex()
    // Done once per opening of the book: coming back to How to play from a level doesn't ask again.
    if (spread === 0) this.opened = false
    const asking = spread === HANDS_SPREAD && !this.opened
    // In the editor the page can also just be pulled over.
    setOpenLocked(!this.opened && !this.isEditor, HANDS_SPREAD)
    if (!asking) this.visual.enabled = false
    this.hands.posedHands = asking ? this.worldPose() : null
    if (!asking) {
      this.held = 0
      this.drawnKey = ""
      return
    }
    for (let h = 0; h < 2; h++) this.fits[h] = this.handFits(h)
    if (this.fits[0] && this.fits[1]) {
      this.held += getDeltaTime()
      this.slipped = 0
    } else {
      this.slipped += getDeltaTime()
      if (this.slipped > HOLD_GRACE) this.held = 0
    }
    if (this.held >= HOLD_TIME) {
      print("[CoverHands] Hands held in the outlines: on to the first level.")
      this.opened = true
      this.visual.enabled = false
      requestOpen()
      return
    }
    // Both filled: the outlines are done with (they come back if the hands slip out).
    this.visual.enabled = this.held === 0
    if (this.held === 0) this.draw()
  }

  /** Whether a hand's shadow fills its outline. */
  private handFits(hand: number): boolean {
    if (!this.shadows.isHandShown(hand)) return false
    let sum = 0
    for (const j of CHECKED) {
      const s = this.shadows.getShadowJoint(hand, j)
      const t = this.target[hand][j]
      const d = Math.sqrt((s[0] - t[0]) * (s[0] - t[0]) + (s[1] - t[1]) * (s[1] - t[1]))
      if (d > FIT_WORST) return false
      sum += d
    }
    return sum / CHECKED.length < FIT_AVERAGE
  }

  /** Where the hands themselves would be (world), over the book, to cast the pose: for the editor's mouse. */
  private worldPose(): vec3[][] {
    const c = this.board.center()
    const b = LAYOUT.bookPosition
    return this.target.map((joints) =>
      joints.map((p) => new vec3(b.x + (p[0] + c.x) / SCALE, b.y + (p[1] + c.y - LAYOUT.shadowBottomY) / SCALE, b.z))
    )
  }

  private draw(): void {
    const n = this.outline[0].length / DASH_STEPS
    // The light drifts a little with the head: redraw a few times a second even when nothing else changes.
    const key = this.fits.join() + "/" + Math.floor(getTime() * 4)
    if (key === this.drawnKey) return
    this.drawnKey = key
    const verts: number[] = []
    const idx: number[] = []
    for (let hand = 0; hand < 2; hand++) {
      for (let i = 0; i < n; i++) {
        this.dash(verts, idx, this.outline[hand], i * DASH_STEPS, DASH_WIDTH, this.fits[hand] ? DASH_FITS : DASH_WAITING)
      }
    }
    replaceMesh(this.builder, verts, idx)
  }

  /** One dash: a ribbon along the outline from point `from`, DASH_ON steps long. */
  private dash(verts: number[], idx: number[], line: number[][], from: number, width: number, dark: number): void {
    // Min blended like every shadow: the lamp's light here, less the darkness.
    const mid = line[from + Math.floor(DASH_ON / 2)]
    const light = this.shadows.lightAt(mid[0], mid[1])
    const s = this.shadows.visibilityAt(mid[0], mid[1])
    const k = 1 - dark * s
    const r = k * (light.x * s + 1 - s)
    const g = k * (light.y * s + 1 - s)
    const b = k * (light.z * s + 1 - s)
    const n = line.length
    const first = verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i <= DASH_ON; i++) {
      const at = line[(from + i) % n]
      const prev = line[(from + i - 1 + n) % n]
      const next = line[(from + i + 1) % n]
      const dx = next[0] - prev[0]
      const dy = next[1] - prev[1]
      const h = (width * 0.5) / Math.max(1e-6, Math.sqrt(dx * dx + dy * dy))
      pushVertex(verts, at[0] - dy * h, at[1] + dx * h, 0.06, 0, 0, r, g, b, 1)
      pushVertex(verts, at[0] + dy * h, at[1] - dx * h, 0.06, 0, 0, r, g, b, 1)
      if (i === 0) continue
      // Both windings: the outline runs the other way round on the mirrored hand.
      const v = first + i * 2
      idx.push(v - 2, v - 1, v + 1, v - 2, v + 1, v, v - 2, v + 1, v - 1, v - 2, v, v + 1)
    }
  }

  // ---------- the outline ----------

  /** Distance (hand cm) from a point to the hand's outline; negative inside the hand. */
  private distance(x: number, y: number): number {
    let best = 1e9
    const capsule = (A: number[], B: number[], ra: number, rb: number): void => {
      const dx = B[0] - A[0]
      const dy = B[1] - A[1]
      const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / Math.max(1e-6, dx * dx + dy * dy)))
      const ex = x - A[0] - dx * t
      const ey = y - A[1] - dy * t
      best = Math.min(best, Math.sqrt(ex * ex + ey * ey) - (ra + (rb - ra) * t))
    }
    const bone = (a: number, b: number, ra: number, rb: number): void => {
      capsule(POSE[a], POSE[b], ra, rb)
    }
    const r = (j: number): number => this.shadows.jointRadius(j)
    for (const s of FINGER_STARTS) {
      bone(0, s, r(0), r(s))
      for (let j = s; j < s + 4; j++) bone(j, j + 1, r(j), r(j + 1))
    }
    // A broad wrist, so the flat bottom is wide.
    const half = BOTTOM_HALF_WIDTH - r(0)
    capsule([-half, 0], [half, 0], r(0), r(0))
    let inside = false
    for (let i = 0; i < PALM_LOOP.length; i++) {
      const ja = PALM_LOOP[i]
      const jb = PALM_LOOP[(i + 1) % PALM_LOOP.length]
      bone(ja, jb, r(ja), r(jb))
      const A = POSE[ja]
      const B = POSE[jb]
      if (A[1] > y !== B[1] > y && x < ((B[0] - A[0]) * (y - A[1])) / (B[1] - A[1]) + A[0]) inside = !inside
    }
    return inside ? Math.min(best, -1) : best
  }

  /** The hand's outline as one closed line, hand cm (marching squares; the longest loop found). */
  private traceOutline(): number[][] {
    const step = 0.3
    const x0 = -11
    const y0 = -5
    const cols = Math.ceil(22 / step)
    const rows = Math.ceil(27 / step)
    const f: number[] = []
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const y = y0 + j * step
        // Cut off straight across the wrist.
        f.push(Math.max(this.distance(x0 + i * step, y) - OUTLINE_GAP, FLAT_BOTTOM - y))
      }
    }
    const at = (i: number, j: number): number => f[j * (cols + 1) + i]
    const points: {[edge: number]: number[]} = {}
    const links: {[edge: number]: number[]} = {}
    /** The crossing on the grid edge going right (up = 0) or up (up = 1) from (i, j), or -1. */
    const cross = (i: number, j: number, up: number): number => {
      const a = at(i, j)
      const b = up ? at(i, j + 1) : at(i + 1, j)
      if (a < 0 === b < 0) return -1
      const id = 2 * (j * (cols + 1) + i) + up
      const t = a / (a - b)
      points[id] = [x0 + (i + (up ? 0 : t)) * step, y0 + (j + (up ? t : 0)) * step]
      return id
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const e = [cross(i, j, 0), cross(i + 1, j, 1), cross(i, j + 1, 0), cross(i, j, 1)].filter((id) => id >= 0)
        for (let k = 0; k + 1 < e.length; k += 2) {
          ;(links[e[k]] = links[e[k]] || []).push(e[k + 1])
          ;(links[e[k + 1]] = links[e[k + 1]] || []).push(e[k])
        }
      }
    }
    const seen: {[edge: number]: boolean} = {}
    let longest: number[][] = []
    for (const key in links) {
      const loop: number[][] = []
      let id: number | undefined = Number(key)
      while (id !== undefined && !seen[id]) {
        seen[id] = true
        loop.push(points[id])
        id = links[id].filter((next) => !seen[next])[0]
      }
      if (loop.length > longest.length) longest = loop
    }
    return longest
  }
}

/** Evenly spaced points round a closed line: `steps` of them for every `period` (about) of its length. */
function resample(line: number[][], period: number, steps: number): number[][] {
  const n = line.length
  const lengths: number[] = []
  let total = 0
  for (let i = 0; i < n; i++) {
    const a = line[i]
    const b = line[(i + 1) % n]
    lengths.push(Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])))
    total += lengths[i]
  }
  const count = Math.max(1, Math.round(total / period)) * steps
  const out: number[][] = []
  let i = 0
  let before = 0
  for (let k = 0; k < count; k++) {
    const want = (k / count) * total
    while (i < n - 1 && before + lengths[i] < want) before += lengths[i++]
    const t = lengths[i] > 0 ? Math.min(1, (want - before) / lengths[i]) : 0
    const a = line[i]
    const b = line[(i + 1) % n]
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}
