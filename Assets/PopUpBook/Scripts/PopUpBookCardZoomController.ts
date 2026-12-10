/**
 * PopUpBookCardZoomController: tap the About text card to zoom the AboutZoomCard toward the viewer; tap it again to dismiss.
 * Owns: Interactable on the tap targets. Must not: edit the pop-up card.
 * @inputs: none (configured through init()).
 */
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {LAYOUT} from "./PopUpBookSceneContracts"
import {PopUpBookPopUpCard} from "./PopUpBookPopUpCard"

@component
export class PopUpBookCardZoomController extends BaseScriptComponent {
  private card: PopUpBookPopUpCard | null = null
  private zoomObj: SceneObject
  private cardInteractable: Interactable | null = null
  private zoomInteractable: Interactable | null = null
  private durationMs: number = 350
  private shown = false
  private animating = false
  private t = 0
  private dir = 1
  private startPos: vec3 = vec3.zero()
  private zoomEvent = new Event<boolean>()
  /** Fires true when zooming in, false when dismissed. */
  readonly onZoom: PublicApi<boolean> = this.zoomEvent.publicApi()

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.bindInput())
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  init(card: PopUpBookPopUpCard | null, zoomObject: SceneObject, durationMs: number): void {
    this.card = card
    this.zoomObj = zoomObject
    this.durationMs = durationMs
    if (card) this.cardInteractable = card.getTapObject().createComponent(Interactable.getTypeName()) as Interactable
    this.zoomInteractable = zoomObject.createComponent(Interactable.getTypeName()) as Interactable
  }

  private bindInput(): void {
    if (this.cardInteractable) this.cardInteractable.onTriggerEnd.add(() => this.open())
    if (this.zoomInteractable) this.zoomInteractable.onTriggerEnd.add(() => this.dismiss())
  }

  private open(): void {
    if (this.shown || this.animating || !this.card || this.card.rise < 0.8) return
    this.startPos = this.card.getSceneObject().getTransform().getWorldPosition().add(new vec3(0, 3, 1))
    this.zoomObj.enabled = true
    this.shown = true
    this.begin(1)
    this.zoomEvent.invoke(true)
  }

  dismiss(): void {
    if (!this.shown) return
    this.shown = false
    this.begin(-1)
    this.zoomEvent.invoke(false)
  }

  private begin(dir: number): void {
    this.dir = dir
    this.animating = true
    this.t = dir > 0 ? 0 : this.t
    this.apply()
  }

  private apply(): void {
    const e = 1 - Math.pow(1 - this.t, 3)
    const tr = this.zoomObj.getTransform()
    tr.setWorldPosition(vec3.lerp(this.startPos, LAYOUT.zoomPosition, e))
    const s = 0.25 + 0.75 * e
    tr.setWorldScale(new vec3(s, s, s))
  }

  private tick(): void {
    if (!this.animating) return
    this.t = Math.max(0, Math.min(1, this.t + (this.dir * getDeltaTime() * 1000) / this.durationMs))
    this.apply()
    if (this.t >= 1 || this.t <= 0) {
      this.animating = false
      if (this.t <= 0) this.zoomObj.enabled = false
    }
  }
}
