/**
 * PopUpBookMain: entry point. Attach to ONE scene object named "PopUpBook" at world identity.
 * Builds the book at runtime (PopUpBookBuilder), creates controllers, wires events in OnStart.
 * @inputs: baseMaterial (required); textures and audio are optional and null-safe.
 */
import {buildPopUpBook, BuiltBook} from "./PopUpBookBuilder"
import {PopUpBookPoseController} from "./PopUpBookPoseController"
import {PopUpBookTurnController} from "./PopUpBookTurnController"
import {PopUpBookCardZoomController} from "./PopUpBookCardZoomController"
import {PopUpBookAudioController} from "./PopUpBookAudioController"

@component
export class PopUpBookMain extends BaseScriptComponent {
  @input
  @hint("Unlit, alpha-blended, double-sided material that multiplies vertex colour x baseColor x baseTex. Cloned at runtime for pages, cards, shadows, wall.")
  baseMaterial: Material

  @input
  @allowUndefined
  @hint("Optional art for the Intro title card (placeholder colour when empty).")
  titleTexture: Texture

  @input
  @allowUndefined
  @hint("Optional art for the Intro portal card.")
  portalTexture: Texture

  @input
  @allowUndefined
  @hint("Optional art for the Intro profile photo card.")
  profileTexture: Texture

  @input
  @allowUndefined
  @hint("Optional page-turn SFX.")
  pageTurnSfx: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Optional pop-up rise SFX.")
  popUpSfx: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Optional card zoom SFX.")
  zoomSfx: AudioTrackAsset

  @input
  @allowUndefined
  @hint("Optional looping background music.")
  music: AudioTrackAsset

  @input
  @hint("Music volume.")
  musicVolume: number = 0.3

  @input
  @hint("Stack tilt step in degrees (unread pages).")
  stackTiltDeg: number = 2.8

  @input
  @hint("Default pop-up lean toward the spine in degrees.")
  defaultLeanDeg: number = 15

  private built: BuiltBook | null = null
  private pose: PopUpBookPoseController
  private turn: PopUpBookTurnController
  private zoom: PopUpBookCardZoomController
  private audio: PopUpBookAudioController

  onAwake(): void {
    if (!this.baseMaterial) {
      print("[PopUpBook] baseMaterial is not wired; nothing will be built")
      return
    }
    // Runtime-safe default texture: an unbound baseTex renders the pink/black missing-texture checker.
    const mat = this.baseMaterial.clone()
    const white = ProceduralTextureProvider.create(2, 2, Colorspace.RGBA)
    const px = new Uint8Array(2 * 2 * 4)
    px.fill(255)
    ;(white.control as ProceduralTextureProvider).setPixels(0, 0, 2, 2, px)
    mat.mainPass.baseTex = white
    const b = buildPopUpBook(this.getSceneObject(), {
      material: mat,
      textures: {
        title: this.titleTexture || null,
        portal: this.portalTexture || null,
        profile: this.profileTexture || null
      },
      stackTiltDeg: this.stackTiltDeg,
      riseDeg: 90,
      defaultLeanDeg: this.defaultLeanDeg
    })
    this.built = b

    this.pose = b.controllers.createComponent(PopUpBookPoseController.getTypeName()) as PopUpBookPoseController
    this.pose.init(b.pages, b.cards, b.poseRoot)

    this.turn = b.touch.createComponent(PopUpBookTurnController.getTypeName()) as PopUpBookTurnController
    this.turn.init(this.pose, b.bookRoot, 40, 2.5, 450, 0.5)

    this.zoom = b.controllers.createComponent(PopUpBookCardZoomController.getTypeName()) as PopUpBookCardZoomController
    this.zoom.init(b.zoomTarget, b.zoomCard, 350)

    this.audio = b.controllers.createComponent(PopUpBookAudioController.getTypeName()) as PopUpBookAudioController
    this.audio.init(this.pageTurnSfx, this.popUpSfx, this.zoomSfx, this.music, this.musicVolume)

    this.createEvent("OnStartEvent").bind(() => this.onStart())
  }

  private onStart(): void {
    if (!this.built) return
    this.turn.onTurnStart.add(() => {
      this.zoom.dismiss()
      this.audio.playPageTurn()
    })
    this.turn.onTurnFinished.add((spread) => {
      if (spread >= 1 && spread <= 5) this.audio.playPopUp()
    })
    this.zoom.onZoom.add((zoomedIn) => {
      if (zoomedIn) this.audio.playZoom()
    })
  }
}
