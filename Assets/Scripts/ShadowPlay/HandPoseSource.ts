import {IK} from "InteractionKit.lspkg/IK"
import TrackedHand from "InteractionKit.lspkg/Providers/HandInputData/TrackedHand"
import {InteractorInputType} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {LAYOUT, SHADOW} from "../../PopUpBook/Scripts/PopUpBookSceneContracts"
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
 *
 * Mouse hand (editor): hold the mouse button on the screen for a steady right hand pointing left,
 * seen side-on (palm down).
 * The shadow of its middle fingertip sits under the pointer; let go and the hand goes away.
 * While something asks for a two-hand pose (posedHands: the How to play page's hand outlines), the mouse raises both hands in that pose.
 */
export const JOINT_COUNT = 26
export const FINGER_STARTS = [1, 6, 11, 16, 21]
/** Palm outline: wrist, thumb base, index/middle/ring/pinky knuckles. */
export const PALM_LOOP = [0, 2, 7, 12, 17, 22]

/** An open hand, hand-local cm: [side (toward thumb), forward (toward fingertips)]. */
export const HAND_LAYOUT: number[][] = [
  [0, 0], // wrist
  [1.6, 1.2], [2.8, 3.0], [3.9, 5.0], [4.8, 7.0], [5.4, 8.7], // thumb
  // Fingers held together (side by side, touching), like a flat shadow-puppet hand.
  [1.2, 1.5], [2.1, 9.0], [2.0, 12.8], [1.95, 15.2], [1.9, 17.2], // index
  [0.2, 1.5], [0.1, 9.4], [0.1, 13.6], [0.1, 16.4], [0.1, 18.6], // middle
  [-0.8, 1.5], [-1.9, 9.0], [-1.8, 12.9], [-1.75, 15.3], [-1.7, 17.3], // ring
  [-1.6, 1.3], [-3.8, 8.2], [-3.6, 11.2], [-3.5, 13.2], [-3.4, 14.9] // pinky
]

/** Mouse hand, seen side-on: the same hand with the thumb tucked along under the index finger. */
const MOUSE_THUMB: number[][] = [[1.6, 1.2], [2.4, 3.0], [2.8, 5.0], [3.0, 7.0], [3.0, 8.7]]
const MOUSE_LAYOUT: number[][] = HAND_LAYOUT.map((p, i) => (i >= 1 && i <= 5 ? MOUSE_THUMB[i - 1] : p))
/** Height (cm) of each joint in a thumb / finger: the knuckles arch a little and the thumb hangs just below. */
const MOUSE_THUMB_LIFT = [-0.5, -1.0, -1.3, -1.3, -1.2]
const MOUSE_FINGER_LIFT = [0.2, 0.6, 0.4, 0.1, -0.2]
const MOUSE_LIFT: number[] = HAND_LAYOUT.map((_, i) =>
  i === 0 ? 0 : i <= 5 ? MOUSE_THUMB_LIFT[i - 1] : MOUSE_FINGER_LIFT[(i - 1) % 5]
)
const MIDDLE_TIP = 15
const MIDDLE_KNUCKLE = 12
const RIGHT_HAND = 1
/** How quickly the mouse hand catches up with the pointer (1/s). */
const MOUSE_FOLLOW = 25

@component
export class HandPoseSource extends BaseScriptComponent {
  @input
  board: ShadowBoard

  @input
  @hint("In the Lens Studio editor, use Ghost Hands when no real hand is tracked.")
  ghostHandsInEditor: boolean = true

  @input
  @hint("Debug: use Ghost Hands for untracked hands everywhere, including on device. Tracked hands always win.")
  forceGhostHands: boolean = false

  @input
  @hint("Editor only: show the Ghost Hands when the Preview starts. Press H in the Preview to show / hide them. Real tracked hands always show.")
  ghostHandsStartVisible: boolean = false

  @input
  @hint("Board pinned to the book's wall: where Ghost Hands rest above the book when the mouse isn't pointing, cm.")
  ghostRestHeight: number = 14

  /** The pose (world joints of the left and right hands) the mouse raises instead of its one hand, or null. */
  posedHands: vec3[][] | null = null

  private hands: TrackedHand[] = []
  private camera: WorldCameraFinderProvider
  private ghostAnchor: vec3 | null = null
  private isEditor = false
  private ghostTime = 0
  /** Editor: Ghost Hands shown right now (H toggles). Hidden by default so they don't get in the way. */
  private ghostShown = false
  /** Editor: the Ghost Hands are pinching (P toggles), to try out pinch interactions in the Preview. */
  private ghostPinch = false
  /** Editor: pointer position (0..1) while the mouse button is held on the screen, else null. */
  private mousePos: vec2 | null = null
  /** Editor: where the mouse hand's middle fingertip is (world), null while it is off. */
  private mouseTip: vec3 | null = null

  onAwake(): void {
    this.hands = [IK.HandInputData.getHand("left"), IK.HandInputData.getHand("right")]
    this.isEditor = global.deviceInfoSystem.isEditor()
    this.ghostShown = this.ghostHandsStartVisible
    if (this.isEditor && this.ghostHandsInEditor) {
      this.createEvent("KeyPressEvent").bind((e: KeyPressEvent) => {
        if (e.key === Keys.P) {
          this.ghostPinch = !this.ghostPinch
          print("[HandPoseSource] Ghost Hands " + (this.ghostPinch ? "pinching" : "open") + " (press P to toggle)")
          return
        }
        if (e.key !== Keys.H) return
        this.ghostShown = !this.ghostShown
        print("[HandPoseSource] Ghost Hands " + (this.ghostShown ? "shown" : "hidden") + " (press H to toggle)")
      })
      this.createEvent("TouchStartEvent").bind((e: TouchStartEvent) => {
        // Only presses on the screen turn the hand on: presses on the book still just turn its pages.
        if (!this.mouseOnBoard(e.getTouchPosition(), true)) return
        this.mousePos = e.getTouchPosition()
        this.updateMouseHand()
      })
      this.createEvent("TouchMoveEvent").bind((e: TouchMoveEvent) => {
        if (this.mousePos) this.mousePos = e.getTouchPosition()
      })
      this.createEvent("TouchEndEvent").bind(() => {
        this.mousePos = null
        this.mouseTip = null
      })
    }
    this.camera = WorldCameraFinderProvider.getInstance()
    this.createEvent("UpdateEvent").bind(() => {
      this.ghostTime += getDeltaTime()
      if (this.board.isPinned) this.updateGhostAnchor()
      if (this.mousePos) this.updateMouseHand()
    })
  }

  /** Where the pointer (0..1 on the Preview) meets the board, in world space; null if it misses. */
  private mouseOnBoard(pos: vec2, insideOnly: boolean): vec3 | null {
    const a = this.board.worldToLocal(this.camera.screenSpaceToWorldSpace(pos.x, pos.y, 1))
    const b = this.board.worldToLocal(this.camera.screenSpaceToWorldSpace(pos.x, pos.y, 100))
    const dz = b.z - a.z
    // The pointer must be in front of the board and aimed at it.
    if (a.z <= 0 || dz > -0.001) return null
    const hit = a.add(b.sub(a).uniformScale(-a.z / dz))
    const outside = Math.abs(hit.x) > this.board.width * 0.5 || Math.abs(hit.y) > this.board.height * 0.5
    if (insideOnly && outside) return null
    return this.board.localToWorld(hit)
  }

  /** Moves the mouse hand so its middle fingertip's shadow follows the pointer. */
  private updateMouseHand(): void {
    const hit = this.mousePos ? this.mouseOnBoard(this.mousePos, false) : null
    if (!hit) return
    let target: vec3
    if (this.board.isPinned) {
      // Undo the wall projection (ShadowRenderer.projectHandLikeBook) to find the spot over the book.
      const book = LAYOUT.bookPosition
      const k = SHADOW.factor * SHADOW.magnify
      target = new vec3(book.x + (hit.x - book.x) / k, book.y + (hit.y - LAYOUT.shadowBottomY) / k, book.z)
    } else {
      target = hit.add(this.board.normal().uniformScale(6))
    }
    if (!this.mouseTip) {
      this.mouseTip = target
      return
    }
    this.mouseTip = vec3.lerp(this.mouseTip, target, 1 - Math.exp(-MOUSE_FOLLOW * getDeltaTime()))
  }

  /** True when the mouse is holding up this hand (the right one, in the editor). */
  private isMouseHand(handIndex: number): boolean {
    return this.mouseTip !== null && (handIndex === RIGHT_HAND || this.posedHands !== null)
  }

  /** Right hand held level and side-on: pointing left, palm down, thumb side toward the player. */
  private mousePose(handIndex: number, out: vec3[]): void {
    if (this.posedHands) {
      // The pose, with the point between the two middle knuckles under the pointer.
      const [left, right] = this.posedHands
      const by = this.mouseTip.sub(left[MIDDLE_KNUCKLE].add(right[MIDDLE_KNUCKLE]).uniformScale(0.5))
      for (let i = 0; i < JOINT_COUNT; i++) out[i] = this.posedHands[handIndex][i].add(by)
      return
    }
    const fwd = this.board.right().uniformScale(-1)
    const side = this.board.normal()
    const up = this.board.up()
    const [tipSide, tipFwd] = MOUSE_LAYOUT[MIDDLE_TIP]
    for (let i = 0; i < JOINT_COUNT; i++) {
      const [s, f] = MOUSE_LAYOUT[i]
      out[i] = this.mouseTip
        .add(side.uniformScale(s - tipSide))
        .add(fwd.uniformScale(f - tipFwd))
        .add(up.uniformScale(MOUSE_LIFT[i] - MOUSE_LIFT[MIDDLE_TIP]))
    }
  }

  /**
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
    if (!this.ghostAnchor) this.ghostAnchor = target
    const k = 1 - Math.exp(-12 * getDeltaTime())
    this.ghostAnchor = vec3.lerp(this.ghostAnchor, target, k)
  }

  /** True when this hand's shadow comes from the Ghost Hands stand-in. */
  isGhost(handIndex: number): boolean {
    // A really tracked hand always casts its own shadow: never hidden, never replaced by a Ghost Hand
    // (the H toggle and Force Ghost Hands only affect untracked hands).
    if (this.hands[handIndex].isTracked()) return false
    if (this.isMouseHand(handIndex) || this.forceGhostHands) return true
    return this.isEditor && this.ghostHandsInEditor && this.ghostShown
  }

  /** Whether a hand is pinching (thumb and index together). Ghost Hands: toggled with P in the editor. */
  isPinching(handIndex: number): boolean {
    if (this.isGhost(handIndex)) return this.ghostPinch
    const hand = this.hands[handIndex]
    return hand.isTracked() && hand.isPinching()
  }

  /**
   * Fills `out` (length JOINT_COUNT) with world joint positions.
   * handIndex 0 = left, 1 = right. Returns false when there is no pose.
   */
  getJoints(handIndex: number, out: vec3[]): boolean {
    if (this.isGhost(handIndex)) {
      if (this.isMouseHand(handIndex)) this.mousePose(handIndex, out)
      else this.ghostPose(handIndex, out)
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
    const height = pinned ? 0 : 8 + 5 * Math.sin(0.7 * t + (isRight ? 0 : 1.3))
    const spread = pinned ? 8 + 1 * Math.sin(0.45 * t) : 12 + 1.5 * Math.sin(0.45 * t)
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
      const [s, f] = HAND_LAYOUT[i]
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
