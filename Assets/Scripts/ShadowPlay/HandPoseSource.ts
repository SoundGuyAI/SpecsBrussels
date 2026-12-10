import {IK} from "InteractionKit.lspkg/IK"
import TrackedHand from "InteractionKit.lspkg/Providers/HandInputData/TrackedHand"
import {InteractorInputType} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
<<<<<<< HEAD
import {LAYOUT} from "../../PopUpBook/Scripts/PopUpBookSceneContracts"
=======
>>>>>>> origin/main
import {ShadowBoard} from "./ShadowBoard"

/**
 * HandPoseSource: gives 26 world-space joints per hand, from real hand tracking
 * or, in the editor, from the "Ghost Hands" stand-in.
 *
 * Joint order matches TrackedHand.points (InteractionKit 4.0.0,
 * Cache/TypeScript/Src/Packages/InteractionKit.lspkg/Providers/HandInputData/TrackedHand.ts,
 * setKeypointCollections): [wrist, thumb x5, index x5, middle x5, ring x5, pinky x5],
 * each finger = [toWrist, knuckle/base, mid, upper, tip].
 * Hand access pattern from
 * jam-kit/context/specs-samples/Industrial Sketch/Assets/Scripts/Input/HandTracker.ts.
 *
 * Ghost Hands exist because Preview's mouse can't make finger poses. They are
 * scripted flat hands hovering over the board, gently moving toward and away
 * from the lamp so the shadow scaling is visible. Real hands always win.
 */
export const JOINT_COUNT = 26
export const FINGER_STARTS = [1, 6, 11, 16, 21]
/** Palm outline: wrist, thumb base, index/middle/ring/pinky knuckles. */
export const PALM_LOOP = [0, 2, 7, 12, 17, 22]

/** Ghost-hand layout, hand-local cm: [side (toward thumb), forward (toward fingertips)]. */
const GHOST_LAYOUT: number[][] = [
  [0, 0], // wrist
  [1.6, 1.2], [2.8, 3.0], [3.9, 5.0], [4.8, 7.0], [5.4, 8.7], // thumb
  [1.2, 1.5], [2.3, 9.0], [2.5, 12.8], [2.6, 15.2], [2.7, 17.2], // index
  [0.2, 1.5], [0.4, 9.4], [0.4, 13.6], [0.4, 16.4], [0.4, 18.6], // middle
  [-0.8, 1.5], [-1.5, 9.0], [-1.7, 12.9], [-1.8, 15.3], [-1.9, 17.3], // ring
  [-1.6, 1.3], [-3.2, 8.2], [-3.6, 11.2], [-3.9, 13.2], [-4.1, 14.9] // pinky
]

@component
export class HandPoseSource extends BaseScriptComponent {
  @input
  board: ShadowBoard

  @input
  @hint("In the Lens Studio editor, use Ghost Hands when no real hand is tracked.")
  ghostHandsInEditor: boolean = true

  @input
  @hint("Force Ghost Hands everywhere, including on device (debug).")
  forceGhostHands: boolean = false

  @input
<<<<<<< HEAD
  @hint("Board pinned to the book's wall: where Ghost Hands rest above the book when the mouse isn't pointing, cm.")
  ghostRestHeight: number = 14
=======
  @hint("Board pinned to the book's wall: Ghost Hands float this far in front of your eyes, cm, and follow the mouse.")
  ghostReach: number = 45
>>>>>>> origin/main

  private hands: TrackedHand[] = []
  private camera: WorldCameraFinderProvider
  private ghostAnchor: vec3 | null = null
  private isEditor = false
  private ghostTime = 0

  onAwake(): void {
    this.hands = [IK.HandInputData.getHand("left"), IK.HandInputData.getHand("right")]
    this.isEditor = global.deviceInfoSystem.isEditor()
    this.camera = WorldCameraFinderProvider.getInstance()
    this.createEvent("UpdateEvent").bind(() => {
      this.ghostTime += getDeltaTime()
      if (this.board.isPinned) this.updateGhostAnchor()
    })
  }

