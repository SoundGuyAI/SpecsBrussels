/**
 * ShadowBoard: the fixed-size 2D play area ("window") that lies on a real surface.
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

  private tr: Transform

  onAwake(): void {
    this.tr = this.getTransform()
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
