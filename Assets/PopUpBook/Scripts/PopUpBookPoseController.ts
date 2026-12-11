/**
 * PopUpBookPoseController: derives every pose from the 6 leaf turn values (0..1).
 * Owns: leaf rotations (via PopUpBookPage), pop-up rise per spread, closed->flat book rise.
 * Rise of spread s = open(leaf s-1 turned) x (1 - closing(leaf s turning over)); both sides share it.
 * @inputs: none (configured through init()).
 */
import {CLOSED_TILT_DEG, DEG, LEAF_COUNT} from "./PopUpBookSceneContracts"
import {CardDef, clamp01} from "./PopUpBookSpreadData"
import {PopUpBookPage} from "./PopUpBookPage"
import {PopUpBookPopUpCard} from "./PopUpBookPopUpCard"
import {BuiltCard} from "./PopUpBookBuilder"
import {bookRuntime} from "./PopUpBookRuntime"

function smooth(x: number): number {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}

/**
 * Per-card unfold window: maps the spread rise r (0..1) into the card's [riseFrom, riseTo] slice, so
 * layered cards stand up one after another (and fold back in reverse). Overshoot adds a springy pop
 * past vertical near the end of the card's own rise.
 */
function staggered(r: number, def: CardDef): number {
  const from = def.riseFrom === undefined ? 0 : def.riseFrom
  const to = def.riseTo === undefined ? 1 : def.riseTo
  if (from === 0 && to === 1 && !def.overshoot) return r
  const x = Math.max(0, Math.min(1, (r - from) / Math.max(0.001, to - from)))
  const c = def.overshoot || 0
  if (c <= 0) return smooth(x)
  // Standard easeOutBack on the card's own progress: pops past vertical, then settles.
  if (x <= 0 || x >= 1) return x
  const u = x - 1
  return 1 + (c + 1) * u * u * u + c * u * u
}

/** Default V-fold half angle: each bottom edge runs this far off the page's outward direction (CardDef.vfoldDeg). */
const VFOLD_BETA = 15 * DEG
/** -1: outer edges forward (V points away), so the piece folds back toward the far edge as the book closes. */
const VFOLD_SIDE = -1

/**
 * One rigid paper V-fold: two cards glued one on each page of a spread, hinged at a shared crease foot on the
 * spine. Each bottom edge is glued to its page at VFOLD_BETA off the page's outward direction; the crease is
 * perpendicular to both edges, so both halves stay flat rectangles sharing the crease at every page angle.
 */
class VFoldPair {
  /** local +Z maps to quat.lookAt's forward on this runtime (checked once). */
  private static lookAtPlusZ: boolean | null = null
  private lastCrease: vec3 = vec3.up()

  constructor(readonly left: PopUpBookPopUpCard, readonly right: PopUpBookPopUpCard) {}

  solve(fold: number): void {
    const shown = fold >= 0.003
    this.left.setShown(shown)
    this.right.setShown(shown)
    if (!shown) return
    const eR = this.edge(this.right)
    const eL = this.edge(this.left)
    const upR = this.right.pageUp()
    const x = eR.cross(eL)
    let c = this.lastCrease
    if (x.length > 1e-4) {
      c = x.normalize()
      if (c.dot(upR) < 0) c = c.uniformScale(-1)
      this.lastCrease = c
    }
    // Crease foot: the lower of the two spine hinges, so neither half floats above its page (the other tucks
    // its bottom strip into its own, higher page).
    const hR = this.right.restHingeWorld()
    const hL = this.left.restHingeWorld()
    const p0 = hR.dot(upR) <= hL.dot(upR) ? hR : hL
    const rise = Math.asin(Math.max(-1, Math.min(1, c.dot(vec3.up())))) / (Math.PI / 2)
    this.right.setRigidPose(p0, VFoldPair.basis(eR, c), rise)
    this.left.setRigidPose(p0, VFoldPair.basis(eL.uniformScale(-1), c), rise)
  }

