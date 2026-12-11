/**
 * BookLevels: maps pop-up book spreads to Shadow Play levels.
 * Page order: 2 Truck (bridge), 3 Cat, 4 Balloon, 5 Rock Rescue, 6 Bird. Cover (0), How to play (1) and The End (7)
 * are not levels. Listens via PopUpBookRuntime.
 * Keep LEVEL_BY_SPREAD in sync with PopUpBookSpreadData.SPREADS.
 */
import {addSpreadListener, getSpreadIndex} from "../../PopUpBook/Scripts/PopUpBookRuntime"

const LEVEL_BY_SPREAD: (string | null)[] = [
  null, // Cover
  null, // How to play
  "bridge",
  "cat",
  "balloon",
  "rock",
  "bird",
  null // The End
]

/** The level on a spread, or null. */
export function levelAt(spread: number): string | null {
  return LEVEL_BY_SPREAD[spread] || null
}

const NAME_BY_SPREAD: string[] = [
  "Cover",
  "How to play",
  "Bridge",
  "Cat",
  "Balloon",
  "Rock Rescue",
  "Bird",
  "The End"
]

export interface LevelState {
  spreadIndex: number
  levelId: string | null
  name: string
  isLevel: boolean
}

@component
export class BookLevels extends BaseScriptComponent {
  private active: LevelState = {
    spreadIndex: 0,
    levelId: null,
    name: "Cover",
    isLevel: false
  }

  private listeners: ((state: LevelState) => void)[] = []

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.bindBook())
  }

  getActive(): LevelState {
    return this.active
  }

  get isPlayingLevel(): boolean {
    return this.active.isLevel
  }

  addLevelListener(cb: (state: LevelState) => void): void {
    this.listeners.push(cb)
  }

  private bindBook(): void {
    this.applySpread(getSpreadIndex())
    addSpreadListener((spread) => this.applySpread(spread))
  }

  private applySpread(spreadIndex: number): void {
    const i = Math.max(0, Math.min(LEVEL_BY_SPREAD.length - 1, spreadIndex))
    const levelId = LEVEL_BY_SPREAD[i]
    const next: LevelState = {
      spreadIndex: i,
      levelId: levelId,
      name: NAME_BY_SPREAD[i],
      isLevel: levelId !== null
    }
    this.active = next
    if (next.isLevel) {
      print("[BookLevels] Level active: " + next.levelId + " (" + next.name + ")")
    } else {
      print("[BookLevels] Book spread: " + next.name)
    }
    for (let n = 0; n < this.listeners.length; n++) this.listeners[n](next)
  }
}
