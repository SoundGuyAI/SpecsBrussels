/**
 * CoverHands: the book's lock. On the How to play page (HANDS_SPREAD, under its instructions) the screen shows the
 * dashed outline of two open hands; the page can't be turned on until the player's hand shadows have filled both
 * outlines for HOLD_TIME seconds. The dashes turn dark round the outlines as the time runs, with a 3-2-1. Then confetti
 * bursts from the hands and the success page (StarPage: always three stars) asks for the page to be turned.
 * Going back to the cover locks it again.
 *
 * Made and updated by ShadowRenderer (so it needs no scene set-up); talks to the book through PopUpBookRuntime.
 * Editor: the book is never locked (pull it open as usual). To try the pose, hold the mouse on the screen to raise both hands,
 * and drag them into place.
 */
import {bookRuntime, getSpreadIndex, setOpenLocked} from "../../PopUpBook/Scripts/PopUpBookRuntime"
import {LAYOUT, SHADOW} from "../../PopUpBook/Scripts/PopUpBookSceneContracts"
import {DASH_FITS, DASH_PERIOD, DASH_STEPS, DASH_WAITING, DASH_WIDTH, drawDash, resample} from "./Dashes"
import {drawCountdown} from "./Countdown"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, HAND_LAYOUT, HandPoseSource, JOINT_COUNT, PALM_LOOP} from "./HandPoseSource"
import {showSuccess} from "./LevelProgress"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {ShadowRenderer} from "./ShadowRenderer"

/** The spread the hands are asked for: How to play. */
const HANDS_SPREAD = 1
/** Seconds both hands must stay in the outlines, and how long they may slip out without starting again. */
const HOLD_TIME = 3
const HOLD_GRACE = 0.3
/** The countdown's height, board cm (as on the levels). */
const DIGIT_HEIGHT = 8
/** The confetti: bits from each hand, and how long it has the screen before the stars (s). */
const CONFETTI_PER_HAND = 60
const CONFETTI_TIME = 2.2
/** The knuckles in the middle of the hand, which the confetti flies out from. */
const HAND_MIDDLE = 12
const STARS_WON = 3
/** How far the page must have turned (0 to 1) to count as turning. */
const TURN_STARTED = 0.002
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
/** Darkness of the dashes as the hold fills them. */
const DASH_FILLED = 0.95

