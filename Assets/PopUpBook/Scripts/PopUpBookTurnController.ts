/**
 * PopUpBookTurnController: InteractionKit pinch-drag page turning.
 * progress = dragDistance / referenceWidth * gain, clamped; release finishes if past 50% else falls back;
 * animation = 450 ms * remaining distance, ease-out; new drags are ignored while animating.
 * Drag left (toward -X of the book) turns the next page forward; drag right turns the previous page back.
 * turnNext() turns the next page by itself (a level was won): one smooth ease-in-out turn.
 * Owns: the invisible touch collider + Interactable on its own scene object.
 * @inputs: none (configured through init()).
 */
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {LEAF_COUNT} from "./PopUpBookSceneContracts"
import {PopUpBookPoseController} from "./PopUpBookPoseController"

@component
export class PopUpBookTurnController extends BaseScriptComponent {
  private pose: PopUpBookPoseController
  private bookTr: Transform
  private interactable: Interactable | null = null
  private refWidth: number = 40
  private gain: number = 2.5
  private durationMs: number = 450
  private threshold: number = 0.5

  private dragging = false
  private acc = 0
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
    pose: PopUpBookPoseController, bookRoot: SceneObject, refWidthCm: number, gain: number, durationMs: number,
    snapThreshold: number
  ): void {
    this.pose = pose
    this.bookTr = bookRoot.getTransform()
    this.refWidth = refWidthCm
    this.gain = gain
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
    this.interactable.onDragStart.add(() => {
      this.dragging = !this.animating
      this.acc = 0
      this.leaf = -1
    })
    this.interactable.onDragUpdate.add((e) => {
      if (!this.dragging) return
      this.acc += e.dragVector.dot(this.bookTr.right)
      if (this.leaf < 0 && Math.abs(this.acc) > 0.8) this.lockLeaf()
      if (this.leaf < 0) return
      const p = (-this.acc / this.refWidth) * this.gain
      this.cur = this.forward ? Math.max(0, Math.min(1, p)) : 1 + Math.max(-1, Math.min(0, p))
    })
    this.interactable.onDragEnd.add(() => this.release())
    this.interactable.onTriggerCanceled.add(() => this.release())
  }

  private lockLeaf(): void {
    const spread = this.pose.getSpreadIndex()
    if (this.acc < 0) {
      if (spread >= LEAF_COUNT) return
      this.leaf = spread
      this.forward = true
    } else {
      if (spread <= 0) return
      this.leaf = spread - 1
      this.forward = false
    }
    this.cur = this.pose.getTurn(this.leaf)
    this.shown = this.cur
    this.startEvent.invoke(this.leaf)
  }

  private release(): void {
    if (!this.dragging) return
    this.dragging = false
    if (this.leaf < 0) return
    // Decide on the target the hand reached, but start the settle from what is on screen (no jump).
    this.animateTo(this.leaf, this.shown, this.cur >= this.threshold ? 1 : 0)
  }

  /**
   * Turns the next page forward on its own, over `durationMs` (ease-in-out, like a hand turning it at an even
   * pace). Returns false when it can't: already turning, being dragged, or on the last spread.
   */
  turnNext(durationMs: number): boolean {
    if (!this.pose || this.animating || this.dragging) return false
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
    if (!this.animating) {
      if (this.dragging && this.leaf >= 0) {
        // Frame-rate independent exponential follow toward the hand.
        this.shown += (this.cur - this.shown) * (1 - Math.exp(-this.followRate * getDeltaTime()))
        this.pose.setLeafTurn(this.leaf, this.shown)
      }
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
