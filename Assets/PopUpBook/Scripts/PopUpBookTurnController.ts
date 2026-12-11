/**
 * PopUpBookTurnController: InteractionKit pinch-drag page turning.
 * Pinch the book and pull: the page is held by the pinch. The pinched spot of the page stays under the hand all the
 * way over (left = the next page, right = the previous one), so the book only opens as far as it is pulled, and
 * sliding back lowers the page again. Keep pulling after a page has landed to take hold of the next one.
 * Letting go past halfway finishes the turn, else the page falls back; a pinch without a pull does nothing.
 * A spread can be locked (PopUpBookRuntime.openLocked / lockedSpread): it then only turns on when requestOpen() is called.
 * turnNext() turns the next page by itself (a level was won): one smooth ease-in-out turn.
 * Owns: the invisible touch collider + Interactable on its own scene object.
 * @inputs: none (configured through init()).
 */
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {Interactor} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {LEAF_COUNT, PAGE_CM} from "./PopUpBookSceneContracts"
import {PopUpBookPoseController} from "./PopUpBookPoseController"
import {bookRuntime, canTurnOnFrom} from "./PopUpBookRuntime"

/** How far the pinch must pull before it takes hold of a page, cm. */
const PULL_START = 1.2
/** A page is held at least this far out from the spine (nearer, tiny pulls would fling it over), cm. */
const MIN_HOLD = 10
/** How long the cover takes to open by itself, ms. */
const OPEN_MS = 1400

@component
export class PopUpBookTurnController extends BaseScriptComponent {
  private pose: PopUpBookPoseController
  private bookTr: Transform
  private interactable: Interactable | null = null
  private durationMs: number = 450
  private threshold: number = 0.5

  /** The hand (or mouse) pinching the book, else null. */
  private holder: Interactor | null = null
  /** Where the pinch took hold, and how far out from the spine it holds the page (book cm, x). */
  private grabX = 0
  private hold = PAGE_CM
  private leaf = -1
  private forward = true
  private cur = 0
  /** Smoothed angle actually shown while dragging; chases `cur` so hand jitter never snaps the page. */
  private shown = 0
  private followRate = 16

  private animating = false
  private animLeaf = -1
  private from = 0
  private to = 0
  private elapsed = 0
  private dur = 0
  /** This animation is an automatic turn (smooth ease-in-out) rather than a drag settling (ease-out). */
  private autoTurn = false

