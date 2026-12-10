/**
 * IntroNarrationLevel: the short prologue, played when the book is first opened onto its first page,
 * before the lorry level there starts (BridgeLevel waits for it: see isBusy).
 * Three lines (PROLOGUE_PICK) with the window and flood pictures on the wall and subtitles under them.
 * Plays once per session; turning away cancels it cleanly (and it plays again on return if unfinished).
 */
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {PROLOGUE_LINES} from "./NarrationLines"
import {IntroStoryPictures} from "./IntroStoryPictures"
import {NarrationLine} from "./NarrationLines"
import {NarrationPlayer} from "./NarrationPlayer"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowSubtitleBoard} from "./ShadowSubtitleBoard"

/** Prologue lines used, by index into PROLOGUE_LINES: the lamp, foggy nights, "That was the day...". */
const PROLOGUE_PICK = [0, 1, 5]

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
  @allowUndefined
  @hint("Prologue illustrations in order: window, flooded road, cat in the rain, hands and lorry. Shown on the wall in time with the voice.")
  storyTextures: Texture[]

  @input
  @allowUndefined
  @hint("Unlit alpha-blended textured material for the illustrations (PopUpBookBase). Empty = no pictures, subtitles only.")
  pictureMaterial: Material

  @input
  @hint("Spread the prologue plays on: 1 = the first page when the book is opened (the lorry level's page).")
  coverPage: number = 1

  @input
  @hint("If true, a second visit to Cover does not replay the prologue.")
  playOncePerSession: boolean = true

  private player: NarrationPlayer
  private pictures: IntroStoryPictures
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
    this.pictures = new IntroStoryPictures(
      this.board,
      this.pictureMaterial,
      this.subtitles ? this.subtitles.shadowMaterial : null,
      this.storyTextures
    )
    this.createEvent("UpdateEvent").bind(() => this.tick())
    print("[IntroNarrationLevel] Ready - prologue plays when the book opens, before the lorry")
  }

  /** Skip remaining prologue lines (also clears subtitles and releases the gate). */
  skip(): void {
    if (this.player && this.player.isPlaying) this.player.skip()
    if (this.pictures) this.pictures.clear()
  }

  /** True while the prologue is playing or its last picture is fading: the level on this page waits. */
  get isBusy(): boolean {
    if (!this.player) return false
    if (this.player.isPlaying) return true
    // On its page and not yet played: about to start this frame.
    return this.isOnCover() && !this.finished
  }

  private isOnCover(): boolean {
    // No book: off (never on every page).
    if (!this.popUpBook) return false
    return this.popUpBook.getSpreadIndex() === this.coverPage
  }

  private tick(): void {
    if (!this.player) return
    const dt = Math.min(0.05, getDeltaTime())
    this.player.tick(dt)
    this.pictures.update(dt)

    const onCover = this.isOnCover()
    if (!onCover) {
      if (this.active) {
        this.active = false
        this.player.cancel()
        this.pictures.clear()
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
    print("[IntroNarrationLevel] Prologue")
    const lines: NarrationLine[] = []
    const tracks: AudioTrackAsset[] = []
    for (const i of PROLOGUE_PICK) {
      lines.push(PROLOGUE_LINES[i])
      tracks.push(this.prologueTracks && this.prologueTracks.length > i ? this.prologueTracks[i] : null)
    }
    this.player.play(
      lines,
      tracks,
      (line, index) => {
        if (this.subtitles) this.subtitles.setText(line ? line.text : "")
        if (line) this.pictures.showLine(PROLOGUE_PICK[index])
      },
      () => {
        this.finished = true
        this.pictures.finish()
        if (this.subtitles) this.subtitles.clear()
        print("[IntroNarrationLevel] Prologue done")
      }
    )
  }
}