  /**
<<<<<<< HEAD
   * Pinned mode: the Ghost Hands go where the Preview mouse pointer (IK mouse interactor ray) meets the
   * book's depth, i.e. over the book, so their shadows line up with the pop-up shadows.
   */
  private updateGhostAnchor(): void {
    const book = LAYOUT.bookPosition
    let target = new vec3(book.x, book.y + this.ghostRestHeight, book.z)
    try {
      const mouse = IK.InteractionManager.getInteractorsByType(InteractorInputType.Mouse)[0]
      const start = mouse ? mouse.startPoint : null
      const d = mouse ? mouse.direction : null
      if (start && d && d.z < -0.05) {
        const hit = start.add(d.uniformScale((book.z - start.z) / d.z))
        // Keep the hands over the book area (wrist just above the book surface at the lowest).
        target = new vec3(
          Math.max(-45, Math.min(45, hit.x)),
          Math.max(book.y + 6, Math.min(book.y + 40, hit.y)),
          book.z
        )
      }
    } catch (e) {
      // No mouse interactor (device): rest above the book.
    }
=======
   * Pinned mode: the Ghost Hands sit at arm's length in front of the eyes, where real hands would be,
   * and follow the Preview mouse pointer (IK mouse interactor ray) so you can steer the shadows.
   */
  private updateGhostAnchor(): void {
    const head = this.camera.getWorldPosition()
    // Camera transform +Z points behind the viewer; the view direction is -Z.
    let dir = this.camera.forward().uniformScale(-1)
    try {
      const mouse = IK.InteractionManager.getInteractorsByType(InteractorInputType.Mouse)[0]
      const d = mouse ? mouse.direction : null
      if (d && d.length > 0.001) dir = d.normalize()
    } catch (e) {
      // No mouse interactor (device): keep looking straight ahead.
    }
    const target = head.add(dir.uniformScale(this.ghostReach))
>>>>>>> origin/main
    if (!this.ghostAnchor) this.ghostAnchor = target
    const k = 1 - Math.exp(-12 * getDeltaTime())
    this.ghostAnchor = vec3.lerp(this.ghostAnchor, target, k)
  }

  /** True when this hand's shadow comes from the Ghost Hands stand-in. */
  isGhost(handIndex: number): boolean {
    if (this.forceGhostHands) return true
    return this.isEditor && this.ghostHandsInEditor && !this.hands[handIndex].isTracked()
  }

  /**
   * Fills `out` (length JOINT_COUNT) with world joint positions.
   * handIndex 0 = left, 1 = right. Returns false when there is no pose.
   */
  getJoints(handIndex: number, out: vec3[]): boolean {
    if (this.isGhost(handIndex)) {
      this.ghostPose(handIndex, out)
      return true
    }
    const hand = this.hands[handIndex]
    if (!hand.isTracked()) return false
    const points = hand.points
    for (let i = 0; i < JOINT_COUNT; i++) {
      out[i] = points[i].position
    }
    return true
  }

  private ghostPose(handIndex: number, out: vec3[]): void {
    const t = this.ghostTime
    const isRight = handIndex === 1
    const sign = isRight ? 1 : -1
    const n = this.board.normal()
    const right = this.board.right()
    const up = this.board.up()

    // Hover 3..13 cm above the board so the shadow visibly grows and softens.
    // Pinned to the book's wall: hover at arm's length in front of the eyes instead (follows the mouse).
    const pinned = this.board.isPinned && this.ghostAnchor !== null
<<<<<<< HEAD
    const height = pinned ? 0 : 8 + 5 * Math.sin(0.7 * t + (isRight ? 0 : 1.3))
    const spread = pinned ? 8 + 1 * Math.sin(0.45 * t) : 12 + 1.5 * Math.sin(0.45 * t)
=======
    const height = pinned ? 3 * Math.sin(0.7 * t + (isRight ? 0 : 1.3)) : 8 + 5 * Math.sin(0.7 * t + (isRight ? 0 : 1.3))
    const spread = pinned ? 6 + 1 * Math.sin(0.45 * t) : 12 + 1.5 * Math.sin(0.45 * t)
>>>>>>> origin/main
    const base = pinned ? this.ghostAnchor : this.board.center()
    const centre = base
      .add(n.uniformScale(height))
      .add(right.uniformScale(sign * spread))
      .add(up.uniformScale(-4))

    // Fingers point inward toward the middle (the "bridge" pose), with a slow sway.
    // Pinned: fingers mostly upright, like shadow puppets on a wall.
    const yaw = pinned ? sign * (0.45 + 0.15 * Math.sin(0.5 * t)) : sign * (1.15 + 0.2 * Math.sin(0.5 * t))
    const fwd = up.uniformScale(Math.cos(yaw)).add(right.uniformScale(-Math.sin(yaw)))
    // Palm down, seen from above: the right thumb is on the left (-X), the left thumb on the right.
    // fwd x n = board right when fingers point up the board.
    const side = fwd.cross(n).uniformScale(isRight ? -1 : 1)
    const curl = 0.5 + 0.5 * Math.sin(1.1 * t + handIndex)
    const wrist = centre.sub(fwd.uniformScale(9))

    for (let i = 0; i < JOINT_COUNT; i++) {
      const [s, f] = GHOST_LAYOUT[i]
      // Curl joints past the knuckles toward the palm (toward the board).
      const fingerIndex = i === 0 ? -1 : Math.floor((i - 1) / 5)
      const jointInFinger = i === 0 ? 0 : (i - 1) % 5
      const curlAmount = fingerIndex >= 1 && jointInFinger >= 2 ? curl * (jointInFinger - 1) * 1.2 : 0
      out[i] = wrist
        .add(side.uniformScale(s))
        .add(fwd.uniformScale(f - curlAmount * 0.8))
        .add(n.uniformScale(-curlAmount))
    }
  }
}
