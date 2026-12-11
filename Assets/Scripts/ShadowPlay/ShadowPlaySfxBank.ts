/**
 * ShadowPlaySfxBank: level SFX + ambient beds for Bridge, Cat, Balloon, Rock, Bird, and book cues.
 * Tracks are optional @inputs (wired in the Inspector after WAV import). Missing tracks fall back to GeneratedSFX.
 *
 * The soft lamp hum that used to loop globally is now a weak spatial projector hum only (from the lantern).
 */
import {lightSource} from "./Projector"

@component
export class ShadowPlaySfxBank extends BaseScriptComponent {
  /** The scene's sounds, for scripts that have no Inspector inputs (null = none). */
  static current: ShadowPlaySfxBank | null = null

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
  @hint("Quiet rain bed while waiting / countdown.")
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
  @hint("Real thunder strike (lightning hits the cat). Defaults to GeneratedSFX/thunder_strike.wav.")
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
  private projectorHum: AudioComponent | null = null
  private rainSoft: AudioComponent | null = null
  private rainHard: AudioComponent | null = null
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
  private hawkOne: AudioComponent | null = null
  private birdShriekOne: AudioComponent | null = null
  private boxDropOne: AudioComponent | null = null
  private handPlaceOne: AudioComponent | null = null
  private urbanLoop: AudioComponent | null = null
  private rockHitBuildingOne: AudioComponent | null = null
  private rockHitHandOne: AudioComponent | null = null
  private successBase = 0

  private lastTickDigit = -1
  private activeLevel: string | null = null
  private lastHandPlaceAt = -100

  onAwake(): void {
    ShadowPlaySfxBank.current = this
    this.createEvent("OnStartEvent").bind(() => this.setup())
    this.createEvent("OnDestroyEvent").bind(() => {
      if (ShadowPlaySfxBank.current === this) ShadowPlaySfxBank.current = null
    })
  }

  private setup(): void {
    this.root = global.scene.createSceneObject("ShadowPlaySfx")
    this.root.setParent(this.getSceneObject())

    this.lorry = this.make("LorryIdle", this.lorryIdle, this.lorryVolume, true)
    this.sea = this.make("SeaWash", this.seaWash, this.ambientVolume * 0.9, true)
    this.breeze = this.make("GrassBreeze", this.grassBreeze, this.ambientVolume * 0.7, true)
    const softRain =
      this.rain || (requireAsset("../../GeneratedSFX/rain_drops.wav") as AudioTrackAsset)
    this.rainSoft = this.make("RainSoft", softRain, this.ambientVolume * 0.35, true)
    this.rainHard = this.make(
      "RainHard",
      requireAsset("../../GeneratedSFX/rain_hard.wav") as AudioTrackAsset,
      this.ambientVolume * 1.15,
      true
    )
    // Quieter purr / splash / tick (kept from the upstream volume pass).
    this.purr = this.make("CatPurr", this.catPurr, this.sfxVolume * 0.35, true)
    this.splashOne = this.make("Splash", this.splash, this.sfxVolume * 0.2, false)
    this.successBase = this.sfxVolume * 0.175
    this.successOne = this.make("Success", this.success, this.successBase, false)
    this.tickOne = this.make("CountdownTick", this.countdownTick, this.sfxVolume * 0.15, false)
    this.pageOne = this.make("PageTurn", this.pageTurn, this.sfxVolume * 0.75, false)
    this.popOne = this.make("PopUp", this.popUp, this.sfxVolume * 0.65, false)
    const popVol = this.sfxVolume * 0.8
    this.balloonPops = [
      this.make("BalloonPopLow", requireAsset("../../GeneratedSFX/balloon_pop_low.wav") as AudioTrackAsset, popVol, false),
      this.make("BalloonPop", this.balloonPop, popVol, false),
      this.make("BalloonPopHigh", requireAsset("../../GeneratedSFX/balloon_pop_high.wav") as AudioTrackAsset, popVol, false)
    ]
    this.failOne = this.make("FailThud", this.failThud, this.sfxVolume * 0.65, false)
    // Prefer the real Mixkit thunder; Inspector electricZap may still point at the old synth file name.
    const thunder = requireAsset("../../GeneratedSFX/thunder_strike.wav") as AudioTrackAsset
    this.zapOne = this.make("ThunderStrike", thunder || this.electricZap, this.sfxVolume * 0.9, false)
    this.wingOne = this.make(
      "WingFlap",
      requireAsset("../../GeneratedSFX/wing_flap.wav") as AudioTrackAsset,
      this.sfxVolume * 0.8,
      false
    )
    this.birdsLoop = this.make(
      "QuietBirds",
      requireAsset("../../GeneratedSFX/quiet_birds.wav") as AudioTrackAsset,
      this.ambientVolume * 0.9,
      true
    )
    this.hawkOne = this.make(
      "HawkCall",
      requireAsset("../../GeneratedSFX/hawk_call.wav") as AudioTrackAsset,
      this.sfxVolume * 0.85,
      false
    )
    this.birdShriekOne = this.make(
      "BirdShriek",
      requireAsset("../../GeneratedSFX/bird_shriek.wav") as AudioTrackAsset,
      this.sfxVolume * 0.9,
      false
    )
    this.boxDropOne = this.make(
      "BoxDrop",
      requireAsset("../../GeneratedSFX/box_drop.wav") as AudioTrackAsset,
      this.sfxVolume * 0.75,
      false
    )
    this.handPlaceOne = this.make(
      "HandPlace",
      requireAsset("../../GeneratedSFX/hand_place.wav") as AudioTrackAsset,
      this.sfxVolume * 0.4,
      false
    )
    this.urbanLoop = this.make(
      "UrbanAmbience",
      requireAsset("../../GeneratedSFX/urban_ambience.wav") as AudioTrackAsset,
      this.ambientVolume * 0.85,
      true
    )
    this.rockHitBuildingOne = this.make(
      "RockHitBuilding",
      requireAsset("../../GeneratedSFX/rock_hit_building.wav") as AudioTrackAsset,
      this.sfxVolume * 0.8,
      false
    )
    this.rockHitHandOne = this.make(
      "RockHitHand",
      requireAsset("../../GeneratedSFX/rock_hit_hand.wav") as AudioTrackAsset,
      this.sfxVolume * 0.7,
      false
    )

    // Weak spatial hum from the magic lantern only (not a global bed).
    this.ensureAudioListener()
    this.startProjectorHum()
  }

