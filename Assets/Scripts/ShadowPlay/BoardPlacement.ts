import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {InteractableManipulation} from "InteractionKit.lspkg/Components/Interaction/InteractableManipulation/InteractableManipulation"
import {RectangleButton} from "UIKit.lspkg/Scripts/Components/Button/RectangleButton"
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {ShadowBoard} from "./ShadowBoard"
import {createFlatBuilder, replaceMesh, roundedRect} from "./FlatMesh"

/**
 * BoardPlacement: setup flow for the play window.
 *
 * 1. At start the board floats about 75 cm ahead (SPECS shows ~52 x 33 cm there), a little below eye level, facing the user.
 * 2. Pinch-drag the handle (a bar above the board's top edge) to move it. The handle
 *    uses Interactable + InteractableManipulation with manipulateRoot = board root,
 *    rotation and scale off (pattern: jam-kit/context/specs-packages/SurfacePlacement/
 *    Package/Assets/Scripts/SurfaceMove.ts).
 * 3. On release, one World Query hit test from the head through the board centre
 *    snaps the board flat onto a real surface if one is close (API usage from
 *    SurfacePlacement/.../SurfaceDetector.ts and SingleSurface.ts). Otherwise the
 *    board turns to face the user.
 * 4. The Place button confirms the first placement and fires onPlaced. The handle
 *    stays, so the board can be moved again at any time.
 */
@component
export class BoardPlacement extends BaseScriptComponent {
  @input
  board: ShadowBoard

  @input
  @hint("Material for the move handle (unlit, light colour).")
  handleMaterial: Material

  @input
  @hint("Start distance in front of the head, cm.")
  startDistance: number = 75

  @input
  @hint("Start height below eye level, cm.")
  startDrop: number = 28

  @input
  @hint("Snap to a surface hit within this distance of the board centre, cm.")
  maxSnapDistance: number = 35

  @input
  @hint("Lift above the surface to avoid z-fighting with the real-world mesh, cm.")
  surfaceLift: number = 0.3

  private camera: WorldCameraFinderProvider
  private hitSession: HitTestSession | null = null
  private manipulation: InteractableManipulation
  private placeButtonObject: SceneObject
  private placed = false

  private tweenFrom: {pos: vec3; rot: quat} | null = null
  private tweenTo: {pos: vec3; rot: quat} | null = null
  private tweenT = 0
  private readonly tweenDuration = 0.15

  private onPlacedEvent = new Event<void>()
  /** Fires once when the player confirms the first placement. */
  readonly onPlaced: PublicApi<void> = this.onPlacedEvent.publicApi()

  private onMovedEvent = new Event<void>()
  /** Fires every time the board settles after a move (snapped or floating). */
  readonly onMoved: PublicApi<void> = this.onMovedEvent.publicApi()

  get isPlaced(): boolean {
    return this.placed
  }

  onAwake(): void {
    if (this.board.isPinned) {
      // The board lives on the pop-up book's wall: no handle, no Place button, no snapping.
      this.placed = true
      return
    }
    this.camera = WorldCameraFinderProvider.getInstance()
    this.startHitSession()
    this.createHandle()
    this.createPlaceButton()
    this.createEvent("OnStartEvent").bind(() => this.onStart())
    this.createEvent("UpdateEvent").bind(() => this.updateTween())
  }

  private onStart(): void {
    this.placeInFrontOfUser()
    // IK event subscriptions must be bound in OnStart (specs-interaction-recipes init-order rule).
    this.manipulation.onManipulationEnd.add(() => this.trySnap())
  }

  private startHitSession(): void {
    try {
      const worldQuery = require("LensStudio:WorldQueryModule") as WorldQueryModule
      const options = HitTestSessionOptions.create()
      options.filter = true
      this.hitSession = worldQuery.createHitTestSessionWithOptions(options)
      this.hitSession.start()
    } catch (e) {
      print("[BoardPlacement] World Query unavailable, snapping disabled: " + e)
      this.hitSession = null
    }
  }

  private createHandle(): void {
    const handle = global.scene.createSceneObject("MoveHandle")
    handle.setParent(this.board.getSceneObject())
    const w = 18
    const h = 3
    handle.getTransform().setLocalPosition(new vec3(0, this.board.height / 2 + 3.5, 0.4))

    const visual = handle.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    const builder = createFlatBuilder()
    // Soft warm grey, semi-transparent: on an additive display white is glaring.
    const rect = roundedRect(w, h, h / 2, 0, new vec4(0.75, 0.68, 0.55, 0.7))
    replaceMesh(builder, rect.vertices, rect.indices)
    visual.mesh = builder.getMesh()
    if (this.handleMaterial) visual.mainMaterial = this.handleMaterial

    // Generous collider: hands are noisy, so the target is bigger than the visual.
    const collider = handle.createComponent("Physics.ColliderComponent") as ColliderComponent
    const box = Shape.createBoxShape()
    box.size = new vec3(w + 6, h + 5, 4)
    collider.fitVisual = false
    collider.shape = box

    handle.createComponent(Interactable.getTypeName())
    this.manipulation = handle.createComponent(InteractableManipulation.getTypeName()) as InteractableManipulation
    this.manipulation.setManipulateRoot(this.board.getTransform())
    this.manipulation.setCanRotate(false)
    this.manipulation.setCanScale(false)
  }

