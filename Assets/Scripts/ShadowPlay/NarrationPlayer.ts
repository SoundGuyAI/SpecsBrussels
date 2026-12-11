/**
 * NarrationPlayer: plays a chapter's line WAVs once, with skip / token invalidation.
 * Missing or empty tracks fall through immediately. Not a component — own one per host.
 */
import {NarrationLine} from "./NarrationLines"

export type NarrationLineHandler = (line: NarrationLine | null, index: number) => void

export class NarrationPlayer {
  private audio: AudioComponent
  private token = 0
  private index = 0
  private playing = false
  private lines: NarrationLine[] = []
  private tracks: (AudioTrackAsset | null | undefined)[] = []
  private onLine: NarrationLineHandler | null = null
  private onDone: (() => void) | null = null
  private fallbackLeft = 0

  constructor(parent: SceneObject, name: string = "NarrationVoice") {
    const o = global.scene.createSceneObject(name)
    o.setParent(parent)
    this.audio = o.createComponent("Component.AudioComponent") as AudioComponent
    // No sound in the Lens peaks above 35% of full loudness (the recordings peak at 100%).
    this.audio.volume = 0.35
  }

  /** Specs: set playback mode in OnStart, not onAwake. */
  prepare(): void {
    this.audio.playbackMode = Audio.PlaybackMode.LowPower
  }

  get isPlaying(): boolean {
    return this.playing
  }

  /**
   * Start a chapter. `tracks` are optional and matched by index to `lines`.
   * Empty/missing audio still advances using each line's durationMs.
   */
  play(
    lines: NarrationLine[],
    tracks: (AudioTrackAsset | null | undefined)[] | null | undefined,
    onLine: NarrationLineHandler,
    onDone: () => void
  ): void {
    this.stopInternal(false)
    this.lines = lines
    this.tracks = tracks || []
    this.onLine = onLine
    this.onDone = onDone
    this.index = 0
    this.playing = true
    this.token++
    if (!lines || lines.length === 0) {
      this.finish()
      return
    }
    this.playCurrent()
  }

  /** Skip the rest of the chapter and fire onDone once. */
  skip(): void {
    if (!this.playing) return
    this.stopInternal(true)
  }

  /** Cancel without firing onDone (page turn / destroy). */
  cancel(): void {
    this.stopInternal(false)
  }

  /** Call from the host UpdateEvent so duration fallbacks advance without audio. */
  tick(dt: number): void {
    if (!this.playing || this.fallbackLeft <= 0) return
    this.fallbackLeft -= dt
    if (this.fallbackLeft <= 0) this.advance()
  }

  private playCurrent(): void {
    if (!this.playing) return
    if (this.index >= this.lines.length) {
      this.finish()
      return
    }
    const line = this.lines[this.index]
    if (this.onLine) this.onLine(line, this.index)
    const track = this.tracks[this.index]
    const myToken = this.token
    this.fallbackLeft = 0

    if (track) {
      this.audio.audioTrack = track
      this.audio.setOnFinish((comp: AudioComponent) => {
        if (myToken !== this.token || !this.playing) return
        if (comp !== this.audio) return
        this.advance()
      })
      this.audio.play(1)
      // Safety net if setOnFinish is missed: duration from asset or line metadata.
      const dur = this.audio.duration > 0.05 ? this.audio.duration : line.durationMs / 1000
      this.fallbackLeft = dur + 0.15
    } else {
      this.fallbackLeft = Math.max(0.4, line.durationMs / 1000)
    }
  }

  private advance(): void {
    if (!this.playing) return
    this.index++
    this.playCurrent()
  }

  private finish(): void {
    const done = this.onDone
    this.stopInternal(false)
    if (done) done()
  }

  private stopInternal(fireDone: boolean): void {
    const done = fireDone ? this.onDone : null
    this.token++
    this.playing = false
    this.fallbackLeft = 0
    this.onLine = null
    this.onDone = null
    try {
      this.audio.setOnFinish(() => {})
      if (this.audio.isPlaying()) this.audio.stop(false)
    } catch (_e) {
      // Audio may not be ready yet.
    }
    if (done) done()
  }
}