  /** Spatial beds need an AudioListener (usually on Camera / Head). */
  private ensureAudioListener(): void {
    const root = this.getSceneObject()
    let top = root
    while (top.getParent()) top = top.getParent()
    const camObj = this.findCameraObject(top)
    if (!camObj) return
    if (camObj.getComponent("Component.AudioListenerComponent")) return
    camObj.createComponent("Component.AudioListenerComponent")
  }

  private findCameraObject(o: SceneObject): SceneObject | null {
    if (o.getComponent("Component.Camera")) return o
    const n = o.getChildrenCount()
    for (let i = 0; i < n; i++) {
      const hit = this.findCameraObject(o.getChild(i))
      if (hit) return hit
    }
    return null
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

  /** Soft projector hum, spatialized at the lantern behind the player. */
  startProjectorHum(): void {
    if (this.projectorHum && this.projectorHum.isPlaying()) return
    // Always use the quiet projector bed (Inspector lampHum may still be the old loud global hum).
    const track = requireAsset("../../GeneratedSFX/projector_hum.wav") as AudioTrackAsset
    if (!track) return
    const o = global.scene.createSceneObject("ProjectorHum")
    o.setParent(this.root)
    try {
      o.getTransform().setWorldPosition(lightSource())
    } catch (_) {
      // lightSource needs LAYOUT; fall back to local origin under the bank
    }
    const a = o.createComponent("Component.AudioComponent") as AudioComponent
    a.audioTrack = track
    a.volume = this.ambientVolume * 0.28
    a.playbackMode = Audio.PlaybackMode.LowPower
    a.spatialAudio.enabled = true
    a.spatialAudio.distanceEffect.enabled = true
    a.spatialAudio.distanceEffect.minDistance = 40
    a.spatialAudio.distanceEffect.maxDistance = 320
    this.projectorHum = a
    this.loop(this.projectorHum)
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
    this.stopRockAmbient()
    if (levelId === "bridge") {
      this.startBridgeAmbient()
    } else if (levelId === "umbrella" || levelId === "cat") {
      // Cat countdown: breeze only — hard rain starts when drops fall.
      this.startCatCalmAmbient()
    } else if (levelId === "balloon") {
      this.startBalloonAmbient()
    } else if (levelId === "rock") {
      this.startRockAmbient()
    } else if (levelId === "bird") {
      this.startBirdAmbient()
    }
  }

  startBalloonAmbient(): void {
    this.loop(this.breeze)
  }

  startBridgeAmbient(): void {
    this.loop(this.sea)
    this.loop(this.breeze)
  }

  stopBridgeAmbient(): void {
    this.stop(this.sea)
    this.stop(this.breeze)
  }

  /** Cat / umbrella before rain falls: outdoor breeze only. */
  startCatCalmAmbient(): void {
    this.loop(this.breeze)
  }

  /** Legacy name: soft rain + breeze (kept for callers that want rain early). */
  startUmbrellaAmbient(): void {
    this.loop(this.rainSoft)
    this.loop(this.breeze)
  }

  /** Distinct rain bed once drops are falling. */
  startRainHard(): void {
    this.stop(this.rainSoft)
    this.loop(this.rainHard)
    this.loop(this.breeze)
  }

  stopUmbrellaAmbient(): void {
    this.stop(this.rainSoft)
    this.stop(this.rainHard)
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

  /** Bird level: hawk cry when it first appears. */
  playHawkCry(): void {
    this.oneshot(this.hawkOne)
  }

  /** Bird level: little bird shriek when caught. */
  playBirdShriek(): void {
    this.oneshot(this.birdShriekOne)
  }

  /** Rock level: quiet urban commotion loop. */
  startRockAmbient(): void {
    this.loop(this.urbanLoop)
  }

  stopRockAmbient(): void {
    this.stop(this.urbanLoop)
  }

  playRockHitBuilding(): void {
    this.oneshot(this.rockHitBuildingOne)
  }

  playRockHitHand(): void {
    this.oneshot(this.rockHitHandOne)
  }

  /** Balloon: parcel box lands. */
  playBoxDrop(): void {
    this.oneshot(this.boxDropOne)
  }

  /** How-to-play: subtle cue when a hand settles into an outline (rate-limited). */
  playHandPlace(): void {
    const t = getTime()
    if (t - this.lastHandPlaceAt < 0.35) return
    this.lastHandPlaceAt = t
    this.oneshot(this.handPlaceOne)
  }

  /** Electric / lightning strike on the cat — real thunder recording. */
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
