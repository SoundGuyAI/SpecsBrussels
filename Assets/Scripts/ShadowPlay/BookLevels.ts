/**
 * BookLevels: maps pop-up book spreads to Shadow Play levels.
 * Cover (0), the Cat story page (2) and The End (7) are not levels. Listens via PopUpBookRuntime.
 * Keep LEVEL_BY_SPREAD in sync with PopUpBookSpreadData.SPREADS.
 */
import {addSpreadListener, getSpreadIndex} from "../../PopUpBook/Scripts/PopUpBookRuntime"

const LEVEL_BY_SPREAD: (string | null)[] = [
  null, // Cover
  "bridge",
  "balloon",
  null, // Cat (story page)
  "umbrella",
  "catch",
  "puppet",
  "goal",
  null // The End
]

const NAME_BY_SPREAD: string[] = [
  "Cover",
  "Bridge",
  "Balloon",
  "Cat",
  "Umbrella",
  "Catch",
  "Puppet",
  "Goal",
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
