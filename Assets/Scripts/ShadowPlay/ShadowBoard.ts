import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {LAYOUT} from "../../PopUpBook/Scripts/PopUpBookSceneContracts"

/**
 * ShadowBoard: the fixed-size 2D play area ("window") that lies on a real surface.
 *
 * Pinned mode: with `pinToBookWall` on and `popUpBook` wired, the board takes the
 * pop-up book's wall panel size and sits just in front of it, so hand shadows and
 * gameplay play out on the book's wall. BoardPlacement and the light pool step aside.
 *
 * Board-local frame (cm, scale 1):
 *   +X = board right, +Y = board up (away from the player when on a table),
 *   +Z = out of the surface, toward the viewer. The play area spans
 *   x in [-width/2, width/2], y in [-height/2, height/2] on the z = 0 plane.
 *
 * Other ShadowPlay scripts use this as the single source of truth for board
 * geometry and world <-> board conversions.
 */
@component
export class ShadowBoard extends BaseScriptComponent {
  @input
  @hint("Play area width in cm (fixed by design).")
  width: number = 40

  @input
  @hint("Play area height in cm (fixed by design).")
  height: number = 26

  @input
  @hint("Pin the board onto the pop-up book's wall (size + position come from the book).")
  pinToBookWall: boolean = true

  @input
  @allowUndefined
  @hint("The PopUpBookMain whose wall this board pins to.")
  popUpBook: PopUpBookMain

  @input
  @hint("Distance in front of the wall panel, cm (avoids z-fighting).")
  wallOffset: number = 0.5

  private tr: Transform
  private pinned = false

  onAwake(): void {
    this.tr = this.getTransform()
<<<<<<< HEAD
    // PopUpBookMain sits lower in the hierarchy, so it isn't awake yet here: read its wall in OnStart.
    if (this.isPinned) this.createEvent("OnStartEvent").bind(() => this.pinToWall())
  }

  /**
   * True when the board follows the book's wall instead of being placed by the player.
   * Known from onAwake on (other scripts branch on it then); the wall size itself arrives in OnStart.
   */
  get isPinned(): boolean {
    return this.pinToBookWall && !!this.popUpBook
  }

  private pinToWall(): void {
    // Same rectangle PopUpBookMain builds the wall from (fits the display frame when Fit Wall To View is on).
    const rect = this.popUpBook.getWallRect()
    this.width = rect.width
    this.height = rect.height
    const centerY = rect.centerY
    this.tr.setWorldPosition(new vec3(0, centerY, LAYOUT.wallZ + this.wallOffset))
    this.tr.setWorldRotation(quat.quatIdentity())
    this.tr.setWorldScale(vec3.one())
    print("[ShadowBoard] Pinned to the pop-up book wall (" + this.width.toFixed(1) + " x " + this.height.toFixed(1) + " cm, centre y " + centerY.toFixed(1) + ")")
=======
    if (this.pinToBookWall && this.popUpBook) this.pinToWall()
  }

  /** True when the board follows the book's wall instead of being placed by the player. */
  get isPinned(): boolean {
    return this.pinned
  }

  private pinToWall(): void {
    const b = this.popUpBook
    // Same fallbacks PopUpBookMain uses when it builds the wall.
    this.width = b.wallWidth || 130
    this.height = b.wallHeight || 64
    const centerY = b.wallCenterY === undefined ? 9 : b.wallCenterY
    this.tr.setWorldPosition(new vec3(0, centerY, LAYOUT.wallZ + this.wallOffset))
    this.tr.setWorldRotation(quat.quatIdentity())
    this.tr.setWorldScale(vec3.one())
    this.pinned = true
    print("[ShadowBoard] Pinned to the pop-up book wall (" + this.width + " x " + this.height + " cm)")
>>>>>>> origin/main
  }

  get transform(): Transform {
    return this.tr
  }

  /** World-space centre of the play area. */
  center(): vec3 {
    return this.tr.getWorldPosition()
  }

  /** World-space surface normal (board +Z, toward the viewer). */
  normal(): vec3 {
    return this.tr.forward
  }

  /** World-space board right (+X). */
  right(): vec3 {
    return this.tr.right
  }

  /** World-space board up (+Y). */
  up(): vec3 {
    return this.tr.up
  }

  /** Converts a world point into board-local cm. */
  worldToLocal(p: vec3): vec3 {
    return this.tr.getInvertedWorldTransform().multiplyPoint(p)
  }

  /** Converts a board-local point into world space. */
  localToWorld(p: vec3): vec3 {
    return this.tr.getWorldTransform().multiplyPoint(p)
  }

  /** Clamps a board-local XY point to the play area. */
  clampToArea(x: number, y: number): vec2 {
    const hw = this.width * 0.5
    const hh = this.height * 0.5
    return new vec2(Math.max(-hw, Math.min(hw, x)), Math.max(-hh, Math.min(hh, y)))
  }
}
