/**
 * LevelAmbientDirector: listens to BookLevels and drives ShadowPlaySfxBank ambients.
 * Attach next to BookLevels + ShadowPlaySfxBank. Optional cat purr after umbrella settle time.
 * Also enables the cat, balloon and bird hosts only for their pages (they stay disabled at boot so they do not
 * crash Preview by touching ShadowBoard before that component is awake): on as the page turning to them passes half
 * way, so that their shadows fade in with it, and off once the book has settled on another page.
 */
import {bookRuntime} from "../../PopUpBook/Scripts/PopUpBookRuntime"
import {BookLevels, LevelState, levelAt} from "./BookLevels"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"

@component
export class LevelAmbientDirector extends BaseScriptComponent {
  @input bookLevels: BookLevels
  @input sfx: ShadowPlaySfxBank

  @input
  @hint("Seconds after Umbrella starts before soft cat purr (0 = off until scripted).")
  umbrellaPurrDelay: number = 8

  private purrAt = -1
  private catHost: SceneObject | null = null
  private balloonHost: SceneObject | null = null
  private birdHost: SceneObject | null = null
  private pageLight: SceneObject | null = null

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.bind())
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private bind(): void {
    if (!this.bookLevels || !this.sfx) {
      print("[LevelAmbientDirector] Missing BookLevels or ShadowPlaySfxBank.")
      return
    }
    const root = this.sceneRoot()
    this.catHost = this.findNamed(root, "CatLevelHost")
    this.balloonHost = this.findNamed(root, "BalloonLevelHost")
    this.birdHost = this.findNamed(root, "BirdLevelHost")
    this.pageLight = this.findNamed(root, "PageLightTone")
    // Page light is safe once ShadowBoard/Renderer have started (this OnStart is later).
    if (this.pageLight) this.pageLight.enabled = true
    this.apply(this.bookLevels.getActive())
    this.bookLevels.addLevelListener((state) => this.apply(state))
  }

  private apply(state: LevelState): void {
    this.sfx.setLevel(state.levelId)
    this.purrAt = -1
    // Level hosts boot disabled so they do not crash Preview touching ShadowBoard
    // before it is awake; enable only on their book page.
    if (this.catHost) this.catHost.enabled = state.levelId === "cat"
    if (this.balloonHost) this.balloonHost.enabled = state.levelId === "balloon"
    if (this.birdHost) this.birdHost.enabled = state.levelId === "bird"
    // Cat: soft purr after a settle delay once the page is open (rain itself starts in CatLevel).
    if ((state.levelId === "umbrella" || state.levelId === "cat") && this.umbrellaPurrDelay > 0) {
      this.purrAt = getTime() + this.umbrellaPurrDelay
    }
  }

  private sceneRoot(): SceneObject {
    let o = this.getSceneObject()
    while (o.getParent()) o = o.getParent()
    return o
  }

  private findNamed(root: SceneObject, name: string): SceneObject | null {
    if (root.name === name) return root
    const n = root.getChildrenCount()
    for (let i = 0; i < n; i++) {
      const hit = this.findNamed(root.getChild(i), name)
      if (hit) return hit
    }
    return null
  }

  /** The page turning over has passed half way: its level has to be ready to fade in. */
  private enableComingLevel(): void {
    const id = levelAt(bookRuntime.openSpread)
    const host = id === "cat" ? this.catHost : id === "balloon" ? this.balloonHost : id === "bird" ? this.birdHost : null
    if (host && !host.enabled) host.enabled = true
  }

  private tick(): void {
    this.enableComingLevel()
    if (this.purrAt < 0) return
    if (getTime() < this.purrAt) return
    this.purrAt = -1
    this.sfx.playCatPurr()
  }
}
