/**
 * NOT USED on the book's wall any more: ShadowRenderer takes the page colours from PageLight.ts.
 *
 * PageLightTone: each book spread gives the lamp light its own subtle tone, and while a page turns the light
 * blends from one spread's tone to the next with the page itself (follows PopUpBookMain.getBookPosition, so it
 * tracks the hand mid-turn and settles with the page). The Cat page has a mauve, rainy light.
 * Attach anywhere; wire the ShadowRenderer and the PopUpBook.
 */
import {ShadowRenderer} from "./ShadowRenderer"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"

/** Per spread (same order as PopUpBookSpreadData.SPREADS): the light's target colour and how far toward it. */
const TONES: {color: vec3; amount: number}[] = [
  {color: new vec3(1, 1, 1), amount: 0}, // Cover: the plain lamp
  {color: new vec3(1, 1, 1), amount: 0}, // How to play: the plain lamp
  {color: new vec3(1.0, 0.9, 0.62), amount: 0.3}, // Bridge: warm daylight
  // Cat: mauve rain light. The lamp is warm yellow, so it takes most of the way to read as mauve, not peach.
  {color: new vec3(0.8, 0.6, 0.96), amount: 0.88},
  {color: new vec3(0.86, 0.92, 1.0), amount: 0.35}, // Balloon: soft sky
  {color: new vec3(1.0, 0.84, 0.66), amount: 0.3}, // Rock Rescue: warm earth
  // Bird: sky-blue cyan. Like the Cat's mauve, it takes most of the way to beat the lamp's warm yellow.
  {color: new vec3(0.55, 0.88, 1.0), amount: 0.85},
  {color: new vec3(1, 1, 1), amount: 0} // The End: the plain lamp
]

@component
export class PageLightTone extends BaseScriptComponent {
  @input shadows: ShadowRenderer

  @input
  @allowUndefined
  @hint("The pop-up book whose page position drives the tone. Empty = the plain lamp.")
  popUpBook: PopUpBookMain

  @input
  @hint("Overall strength of the page tones (0 = off, 1 = as designed, more = stronger).")
  strength: number = 1

  @input
  @hint("Testing: hold the light at this spread's tone (3 = Cat). -1 = follow the book.")
  previewSpread: number = -1

  onAwake(): void {
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private tick(): void {
    if (!this.shadows || (!this.popUpBook && this.previewSpread < 0)) return
    const lamp = this.shadows.lampColor
    const at = this.previewSpread >= 0 ? this.previewSpread : (this.popUpBook ? this.popUpBook.getBookPosition() : 0)
    const pos = Math.max(0, Math.min(TONES.length - 1, at))
    const i = Math.min(TONES.length - 2, Math.floor(pos))
    const f = pos - i
    // Ease, so the colour change gathers pace mid-turn rather than starting abruptly.
    const t = f * f * (3 - 2 * f)
    const a = this.toned(lamp, i)
    const b = this.toned(lamp, i + 1)
    const c = new vec3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)
    this.shadows.setLightTone(c, 1)
  }

  /** The lamp colour as spread k tints it. */
  private toned(lamp: vec3, k: number): vec3 {
    const tone = TONES[k]
    const s = Math.max(0, Math.min(1, tone.amount * Math.max(0, this.strength)))
    return new vec3(
      lamp.x + (tone.color.x - lamp.x) * s,
      lamp.y + (tone.color.y - lamp.y) * s,
      lamp.z + (tone.color.z - lamp.z) * s
    )
  }
}
