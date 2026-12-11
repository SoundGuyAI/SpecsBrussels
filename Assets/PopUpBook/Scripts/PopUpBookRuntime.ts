/**
 * PopUpBookRuntime: shared runtime state for the book (plain module, not a @component).
 * PopUpBookMain writes; ShadowBoard / LevelDirector read. Avoids cross-script method calls on
 * PopUpBookMain that Lensify currently fails to type under duplicate-asset import noise.
 */
export interface WallRect {
  width: number
  height: number
  centerY: number
}

export const bookRuntime = {
  wallRect: {width: 130, height: 64, centerY: 9} as WallRect,
  /** The spread the book has settled on (set once a turn finishes). */
  spreadIndex: 0,
  /** The spread showing right now: changes as a turning page passes half way. */
  openSpread: 0,
  /** The page can't be turned forward from spread `lockedSpread` (CoverHands: the hand pose comes first). */
  openLocked: false,
  /** The spread the lock holds (CoverHands: the How to play page). */
  lockedSpread: 0,
  /** The book has been asked to turn on from the locked spread by itself. */
  openRequested: false,
  spreadListeners: [] as ((spread: number) => void)[]
}

export function setWallRect(rect: WallRect): void {
  bookRuntime.wallRect = rect
}

export function getWallRect(): WallRect {
  return bookRuntime.wallRect
}

export function setSpreadIndex(spread: number): void {
  bookRuntime.spreadIndex = spread
  const listeners = bookRuntime.spreadListeners
  for (let i = 0; i < listeners.length; i++) listeners[i](spread)
}

export function getSpreadIndex(): number {
  return bookRuntime.spreadIndex
}

/** Locks (or unlocks) turning forward from `spread`. */
export function setOpenLocked(locked: boolean, spread: number = 0): void {
  bookRuntime.openLocked = locked
  bookRuntime.lockedSpread = spread
}

/** Turns on from the locked spread by itself (the turn controller does it as soon as it can). */
export function requestOpen(): void {
  bookRuntime.openLocked = false
  bookRuntime.openRequested = true
}

export function addSpreadListener(cb: (spread: number) => void): void {
  bookRuntime.spreadListeners.push(cb)
}

let pageGate: ((spread: number) => boolean) | null = null

/** Whether the player may turn forward from a spread (LevelProgress: not from an unsolved level). */
export function setPageGate(gate: (spread: number) => boolean): void {
  pageGate = gate
}

export function canTurnOnFrom(spread: number): boolean {
  return !pageGate || pageGate(spread)
}
