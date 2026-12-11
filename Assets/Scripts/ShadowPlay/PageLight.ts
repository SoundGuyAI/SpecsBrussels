/**
 * PageLight: the colour of the lamp on each page of the book. ShadowRenderer lights the wall with it all the time
 * (the levels only add shadows), and everything else follows the same light: shadows, the lantern behind the player
 * and its beam.
 */
import {SPREADS} from "../../PopUpBook/Scripts/PopUpBookSpreadData"

/** By spread name (PopUpBookSpreadData.SPREADS), so moving pages about keeps their colours. */
const COLORS: {[spread: string]: vec3} = {
  Cover: new vec3(1.0, 0.88, 0.5), // the warm lamp
  "How to play": new vec3(1.0, 0.8, 0.64), // peach
  Bridge: new vec3(1.0, 0.93, 0.66), // pale morning gold
  Cat: new vec3(0.82, 0.63, 0.9), // mauve rain
  Balloon: new vec3(0.76, 0.94, 0.7), // meadow green
  "Rock Rescue": new vec3(1.0, 0.73, 0.56), // terracotta dusk
  Bird: new vec3(0.62, 0.88, 0.93), // sky blue
  "The End": new vec3(1.0, 0.76, 0.78) // rose
}
const PLAIN = COLORS.Cover

/**
 * The light with the book at `position` (PopUpBookMain.getBookPosition: 2.25 = the page from spread 2 to 3 is a
 * quarter of the way over). Straight from one page's colour to the next with the turn, so it follows the hand both ways.
 */
export function pageLight(position: number): vec3 {
  const p = Math.max(0, Math.min(SPREADS.length - 1, position))
  const i = Math.min(SPREADS.length - 2, Math.floor(p))
  return vec3.lerp(COLORS[SPREADS[i].name] || PLAIN, COLORS[SPREADS[i + 1].name] || PLAIN, p - i)
}