  private startEvent = new Event<number>()
  private finishEvent = new Event<number>()
  /** Fires with the leaf index when a turn begins (drag locked in). */
  readonly onTurnStart: PublicApi<number> = this.startEvent.publicApi()
  /** Fires with the new spread index when a turn animation completes. */
  readonly onTurnFinished: PublicApi<number> = this.finishEvent.publicApi()

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.bindInput())
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  init(
    pose: PopUpBookPoseController, bookRoot: SceneObject, durationMs: number, snapThreshold: number
  ): void {
    this.pose = pose
    this.bookTr = bookRoot.getTransform()
    this.durationMs = durationMs
    this.threshold = snapThreshold
    const obj = this.getSceneObject()
    const col = obj.createComponent("Physics.ColliderComponent") as ColliderComponent
    const box = Shape.createBoxShape()
    box.size = new vec3(44, 14, 24)
    col.fitVisual = false
    col.shape = box
    this.interactable = obj.createComponent(Interactable.getTypeName()) as Interactable
  }

  /** IK subscriptions must bind in OnStart, not onAwake. */
  private bindInput(): void {
    if (!this.interactable) return
    this.interactable.onTriggerStart.add((e) => {
      const x = this.pinchX(e.interactor)
      if (this.holder || this.animating || x === null) return
      this.holder = e.interactor
      this.grabX = x
      this.leaf = -1
    })
    const letGo = (e: {interactor: Interactor}): void => {
      if (e.interactor === this.holder) this.release()
    }
    this.interactable.onTriggerEnd.add(letGo)
    this.interactable.onTriggerEndOutside.add(letGo)
    this.interactable.onTriggerCanceled.add(letGo)
  }

  /** Where a hand's ray crosses the upright plane through the book's spine: cm right of the spine, or null. */
  private pinchX(hand: Interactor): number | null {
    const p = hand.raycastPlaneIntersection(this.interactable)
    return p ? p.sub(this.bookTr.getWorldPosition()).dot(this.bookTr.right) : null
  }

  /** The pinch has pulled far enough one way: take hold of that page. */
  private grabLeaf(x: number): void {
    const pull = x - this.grabX
    if (Math.abs(pull) < PULL_START) return
    if (pull < 0 && !canTurnOnFrom(this.pose.getSpreadIndex())) {
      // This page's level isn't solved yet (pulling back still works at once).
      this.grabX = x
      return
    }
    const spread = this.pose.getSpreadIndex()
    const next = pull < 0
    const locked = spread === bookRuntime.lockedSpread && bookRuntime.openLocked
    if (next ? locked || spread >= LEAF_COUNT : spread <= 0) {
      // No page that way: follow the hand, so pulling back the other way responds at once.
      this.grabX = x
      return
    }
    this.leaf = next ? spread : spread - 1
    this.forward = next
    this.hold = Math.max(MIN_HOLD, Math.min(PAGE_CM, Math.abs(this.grabX)))
    this.grabX = x
    this.cur = this.pose.getTurn(this.leaf)
    this.shown = this.cur
    this.startEvent.invoke(this.leaf)
  }

  /** While pinched: the held page turns so the pinched spot stays under the hand. */
  private pull(): void {
    const x = this.pinchX(this.holder)
    if (x === null) return
    if (this.leaf < 0) {
      this.grabLeaf(x)
      if (this.leaf < 0) return
    }
    // The held spot swings round the spine, `hold` out from it: at turn t it is hold x cos(pi t) across.
    const across = (this.forward ? this.hold : -this.hold) + x - this.grabX
    this.cur = Math.acos(Math.max(-1, Math.min(1, across / this.hold))) / Math.PI
    // Frame-rate independent exponential follow toward the hand.
    this.shown += (this.cur - this.shown) * (1 - Math.exp(-this.followRate * getDeltaTime()))
    // Pulled right over: the page lands, and pulling on takes hold of the next one.
    const end = this.forward ? 1 : 0
    if (this.cur === end && Math.abs(this.shown - end) < 0.01) {
      this.pose.setLeafTurn(this.leaf, end)
      this.leaf = -1
      this.grabX = x
      this.finishEvent.invoke(this.pose.getSpreadIndex())
      return
    }
    this.pose.setLeafTurn(this.leaf, this.shown)
  }

  private release(): void {
    this.holder = null
    if (this.leaf < 0) return
    // Decide on the target the hand reached, but start the settle from what is on screen (no jump).
    this.animateTo(this.leaf, this.shown, this.cur >= this.threshold ? 1 : 0)
  }

  /**
   * Turns the next page forward on its own, over `durationMs` (ease-in-out, like a hand turning it at an even
   * pace). Returns false when it can't: already turning, being dragged, or on the last spread.
   */
  turnNext(durationMs: number): boolean {
    if (!this.pose || this.animating || this.leaf >= 0) return false
    const spread = this.pose.getSpreadIndex()
    if (spread >= LEAF_COUNT) return false
    this.startEvent.invoke(spread)
    this.animateTo(spread, this.pose.getTurn(spread), 1)
    this.dur = Math.max(1, durationMs)
    this.autoTurn = true
    return true
  }

  private animateTo(leaf: number, from: number, to: number): void {
    this.animLeaf = leaf
    this.from = from
    this.to = to
    this.elapsed = 0
    this.dur = this.durationMs * Math.abs(to - from)
    this.animating = true
    this.autoTurn = false
    this.leaf = -1
  }

  private tick(): void {
    if (bookRuntime.openRequested && this.pose) {
      // Already past the locked spread (or just turned on from it): nothing left to do.
      if (this.pose.getSpreadIndex() > bookRuntime.lockedSpread || this.turnNext(OPEN_MS)) {
        bookRuntime.openRequested = false
      }
    }
    if (!this.animating) {
      if (this.holder) this.pull()
      return
    }
    this.elapsed += getDeltaTime() * 1000
    const k = this.dur <= 0 ? 1 : Math.min(1, this.elapsed / this.dur)
    // Drag settle: quintic ease-out (fast start, long soft landing). Automatic turn: smooth ease-in-out.
    const e = this.autoTurn ? k * k * k * (k * (k * 6 - 15) + 10) : 1 - Math.pow(1 - k, 5)
    this.pose.setLeafTurn(this.animLeaf, this.from + (this.to - this.from) * e)
    if (k >= 1) {
      this.animating = false
      this.finishEvent.invoke(this.pose.getSpreadIndex())
    }
  }
}
