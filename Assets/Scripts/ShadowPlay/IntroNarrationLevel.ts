/**
 * IntroNarrationLevel: prologue chapter that runs on the Cover spread, before the lorry (Bridge).
 * Plays line-by-line narration with floating subtitle shadows on the board. Hands stay live.
 * Plays once per story entry; page-turn / leave Cover cancels cleanly.
 */
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {PROLOGUE_LINES} from "./NarrationLines"
import {NarrationPlayer} from "./NarrationPlayer"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowSubtitleBoard} from "./ShadowSubtitleBoard"

@component
export class IntroNarrationLevel extends BaseScriptComponent {
  @input board: ShadowBoard

  @input
  @allowUndefined
  @hint("Pop-up book. Intro runs while the Cover (spread 0) is open.")
  popUpBook: PopUpBookMain

  @input
  @hint("Floating shadow subtitle board (same Min-blend material as hand shadows).")
  subtitles: ShadowSubtitleBoard

  @input
  @allowUndefined
  @hint("Prologue line WAVs in order (prologue-01 .. prologue-08). Empty = timed text only.")
  prologueTracks: AudioTrackAsset[]

  @input
  @hint("Cover spread index (0).")
  coverPage: number = 0

  @input
  @hint("If true, a second visit to Cover does not replay the prologue.")
  playOncePerSession: boolean = true

  private player: NarrationPlayer
  private started = false
  private finished = false
  private active = false

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    if (!this.board) {
      print("[IntroNarrationLevel] Missing board")
      return
    }
    this.player = new NarrationPlayer(this.getSceneObject(), "PrologueVoice")
    this.player.prepare()
    this.createEvent("UpdateEvent").bind(() => this.tick())
    print("[IntroNarrationLevel] Ready — prologue plays on Cover before Bridge/lorry")
  }

  /** Skip remaining prologue lines (also clears subtitles and releases the gate). */
  skip(): void {
    if (this.player && this.player.isPlaying) this.player.skip()
  }

  private isOnCover(): boolean {
    if (!this.popUpBook) return true
    return this.popUpBook.getSpreadIndex() === this.coverPage
  }

  private tick(): void {
    if (!this.player) return
    const dt = Math.min(0.05, getDeltaTime())
    this.player.tick(dt)

    const onCover = this.isOnCover()
    if (!onCover) {
      if (this.active) {
        this.active = false
        this.player.cancel()
        if (this.subtitles) this.subtitles.clear()
      }
      return
    }

    if (!this.active) {
      this.active = true
      if (this.finished && this.playOncePerSession) return
      if (this.started && this.player.isPlaying) return
      this.beginPrologue()
    }
  }

  private beginPrologue(): void {
    this.started = true
    print("[IntroNarrationLevel] Prologue — lend me your hands")
    this.player.play(
      PROLOGUE_LINES,
      this.prologueTracks,
      (line) => {
        if (this.subtitles) this.subtitles.setText(line ? line.text : "")
      },
      () => {
        this.finished = true
        if (this.subtitles) this.subtitles.clear()
        print("[IntroNarrationLevel] Prologue done — turn to Bridge for the lorry")
      }
    )
  }
}