  private createPlaceButton(): void {
    const obj = global.scene.createSceneObject("PlaceButton")
    obj.setParent(this.board.getSceneObject())
    obj.getTransform().setLocalPosition(new vec3(0, -this.board.height / 2 - 5, 1))
    const button = obj.createComponent(RectangleButton.getTypeName()) as RectangleButton
    button.size = new vec3(16, 5, 1)
    button.initialize()

    const labelObject = global.scene.createSceneObject("Label")
    labelObject.setParent(obj)
    labelObject.getTransform().setLocalPosition(new vec3(0, 0, 0.65))
    const label = labelObject.createComponent("Component.Text") as Text
    label.text = "Place"
    label.size = 64
    label.textFill.color = new vec4(1, 1, 1, 1)
    label.horizontalAlignment = HorizontalAlignment.Center
    label.verticalAlignment = VerticalAlignment.Center
    label.depthTest = true

    this.placeButtonObject = obj
    this.createEvent("OnStartEvent").bind(() => {
      button.onTriggerUp.add(() => this.confirmPlacement())
    })
  }

  private confirmPlacement(): void {
    if (this.placed) return
    this.placed = true
    this.placeButtonObject.enabled = false
    print("[BoardPlacement] Board placed")
    this.onPlacedEvent.invoke()
  }

  private placeInFrontOfUser(): void {
    const head = this.camera.getWorldPosition()
    // In front of the camera is -forward (BaseWorldCameraProvider.getForwardPosition).
    const ahead = this.camera.back()
    const flat = new vec3(ahead.x, 0, ahead.z).normalize()
    const pos = head.add(flat.uniformScale(this.startDistance)).add(vec3.down().uniformScale(this.startDrop))
    const tr = this.board.getTransform()
    tr.setWorldPosition(pos)
    tr.setWorldRotation(this.facingUser(pos))
  }

  /** Rotation whose +Z faces the head and +Y is world up. */
  private facingUser(pos: vec3): quat {
    const toHead = this.camera.getWorldPosition().sub(pos).normalize()
    return quat.lookAt(toHead, vec3.up())
  }

  /** Rotation lying flat on a surface: +Z = surface normal, +Y away from the user (tables) or up (walls). */
  private onSurface(normal: vec3): quat {
    if (Math.abs(normal.y) > 0.7) {
      const ahead = this.camera.back()
      let away = ahead.sub(normal.uniformScale(ahead.dot(normal)))
      if (away.length < 0.01) away = vec3.forward()
      return quat.lookAt(normal, away.normalize())
    }
    return quat.lookAt(normal, vec3.up())
  }

  private trySnap(): void {
    const centre = this.board.center()
    if (!this.hitSession) {
      this.settle(centre, this.facingUser(centre))
      return
    }
    const head = this.camera.getWorldPosition()
    const dir = centre.sub(head).normalize()
    const rayStart = head.add(dir.uniformScale(10))
    const rayEnd = head.add(dir.uniformScale(300))
    try {
      this.hitSession.hitTest(rayStart, rayEnd, (hit) => {
        if (hit && hit.position.distance(centre) <= this.maxSnapDistance) {
          const n = hit.normal.normalize()
          this.settle(hit.position.add(n.uniformScale(this.surfaceLift)), this.onSurface(n))
        } else {
          this.settle(centre, this.facingUser(centre))
        }
      })
    } catch (e) {
      // hitTest throws on non-finite rays (SurfaceDetector.ts note).
      this.settle(centre, this.facingUser(centre))
    }
  }

  private settle(pos: vec3, rot: quat): void {
    const tr = this.board.getTransform()
    this.tweenFrom = {pos: tr.getWorldPosition(), rot: tr.getWorldRotation()}
    this.tweenTo = {pos, rot}
    this.tweenT = 0
  }

  private updateTween(): void {
    if (!this.tweenTo || !this.tweenFrom) return
    this.tweenT = Math.min(1, this.tweenT + getDeltaTime() / this.tweenDuration)
    const k = 1 - Math.pow(1 - this.tweenT, 3)
    const tr = this.board.getTransform()
    tr.setWorldPosition(vec3.lerp(this.tweenFrom.pos, this.tweenTo.pos, k))
    tr.setWorldRotation(quat.slerp(this.tweenFrom.rot, this.tweenTo.rot, k))
    if (this.tweenT >= 1) {
      this.tweenTo = null
      this.tweenFrom = null
      this.onMovedEvent.invoke()
    }
  }
}
