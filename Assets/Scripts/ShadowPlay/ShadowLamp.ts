import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {ShadowBoard} from "./ShadowBoard"

/**
 * ShadowLamp: the virtual point light that casts hand shadows onto the board.
 *
 * By default the lamp is fixed to the board: straight out in front of its centre
 * (Lamp Distance), a little below (Lamp Height). It never drifts, so the light on
 * the screen stays still and the light pool never has to be recomputed.
 * Follow Head brings back the old behaviour: on the line from the board back toward
 * the player's head, a little behind and below the head, following with smoothing.
 *
 * Camera access pattern: WorldCameraFinderProvider.getInstance()
 *   (Cache/TypeScript/Src/Packages/InteractionKit.lspkg/Providers/CameraProvider/BaseWorldCameraProvider.ts)
 */
@component
export class ShadowLamp extends BaseScriptComponent {
  @input
  board: ShadowBoard

  @input
  @hint("Off (default): the lamp is fixed in front of the board and never moves. On: it follows the player's head.")
  followHead: boolean = false

  @input
  @hint("Fixed lamp: distance straight out in front of the board's centre, cm.")
  lampDistance: number = 120

  @input
  @hint("Fixed lamp: height relative to the board's centre, cm (negative = below).")
  lampHeight: number = -20

  @input
  @hint("How far behind the head (away from the board) the lamp sits, cm.")
  backOffset: number = 15

  @input
  @hint("How far below the head the lamp sits, cm. Lower = shadows fall further up the board.")
  downOffset: number = 10

  @input
  @hint("Follow speed (1/s). Higher = snappier, lower = calmer shadows.")
  followSpeed: number = 6

  @input
  @hint("Physical size of the lamp bulb in cm. Bigger = softer penumbra.")
  bulbSize: number = 4

  private lampPos: vec3 = vec3.zero()
  private initialized = false
  private camera: WorldCameraFinderProvider

  onAwake(): void {
    this.camera = WorldCameraFinderProvider.getInstance()
    this.createEvent("UpdateEvent").bind(() => this.update())
  }

  /** Current smoothed lamp position in world space. */
  get position(): vec3 {
    return this.lampPos
  }

  private target(): vec3 {
    const head = this.camera.getWorldPosition()
    const awayFromBoard = head.sub(this.board.center()).normalize()
    return head.add(awayFromBoard.uniformScale(this.backOffset)).add(vec3.down().uniformScale(this.downOffset))
  }

  private update(): void {
    if (!this.followHead) {
      // Fixed to the board (constant in board space: the light never drifts).
      this.lampPos = this.board.localToWorld(new vec3(0, this.lampHeight, this.lampDistance))
      this.initialized = true
      return
    }
    const t = this.target()
    if (!this.initialized) {
      this.lampPos = t
      this.initialized = true
      return
    }
    const k = 1 - Math.exp(-getDeltaTime() * this.followSpeed)
    this.lampPos = vec3.lerp(this.lampPos, t, k)
  }
}
