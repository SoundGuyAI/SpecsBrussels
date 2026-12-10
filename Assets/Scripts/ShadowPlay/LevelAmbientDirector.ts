/**
 * LevelAmbientDirector: listens to BookLevels and drives ShadowPlaySfxBank ambients.
 * Attach next to BookLevels + ShadowPlaySfxBank. Optional cat purr after umbrella settle time.
 */
import {BookLevels, LevelState} from "./BookLevels"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"

@component
export class LevelAmbientDirector extends BaseScriptComponent {
  @input bookLevels: BookLevels
  @input sfx: ShadowPlaySfxBank

  @input
  @hint("Seconds after Umbrella starts before soft cat purr (0 = off until scripted).")
  umbrellaPurrDelay: number = 8

  private purrAt = -1

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.bind())
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private bind(): void {
    if (!this.bookLevels || !this.sfx) {
      print("[LevelAmbientDirector] Missing BookLevels or ShadowPlaySfxBank.")
      return
    }
    this.apply(this.bookLevels.getActive())
    this.bookLevels.addLevelListener((state) => this.apply(state))
  }

  private apply(state: LevelState): void {
    this.sfx.setLevel(state.levelId)
    this.purrAt = -1
    // Umbrella / cat shelter: rain bed, then soft purr after a settle delay.
    if (state.levelId === "umbrella" && this.umbrellaPurrDelay > 0) {
      this.purrAt = getTime() + this.umbrellaPurrDelay
    }
  }

  private tick(): void {
    if (this.purrAt < 0) return
    if (getTime() < this.purrAt) return
    this.purrAt = -1
    this.sfx.playCatPurr()
  }
}