  private edge(card: PopUpBookPopUpCard): vec3 {
    const beta = card.def.vfoldDeg === undefined ? VFOLD_BETA : card.def.vfoldDeg * DEG
    const side = card.def.vfoldPointsForward ? -VFOLD_SIDE : VFOLD_SIDE
    return card.pageOutward().uniformScale(Math.cos(beta))
      .add(card.pageBack().uniformScale(side * Math.sin(beta))).normalize()
  }

  /** Rotation whose local X, Y, Z are xAxis, yAxis and xAxis x yAxis. */
  private static basis(xAxis: vec3, yAxis: vec3): quat {
    const z = xAxis.cross(yAxis).normalize()
    if (VFoldPair.lookAtPlusZ === null) {
      const q = quat.lookAt(z, yAxis)
      VFoldPair.lookAtPlusZ = q.multiplyVec3(vec3.forward()).dot(z) > 0
    }
    return quat.lookAt(VFoldPair.lookAtPlusZ ? z : z.uniformScale(-1), yAxis)
  }
}

@component
export class PopUpBookPoseController extends BaseScriptComponent {
  private pages: PopUpBookPage[] = []
  private cards: BuiltCard[] = []
  private poseTr: Transform
  private turn: number[] = []
  private vfolds: {spread: number; pair: VFoldPair}[] = []

  init(pages: PopUpBookPage[], cards: BuiltCard[], poseRoot: SceneObject): void {
    this.pages = pages
    this.cards = cards
    this.poseTr = poseRoot.getTransform()
    this.turn = pages.map(() => 0)
    // Pair each spread's V-fold halves (one left-page card, one right-page card) per V-fold group.
    const halves: {[key: string]: {spread: number; left?: PopUpBookPopUpCard; right?: PopUpBookPopUpCard}} = {}
    for (const bc of cards) {
      if (!bc.card.def.vfold) continue
      const key = bc.spread + ":" + (bc.card.def.vfoldGroup || "")
      const h = halves[key] || (halves[key] = {spread: bc.spread})
      if (bc.card.side === "left") h.left = bc.card
      else h.right = bc.card
    }
    for (const k in halves) {
      const h = halves[k]
      if (h.left && h.right) this.vfolds.push({spread: h.spread, pair: new VFoldPair(h.left, h.right)})
    }
    this.refreshAll()
  }

  getTurn(k: number): number {
    return this.turn[k]
  }

  /** Number of leaves resting on the left stack = index of the open spread. */
  getSpreadIndex(): number {
    let n = 0
    for (let k = 0; k < LEAF_COUNT; k++) if (this.turn[k] >= 0.5) n++
    return n
  }

  setLeafTurn(k: number, t: number): void {
    this.turn[k] = clamp01(t)
    this.pages[k].setTurn(this.turn[k])
    bookRuntime.openSpread = this.getSpreadIndex()
    this.refreshAll()
  }

  private refreshAll(): void {
    // Book rises from the closed pose to flat as the first page opens.
    const open = smooth(this.turn[0] / 0.5)
    this.poseTr.setLocalRotation(quat.angleAxis((1 - open) * CLOSED_TILT_DEG * DEG, vec3.right()))
    for (const bc of this.cards) {
      const s = bc.spread
      const opened = s >= 1 ? this.turn[s - 1] : 1
      const closing = s < LEAF_COUNT ? this.turn[s] : 0
      if (bc.card.def.vfold) continue
      const r = smooth((opened - 0.5) / 0.5) * (1 - smooth(closing / 0.4))
      bc.card.setRise(staggered(r, bc.card.def))
      // Only draw the card while its spread can be seen: from when the leaf covering it starts to turn
      // until the next leaf has turned fully over it (no visible change, fewer draw calls).
      bc.card.setShown(opened > 0.001 && closing < 0.999)
    }
    for (const v of this.vfolds) {
      const opened = v.spread >= 1 ? this.turn[v.spread - 1] : 1
      const closing = v.spread < LEAF_COUNT ? this.turn[v.spread] : 0
      v.pair.solve(Math.min(opened, 1 - closing))
    }
  }
}
