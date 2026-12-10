/**
 * PopUpBookAudioController: page-turn / pop-up / zoom SFX and the music bed.
 * Every audio asset is OPTIONAL; a missing asset is silently skipped (SFX/music were not generated).
 * @inputs: none (configured through init()).
 */
@component
export class PopUpBookAudioController extends BaseScriptComponent {
  private pageTurn: AudioComponent | null = null
  private popUp: AudioComponent | null = null
  private zoom: AudioComponent | null = null
  private music: AudioComponent | null = null

  private make(name: string, track: AudioTrackAsset | null | undefined, volume: number): AudioComponent | null {
    if (!track) return null
    const o = global.scene.createSceneObject(name)
    o.setParent(this.getSceneObject())
    const a = o.createComponent("Component.AudioComponent") as AudioComponent
    a.audioTrack = track
    a.volume = volume
    return a
  }

  init(
    pageTurn: AudioTrackAsset | null | undefined, popUp: AudioTrackAsset | null | undefined,
    zoom: AudioTrackAsset | null | undefined, music: AudioTrackAsset | null | undefined, musicVolume: number
  ): void {
    // Fall back to GeneratedSFX when Inspector slots are empty (import WAVs first).
    const page = pageTurn || (requireAsset("../../GeneratedSFX/page_turn.wav") as AudioTrackAsset)
    const rise = popUp || (requireAsset("../../GeneratedSFX/pop_up.wav") as AudioTrackAsset)
    this.pageTurn = this.make("PageTurnSfx", page, 1)
    // Book cues are kept subtle, under the game.
    this.popUp = this.make("PopUpRiseSfx", rise, 0.35)
    this.zoom = this.make("CardZoomSfx", zoom, 0.35)
    this.music = this.make("Music", music, musicVolume)
    if (this.pageTurn) this.pageTurn.playbackMode = Audio.PlaybackMode.LowLatency
    if (this.popUp) this.popUp.playbackMode = Audio.PlaybackMode.LowLatency
    if (this.zoom) this.zoom.playbackMode = Audio.PlaybackMode.LowLatency
    if (this.music) {
      this.music.playbackMode = Audio.PlaybackMode.LowPower
      this.music.play(-1)
    }
  }

  playPageTurn(): void {
    if (this.pageTurn) this.pageTurn.play(1)
  }

  playPopUp(): void {
    if (this.popUp) this.popUp.play(1)
  }

  playZoom(): void {
    if (this.zoom) this.zoom.play(1)
  }
}
