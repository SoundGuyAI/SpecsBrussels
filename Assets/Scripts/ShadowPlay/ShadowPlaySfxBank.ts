/**
 * ShadowPlaySfxBank: level SFX + ambient beds for Bridge, Umbrella/cat, and book cues.
 * Tracks are optional @inputs (wired in the Inspector after WAV import). Missing tracks are skipped.
 */
@component
export class ShadowPlaySfxBank extends BaseScriptComponent {
  @input
  @allowUndefined
  @hint("Lorry engine loop (CC0 kit: Environmental/lorry_idle.wav).")
  lorryIdle: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Rough sea wash under the bridge.")
  seaWash: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Quiet outdoor breeze bed (CC0 kit: grass_breeze).")
  grassBreeze: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Soft lamp hum under the theatre.")
  lampHum: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Splash when the lorry hits the sea.")
  splash: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Short success fanfare.")
  success: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Countdown tick (3-2-1).")
  countdownTick: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Rain bed for Umbrella / cat shelter.")
  rain: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Cat purr payoff (CC0 kit: cat_purr).")
  catPurr: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Optional page-turn for the pop-up book.")
  pageTurn: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Optional pop-up rise cue.")
  popUp: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Balloon pop one-shot (CC0 LilMati Pop 01). Pitched copies balloon_pop_low / _high load from GeneratedSFX.")
  balloonPop: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Soft fail thud (gift escapes, etc.).")
  failThud: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Electric strike (lightning hits the cat). Defaults to GeneratedSFX/electric_zap.wav.")
  electricZap: AudioTrackAsset

  @input
  @hint("Master volume for ambient beds (0–1).")
  ambientVolume: number = 0.2

  @input
  @hint("Volume for the lorry engine loop.")
  lorryVolume: number = 0.3

  @input
  @hint("Volume for one-shot SFX (kept modest so book/UI cues stay soft).")
  sfxVolume: number = 0.45

  private root: SceneObject
  private lorry: AudioComponent | null = null
  private sea: AudioComponent | null = null
  private breeze: AudioComponent | null = null
  private lamp: AudioComponent | null = null
  private rainLoop: AudioComponent | null = null
  private purr: AudioComponent | null = null
  private splashOne: AudioComponent | null = null
  private successOne: AudioComponent | null = null
  private tickOne: AudioComponent | null = null
  private pageOne: AudioComponent | null = null
  private popOne: AudioComponent | null = null
  /** Balloon pops at a few pitches (Lens audio has no pitch control, so each is its own pre-pitched file). */
  private balloonPops: (AudioComponent | null)[] = []
  private failOne: AudioComponent | null = null
  private zapOne: AudioComponent | null = null
  private wingOne: AudioComponent | null = null
  private birdsLoop: AudioComponent | null = null
  private successBase = 0

  private lastTickDigit = -1
  private activeLevel: string | null = null

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    this.root = global.scene.createSceneObject("ShadowPlaySfx")
    this.root.setParent(this.getSceneObject())

    this.lorry = this.make("LorryIdle", this.lorryIdle, this.lorryVolume, true)
    this.sea = this.make("SeaWash", this.seaWash, this.ambientVolume * 0.9, true)
    this.breeze = this.make("GrassBreeze", this.grassBreeze, this.ambientVolume * 0.7, true)
    this.lamp = this.make("LampHum", this.lampHum, this.ambientVolume * 0.45, true)
    this.rainLoop = this.make("Rain", this.rain, this.ambientVolume * 0.8, true)
    this.purr = this.make("CatPurr", this.catPurr, this.sfxVolume * 0.9, true) // a soft purr (the file is quiet)
    this.splashOne = this.make("Splash", this.splash, this.sfxVolume * 0.8, false)
    this.successBase = this.sfxVolume * 0.175 // a quarter of before
    this.successOne = this.make("Success", this.success, this.successBase, false)
    this.tickOne = this.make("CountdownTick", this.countdownTick, this.sfxVolume * 0.55, false)
    this.pageOne = this.make("PageTurn", this.pageTurn, this.sfxVolume * 0.75, false)
    this.popOne = this.make("PopUp", this.popUp, this.sfxVolume * 0.65, false)
    const popVol = this.sfxVolume * 0.8
    this.balloonPops = [
      this.make("BalloonPopLow", requireAsset("../../GeneratedSFX/balloon_pop_low.wav") as AudioTrackAsset, popVol, false),
      this.make("BalloonPop", this.balloonPop, popVol, false),
      this.make("BalloonPopHigh", requireAsset("../../GeneratedSFX/balloon_pop_high.wav") as AudioTrackAsset, popVol, false)
    ]
    this.failOne = this.make("FailThud", this.failThud, this.sfxVolume * 0.65, false)
    const zap = this.electricZap || (requireAsset("../../GeneratedSFX/electric_zap.wav") as AudioTrackAsset)
    this.zapOne = this.make("ElectricZap", zap, this.sfxVolume * 0.9, false)
    // Bird level: a wing flap when the hawk swoops / hits a hand, and quiet birdsong behind it.
    this.wingOne = this.make("WingFlap", requireAsset("../../GeneratedSFX/wing_flap.wav") as AudioTrackAsset, this.sfxVolume * 0.8, false)
    this.birdsLoop = this.make("QuietBirds", requireAsset("../../GeneratedSFX/quiet_birds.wav") as AudioTrackAsset, this.ambientVolume * 0.9, true)

