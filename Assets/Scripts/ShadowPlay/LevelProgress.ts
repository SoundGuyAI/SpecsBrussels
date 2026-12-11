/**
 * LevelProgress: which pages have been solved and how quickly. The levels report here; StarPage shows the result.
 * On Specs a page with a level can't be turned on from until it has been solved (the Editor can go anywhere).
 */
import {setPageGate} from "../../PopUpBook/Scripts/PopUpBookRuntime"
import {SPREADS} from "../../PopUpBook/Scripts/PopUpBookSpreadData"
import {starsFor} from "./StarRules"

const solved: {[levelId: string]: boolean} = {}
/** Seconds of play on this visit to the page, every try added up. */
let playTime = 0
let stars = 0
/** Goes up each time a success page is due. */
let successes = 0

/** Call once at start: holds the book on each unsolved page. */
export function lockUnsolvedPages(): void {
  if (global.deviceInfoSystem.isEditor()) return
  setPageGate((spread) => {
    const id = SPREADS[spread] ? SPREADS[spread].levelId : undefined
    return !id || !!solved[id]
  })
}

/** The player has come to a level's page. */
export function startPage(): void {
  playTime = 0
}

export function addPlayTime(dt: number): void {
  playTime += dt
}

export function pageSolved(levelId: string): void {
  solved[levelId] = true
  stars = starsFor(levelId, playTime)
  print("[LevelProgress] " + levelId + " solved in " + playTime.toFixed(1) + " s: " + stars + " star(s).")
}

/** The level has finished celebrating: its success page takes over the screen (with `won` stars, if given). */
export function showSuccess(won?: number): void {
  if (won !== undefined) stars = won
  successes++
}

export function successCount(): number {
  return successes
}

export function starsWon(): number {
  return stars
}
