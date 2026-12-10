import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {ShadowBoard} from "./ShadowBoard"

/**
 * ShadowLamp: the virtual point light that casts hand shadows onto the board.
 *
 * Design (agreed with the team): the lamp depends on where the board is placed.
 * It sits on the line from the board back toward the player's head, a little
 * behind and below the head, so it is always behind the hands. It follows head
 * movement with smoothing, so shadows shift when the player moves.
 *
 * Camera access pattern: WorldCameraFinderProvider.getInstance()
 *   (Cache/TypeScript/Src/Packages/InteractionKit.lspkg/Providers/CameraProvider/BaseWorldCameraProvider.ts)
 */
@component
export class ShadowLamp extends BaseScriptComponent {
  @input
  board: ShadowBoard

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