    // Soft lamp hum is always on while the bank is enabled.
    this.loop(this.lamp)
  }

  private make(
    name: string,
    track: AudioTrackAsset | null | undefined,
    volume: number,
    lowPower: boolean
  ): AudioComponent | null {
    if (!track) return null
    const o = global.scene.createSceneObject(name)
    o.setParent(this.root)
    const a = o.createComponent("Component.AudioComponent") as AudioComponent
    a.audioTrack = track
    a.volume = volume
    a.playbackMode = lowPower ? Audio.PlaybackMode.LowPower : Audio.PlaybackMode.LowLatency
    return a
  }

  private loop(a: AudioComponent | null): void {
    if (!a) return
    if (!a.isPlaying()) a.play(-1)
  }

  private stop(a: AudioComponent | null): void {
    if (!a) return
    if (a.isPlaying()) a.stop(false)
  }

  private oneshot(a: AudioComponent | null): void {
    if (!a) return
    a.play(1)
  }

  /** BookLevels / director: switch ambient beds by level id. */
  setLevel(levelId: string | null): void {
    if (this.activeLevel === levelId) return
    this.activeLevel = levelId
    this.stopBridgeAmbient()
    this.stopUmbrellaAmbient()
    this.stopLorryEngine()
    this.stopBirdAmbient()
    if (levelId === "bridge") {
      this.startBridgeAmbient()
    } else if (levelId === "umbrella" || levelId === "cat") {
      this.startUmbrellaAmbient()
    } else if (levelId === "balloon") {
      this.startBalloonAmbient()
    } else if (levelId === "bird") {
      this.startBirdAmbient()
    }
  }

  startBalloonAmbient(): void {
    this.loop(this.breeze)
    this.loop(this.lamp)
  }

  startBridgeAmbient(): void {
    this.loop(this.sea)
    this.loop(this.breeze)
    this.loop(this.lamp)
  }

  stopBridgeAmbient(): void {
    this.stop(this.sea)
    this.stop(this.breeze)
  }

  startUmbrellaAmbient(): void {
    this.loop(this.rainLoop)
    this.loop(this.breeze)
    this.loop(this.lamp)
  }

  stopUmbrellaAmbient(): void {
    this.stop(this.rainLoop)
    this.stop(this.breeze)
    this.stop(this.purr)
  }

  /** Soft cat purr — call on umbrella success / dry cat payoff. */
  playCatPurr(): void {
    this.loop(this.purr)
  }

  stopCatPurr(): void {
    this.stop(this.purr)
  }

  startLorryEngine(): void {
    this.loop(this.lorry)
  }

  stopLorryEngine(): void {
    this.stop(this.lorry)
  }

  playSplash(): void {
    this.stopLorryEngine()
    this.oneshot(this.splashOne)
  }

  /** Success chime; `scale` makes it quieter for one level (1 = the bank's level). */
  playSuccess(scale: number = 1): void {
    this.stopLorryEngine()
    if (this.successOne) this.successOne.volume = this.successBase * Math.max(0, scale)
    this.oneshot(this.successOne)
  }

  /** Bird level: quiet birdsong and a breeze. */
  startBirdAmbient(): void {
    this.loop(this.birdsLoop)
    this.loop(this.breeze)
  }

  stopBirdAmbient(): void {
    this.stop(this.birdsLoop)
    this.stop(this.breeze)
  }

  /** Bird level: the hawk's wings. */
  playWingFlap(): void {
    this.oneshot(this.wingOne)
  }

  /** Electric strike: lightning hits the cat. */
  playZap(): void {
    this.oneshot(this.zapOne)
  }

  /** Pass remaining countdown seconds (3..0); plays once per whole-second digit. */
  tickCountdown(secondsLeft: number): void {
    const digit = Math.ceil(secondsLeft)
    if (digit === this.lastTickDigit || digit < 1 || digit > 3) return
    this.lastTickDigit = digit
    this.oneshot(this.tickOne)
  }

  resetCountdownTicks(): void {
    this.lastTickDigit = -1
  }

  playPageTurn(): void {
    this.oneshot(this.pageOne)
  }

  playPopUp(): void {
    this.oneshot(this.popOne)
  }

  /**
   * Balloon pop. `pitch` picks the voice: 0 = low, 1 = normal, 2 = high (wraps; missing voices fall back to
   * normal), so each balloon in a level can sound a little different.
   */
  playBalloonPop(pitch: number = 1): void {
    const n = this.balloonPops.length
    if (n === 0) return
    const i = ((Math.round(pitch) % n) + n) % n
    this.oneshot(this.balloonPops[i] || this.balloonPops[1] || null)
  }

  playFail(): void {
    this.oneshot(this.failOne)
  }
}