/** A bit of confetti, board cm. */
interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  shade: number
  angle: number
  spin: number
  ph: number
}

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
  /** The pose was held, and the stars shown: the page can be turned. */
  private opened = false
  /** Seconds of confetti left before the stars (0 = none flying). */
  private celebrating = 0
  private bits: Bit[] = []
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
    const spread = bookRuntime.openSpread
    // Done once per opening of the book: coming back to How to play from a level doesn't ask again.
    if (spread === 0 && getSpreadIndex() === 0) this.opened = false
    const book = this.board.popUpBook
    const position = book ? book.getBookPosition() : spread
    const turning = Math.abs(position - Math.round(position)) > TURN_STARTED
    // Shown from when the page is half way over until the next is (TurnFade fades them with the turn), but only
    // asked for while it lies flat.
    const showing = spread === HANDS_SPREAD && !this.opened
    const asking = showing && !turning
    // In the editor the page can also just be pulled over.
    setOpenLocked(!this.opened && !this.isEditor, HANDS_SPREAD)
    this.visual.enabled = showing
    this.hands.posedHands = asking ? this.worldPose() : null
    if (!asking) {
      this.held = 0
      this.celebrating = 0
      this.fits[0] = this.fits[1] = false
      if (showing) this.draw()
      else this.drawnKey = ""
      return
    }
    if (this.celebrating > 0) {
      this.celebrate()
      return
    }
    const sfx = ShadowPlaySfxBank.current
    for (let h = 0; h < 2; h++) {
      const fit = this.handFits(h)
      // Subtle place cue the first frame a hand settles into its outline.
      if (fit && !this.fits[h] && sfx) sfx.playHandPlace()
      this.fits[h] = fit
    }
    if (this.fits[0] && this.fits[1]) {
      this.held += getDeltaTime()
      this.slipped = 0
    } else {
      this.slipped += getDeltaTime()
      if (this.slipped > HOLD_GRACE) this.held = 0
    }
    if (sfx) {
      if (this.held > 0) sfx.tickCountdown(HOLD_TIME - this.held)
      else sfx.resetCountdownTicks()
    }
    if (this.held >= HOLD_TIME) {
      print("[CoverHands] Hands held in the outlines: confetti, then the stars.")
      this.held = 0
      this.burst()
      if (sfx) {
        sfx.resetCountdownTicks()
        sfx.playSuccess()
      }
      this.celebrate()
      return
    }
    this.draw()
  }

  /** Confetti from all over both hands' shadows, flying out from their middles. */
  private burst(): void {
    this.celebrating = CONFETTI_TIME
    this.bits.length = 0
    for (let hand = 0; hand < 2; hand++) {
      const shown = this.shadows.isHandShown(hand)
      const joint = (j: number): number[] => (shown ? this.shadows.getShadowJoint(hand, j) : this.target[hand][j])
      const mx = joint(HAND_MIDDLE)[0]
      const my = joint(HAND_MIDDLE)[1]
      for (let i = 0; i < CONFETTI_PER_HAND; i++) {
        const from = joint(Math.floor(Math.random() * JOINT_COUNT))
        const a = Math.atan2(from[1] - my, from[0] - mx) + (Math.random() - 0.5) * 1.6
        const speed = 25 + Math.random() * 45
        this.bits.push({
          x: from[0], y: from[1], vx: Math.cos(a) * speed, vy: Math.sin(a) * speed + 18,
          age: 0, life: CONFETTI_TIME * (0.7 + Math.random() * 0.3), size: 0.6 + Math.random() * 0.6,
          shade: 0.15 + Math.random() * 0.45, angle: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 14,
          ph: Math.random() * Math.PI * 2
        })
      }
    }
  }

  /** One frame of the confetti; when its time is up the stars take over the screen. */
  private celebrate(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.celebrating -= dt
    if (this.celebrating <= 0) {
      this.celebrating = 0
      this.bits.length = 0
      this.drawnKey = ""
      this.opened = true
      this.visual.enabled = false
      this.hands.posedHands = null
      setOpenLocked(false, HANDS_SPREAD)
      showSuccess(STARS_WON)
      return
    }
    const light = this.shadows.lightAt(0, 0)
    const drag = Math.exp(-2.2 * dt)
    const verts: number[] = []
    const idx: number[] = []
    for (const b of this.bits) {
      b.age += dt
      if (b.age >= b.life) continue
      b.vx *= drag
      b.vy = b.vy * drag - 30 * dt
      b.x += (b.vx + Math.sin(b.age * 6 + b.ph) * 4) * dt
      b.y += b.vy * dt
      b.angle += b.spin * dt
      // Fluttering, and shrinking away at the end.
      const k = Math.min(1, (b.life - b.age) / 0.4)
      const hw = b.size * 0.6 * k
      const hh = b.size * 0.4 * k * Math.abs(Math.cos(b.age * 7 + b.ph))
      const c = Math.cos(b.angle)
      const s = Math.sin(b.angle)
      const v = verts.length / FLOATS_PER_VERTEX
      for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
        pushVertex(verts, b.x + x * c - y * s, b.y + x * s + y * c, 0.12, 0, 0,
          light.x * b.shade, light.y * b.shade, light.z * b.shade, 1)
      }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3)
    }
    replaceMesh(this.builder, verts, idx)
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
    const filled = Math.floor((this.held / HOLD_TIME) * n)
    // The light drifts a little with the head: redraw a few times a second even when nothing else changes.
    const left = HOLD_TIME - this.held
    const key = filled + "/" + (this.held > 0 ? Math.ceil(left) : 0) + "/" + this.fits.join() + "/" + Math.floor(getTime() * 4)
    if (key === this.drawnKey) return
    this.drawnKey = key
    const verts: number[] = []
    const idx: number[] = []
    for (let hand = 0; hand < 2; hand++) {
      for (let i = 0; i < n; i++) {
        const done = i < filled
        drawDash(this.shadows, verts, idx, this.outline[hand], i * DASH_STEPS, done ? DASH_WIDTH * 1.4 : DASH_WIDTH,
          done ? DASH_FILLED : this.fits[hand] ? DASH_FITS : DASH_WAITING)
      }
    }
    if (this.held > 0) drawCountdown(verts, idx, this.board, this.shadows.lightAt(0, 0), left, DIGIT_HEIGHT)
    replaceMesh(this.builder, verts, idx)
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
