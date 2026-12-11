/**
 * PopUpBookMain: entry point. Attach to ONE scene object named "PopUpBook" at world identity.
 * Builds the book at runtime (PopUpBookBuilder), creates controllers, wires events in OnStart.
 * Spreads are Shadow Play levels (see PopUpBookSpreadData). Publishes wall/spread state via PopUpBookRuntime.
 * @inputs: baseMaterial (required); textures and audio are optional and null-safe.
 */
import {buildPopUpBook, BuiltBook} from "./PopUpBookBuilder"
import {PopUpBookPoseController} from "./PopUpBookPoseController"
import {PopUpBookTurnController} from "./PopUpBookTurnController"
import {PopUpBookCardZoomController} from "./PopUpBookCardZoomController"
import {PopUpBookAudioController} from "./PopUpBookAudioController"
import {LAYOUT, LEAF_COUNT, NAMES} from "./PopUpBookSceneContracts"
import {SPREADS} from "./PopUpBookSpreadData"
import {setSpreadIndex, setWallRect, WallRect} from "./PopUpBookRuntime"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"

export type {WallRect}

@component
export class PopUpBookMain extends BaseScriptComponent {
  @input
  @hint("Unlit, alpha-blended, double-sided material that multiplies vertex colour x baseColor x baseTex. Cloned at runtime for pages, cards, shadows, wall.")
  baseMaterial: Material

  @input
  @allowUndefined
  @hint("Optional texture keyed by a card textureSlot (unused by default Shadow Play spreads).")
  titleTexture: Texture

  @input
  @allowUndefined
  @hint("Optional texture keyed by a card textureSlot (unused by default Shadow Play spreads).")
  portalTexture: Texture

  @input
  @allowUndefined
  @hint("Optional texture keyed by a card textureSlot (unused by default Shadow Play spreads).")
  profileTexture: Texture

  @input
  @allowUndefined
  @hint("Cat page: Cat Scene/Book/cat-book-distant.png (hills, back)")
  catDistantTexture: Texture

  @input
  @allowUndefined
  @hint("Cat page: Cat Scene/Book/cat-book-mid.png (tall pines)")
  catMidTexture: Texture

  @input
  @allowUndefined
  @hint("Cat page: Cat Scene/Book/cat-book-ground.png (grass with the mushroom)")
  catGroundTexture: Texture

  @input
  @allowUndefined
  @hint("Cat page: Cat Scene/Book/cat-book-cat.png (the cat, a V-fold in the middle)")
  catTexture: Texture

  @input
  @allowUndefined
  @hint("Cat page: Cat Scene/Book/cat-book-foreground.png (front grass)")
  catForegroundTexture: Texture

  @input
  @allowUndefined
  @hint("Spare: 04-cat-kraft.png (not used by the current two-page Cat layout)")
  catKraftTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page, left front: Rock Scene/Book/rock-book-cliff.png (the cliff)")
  rockCliffTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page, left: Rock Scene/Book/rock-book-rock.png (the boulder on the cliff top)")
  rockRockTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page trees (white cut-outs, tinted per card): Rock Scene/Book/rock-book-tree-large.png")
  rockTreeLargeTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page trees: Rock Scene/Book/rock-book-tree-small.png")
  rockTreeSmallTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page trees: Rock Scene/Book/rock-book-trees-pair-right.png")
  rockTreesPairRightTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page trees: Rock Scene/Book/rock-book-trees-pair-left.png")
  rockTreesPairLeftTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page, right front: Rock Scene/Book/rock-book-houses-near.png")
  rockHousesNearTexture: Texture

  @input
  @allowUndefined
  @hint("Rock Rescue page, right back: Rock Scene/Book/rock-book-houses-far.png")
  rockHousesFarTexture: Texture

  @input
  @allowUndefined
  @hint("Bridge page, both fronts: Truck Scene/Book/bridge-book-cliff.png (the cliff; mirrored on the right page)")
  bridgeCliffTexture: Texture

  @input
  @allowUndefined
  @hint("Bridge page, left cliff top: Truck Scene/Book/bridge-book-van.png (the van, the cat at the wheel)")
  bridgeVanTexture: Texture

  @input
  @allowUndefined
  @hint("Bridge page, right cliff top: Truck Scene/Book/bridge-book-flag.png (the finish flag)")
  bridgeFlagTexture: Texture

  @input
  @allowUndefined
  @hint("Bridge page, back: Truck Scene/Book/bridge-book-sea-far.png (far row of waves, a V-fold across the spine)")
  bridgeSeaFarTexture: Texture

  @input
  @allowUndefined
  @hint("Bridge page, back: Truck Scene/Book/bridge-book-sea-near.png (near row of waves, a V-fold across the spine)")
  bridgeSeaNearTexture: Texture

  @input
  @allowUndefined
  @hint("Bridge page, sky: Truck Scene/Book/bridge-book-cloud.png")
  bridgeCloudTexture: Texture

  @input
  @allowUndefined
  @hint("Bridge page, sky: Truck Scene/Book/bridge-book-gulls.png")
  bridgeGullsTexture: Texture

  @input
  @allowUndefined
  @hint("Balloon page: Balloon Scene/Book/balloon-book-tree.png (the tree and its branch)")
  balloonTreeTexture: Texture

  @input
  @allowUndefined
  @hint("Balloon page: Balloon Scene/Book/balloon-book-ground.png (the meadow)")
  balloonGroundTexture: Texture

  @input
  @allowUndefined
  @hint("Balloon page: Balloon Scene/Book/balloon-book-cat.png (the cat, a V-fold in the middle)")
  balloonCatTexture: Texture

  @input
  @allowUndefined
  @hint("Bird page: Bird Scene/Book/bird-book-city-back.png (the tall blocks, behind)")
  birdCityBackTexture: Texture

  @input
  @allowUndefined
  @hint("Bird page: Bird Scene/Book/bird-book-city-front.png (houses and trees, in front)")
  birdCityFrontTexture: Texture

  @input
  @allowUndefined
  @hint("Cover: Cover/cover-art.png (the title art lying on the kraft cover)")
  coverArtTexture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-title.png (the title card)")
  howtoTitleTexture: Texture

  @input
  @allowUndefined
  @hint("The End page: Cover/end-art.png (THE END over the team's paper-doll chain)")
  endArtTexture: Texture

  @input
  @allowUndefined
  @hint("The End page: Cover/end-shadow.png (the same, drawn for the wall shadow: plain letters, big names)")
  endShadowTexture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-step1.png")
  howtoStep1Texture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-step2.png")
  howtoStep2Texture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-step3.png")
  howtoStep3Texture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-lamp.png (the desk lamp)")
  howtoLampTexture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-beam.png (the lamp's beam)")
  howtoBeamTexture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-hand.png (the hand in the beam)")
  howtoHandTexture: Texture

  @input
  @allowUndefined
  @hint("How to play page: Cover/howto-shadow.png (the hand's shadow on the screen)")
  howtoShadowTexture: Texture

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
  @allowUndefined
  @hint("Optional: your own material for the shadow wall panel (any material). Empty = built-in soft light pool made from the base material.")
  wallMaterial: Material

  @input
  @allowUndefined
  @hint("Optional texture on the wall panel (e.g. a wall surface or a gradient). Multiplied by the tint.")
  wallTexture: Texture

  @input
  @widget(new ColorWidget())
  @hint("Wall light colour.")
  wallTint: vec4 = new vec4(1, 1, 1, 1)

  @input
  @hint("Wall brightness / opacity, 0 = invisible, 1 = full.")
  wallIntensity: number = 1

  @input
  @hint("Wall panel width in cm.")
  wallWidth: number = 130

  @input
  @hint("Wall panel height in cm.")
  wallHeight: number = 64

  @input
  @hint("Wall panel centre height in cm (world Y).")
  wallCenterY: number = 9

  @input
  @hint("Soft edge size in cm (0 = hard edge).")
  wallSoftEdge: number = 14

  @input
  @hint("Size the wall to fill the Specs display frame (minus Wall Border) instead of Wall Width / Height / Centre Y.")
  fitWallToView: boolean = true

  @input
  @hint("Fit To View: gap between the wall and the edge of the display frame, cm at the wall's distance.")
  wallBorder: number = 6

  @input
  @hint("Fit To View: width / height of the screen (1.4 = wide screen, 1.78 = 16:9). Keeps the full frame width and trims the height, centred. 0 = use the whole frame height.")
  wallAspect: number = 1.4

  @input
  @hint("Show the book's own pop-up and title shadows on the wall. Off = the screen only shows the Shadow Play meshes (the book itself still shows).")
  bookShadows: boolean = false

  @input
  @hint("Music volume.")
  musicVolume: number = 0.18

  @input
  @hint("Stack tilt step in degrees (unread pages).")
  stackTiltDeg: number = 2.8

  @input
  @hint("Default pop-up lean toward the spine in degrees.")
  defaultLeanDeg: number = 15

  private built: BuiltBook | null = null
  private wallRect: WallRect | null = null
  private pose!: PopUpBookPoseController
  private turn!: PopUpBookTurnController
  private zoom!: PopUpBookCardZoomController
  private audio!: PopUpBookAudioController

  /**
   * Hides the book's shadows on the wall (pop-up card blocks and the level-title text), so the screen only
   * shows the Shadow Play meshes. The book itself still shows.
   */
  private hideBookShadows(): void {
    // Cards marked castShadow (the Cat page artwork layers) keep their wall shadows.
    const keep: {[name: string]: boolean} = {}
    for (const s of SPREADS) for (const d of s.cards) if (d.castShadow) keep[d.id + "Shadow"] = true
    const root = this.getSceneObject()
    for (let i = 0; i < root.getChildrenCount(); i++) {
      const c = root.getChild(i)
      if (c.name !== NAMES.band) continue
      for (let j = 0; j < c.getChildrenCount(); j++) {
        const q = c.getChild(j)
        if (!keep[q.name]) q.enabled = false
      }
    }
  }

  /**
   * The wall panel rectangle. Published to PopUpBookRuntime so ShadowBoard can pin without calling
   * methods on this component. Fit To View measures the display frame at the wall's distance.
   */
  private resolveWallRect(): WallRect {
    if (this.wallRect) return this.wallRect
    let rect: WallRect = {
      width: this.wallWidth || 130,
      height: this.wallHeight || 64,
      centerY: this.wallCenterY === undefined ? 9 : this.wallCenterY
    }
    if (this.fitWallToView) {
      try {
        const provider = WorldCameraFinderProvider.getInstance()
        const cam = provider.getComponent()
        const depth = Math.abs(provider.getWorldPosition().z - LAYOUT.wallZ)
        const tl = cam.screenSpaceToWorldSpace(new vec2(0, 0), depth)
        const br = cam.screenSpaceToWorldSpace(new vec2(1, 1), depth)
        const border = Math.max(0, this.wallBorder)
        const w = Math.abs(br.x - tl.x) - 2 * border
        let h = Math.abs(tl.y - br.y) - 2 * border
        if (this.wallAspect > 0) h = Math.min(h, w / this.wallAspect)
        if (w > 1 && h > 1) rect = {width: w, height: h, centerY: (tl.y + br.y) / 2}
      } catch (e) {
        print("[PopUpBook] Fit wall to view failed, using Wall Width / Height: " + e)
      }
    }
    this.wallRect = rect
    setWallRect(rect)
    return rect
  }

  onAwake(): void {
    if (!this.baseMaterial) {
      print("[PopUpBook] baseMaterial is not wired; nothing will be built")
      return
    }
    // Runtime-safe default texture: an unbound baseTex renders the pink/black missing-texture checker.
    const mat = this.baseMaterial.clone()
    const white = ProceduralTextureProvider.createWithFormat(2, 2, TextureFormat.RGBA8Unorm)
    const px = new Uint8Array(2 * 2 * 4)
    px.fill(255)
    ;(white.control as ProceduralTextureProvider).setPixels(0, 0, 2, 2, px)
    mat.mainPass.baseTex = white
    const b = buildPopUpBook(this.getSceneObject(), {
      material: mat,
      textures: {
        title: this.titleTexture || null,
        portal: this.portalTexture || null,
        profile: this.profileTexture || null,
        catDistant: this.catDistantTexture || null,
        catMid: this.catMidTexture || null,
        catGround: this.catGroundTexture || null,
        catCat: this.catTexture || null,
        catForeground: this.catForegroundTexture || null,
        catKraft: this.catKraftTexture || null,
        rockCliff: this.rockCliffTexture || null,
        rockRock: this.rockRockTexture || null,
        rockTreeLarge: this.rockTreeLargeTexture || null,
        rockTreeSmall: this.rockTreeSmallTexture || null,
        rockTreesPairRight: this.rockTreesPairRightTexture || null,
        rockTreesPairLeft: this.rockTreesPairLeftTexture || null,
        rockHousesNear: this.rockHousesNearTexture || null,
        rockHousesFar: this.rockHousesFarTexture || null,
        bridgeCliff: this.bridgeCliffTexture || null,
        bridgeVan: this.bridgeVanTexture || null,
        bridgeFlag: this.bridgeFlagTexture || null,
        bridgeSeaFar: this.bridgeSeaFarTexture || null,
        bridgeSeaNear: this.bridgeSeaNearTexture || null,
        bridgeCloud: this.bridgeCloudTexture || null,
        bridgeGulls: this.bridgeGullsTexture || null,
        balloonTree: this.balloonTreeTexture || null,
        balloonGround: this.balloonGroundTexture || null,
        balloonCat: this.balloonCatTexture || null,
        birdCityBack: this.birdCityBackTexture || null,
        birdCityFront: this.birdCityFrontTexture || null,
        coverArt: this.coverArtTexture || null,
        howtoTitle: this.howtoTitleTexture || null,
        howtoStep1: this.howtoStep1Texture || null,
        howtoStep2: this.howtoStep2Texture || null,
        howtoStep3: this.howtoStep3Texture || null,
        howtoLamp: this.howtoLampTexture || null,
        howtoBeam: this.howtoBeamTexture || null,
        howtoHand: this.howtoHandTexture || null,
        howtoShadow: this.howtoShadowTexture || null,
        endArt: this.endArtTexture || null,
        endShadow: this.endShadowTexture || null
      },
      wall: {
        material: this.wallMaterial || null,
        texture: this.wallTexture || null,
        tint: this.wallTint || new vec4(1, 0.82, 0.59, 1),
        intensity: this.wallIntensity === undefined ? 0.2 : this.wallIntensity,
        width: this.resolveWallRect().width,
        height: this.resolveWallRect().height,
        centerY: this.resolveWallRect().centerY,
        softEdge: this.wallSoftEdge === undefined ? 14 : this.wallSoftEdge
      },
      stackTiltDeg: this.stackTiltDeg,
      riseDeg: 90,
      defaultLeanDeg: this.defaultLeanDeg
    })
    this.built = b
    if (!this.bookShadows) this.hideBookShadows()

    this.pose = b.controllers.createComponent(PopUpBookPoseController.getTypeName()) as PopUpBookPoseController
    this.pose.init(b.pages, b.cards, b.poseRoot)

    this.turn = b.touch.createComponent(PopUpBookTurnController.getTypeName()) as PopUpBookTurnController
    this.turn.init(this.pose, b.bookRoot, 450, 0.9)

    this.zoom = b.controllers.createComponent(PopUpBookCardZoomController.getTypeName()) as PopUpBookCardZoomController
    this.zoom.init(b.zoomTarget, b.zoomCard, 350)

    this.audio = b.controllers.createComponent(PopUpBookAudioController.getTypeName()) as PopUpBookAudioController
    this.audio.init(this.pageTurnSfx, this.popUpSfx, this.zoomSfx, this.music, this.musicVolume)

    this.createEvent("OnStartEvent").bind(() => this.onStart())
  }

  /** Index of the open spread (0 = closed cover, 1 = first page). Used by Shadow Play levels. */
  getSpreadIndex(): number {
    return this.pose ? this.pose.getSpreadIndex() : 0
  }

  /**
   * Where the book is, continuously: 0 = closed, 1 = open on the first page, ... 8 = The End. Mid-turn it is
   * in between (e.g. 1.5 = the page halfway over from spread 1 to 2). Used to blend per-page light tones.
   */
  getBookPosition(): number {
    if (!this.pose) return 0
    let p = 0
    for (let k = 0; k < LEAF_COUNT; k++) p += this.pose.getTurn(k)
    return p
  }

  /**
   * Turns to the next page by itself (used when a level is won), at medium speed by default.
   * Returns false if the book can't turn now (mid-turn, being dragged, or at The End).
   */
  turnToNextPage(durationMs: number = 1400): boolean {
    if (!this.turn) return false
    return this.turn.turnNext(durationMs)
  }

  private onStart(): void {
    if (!this.built) return
    this.turn.onTurnStart.add(() => {
      this.zoom.dismiss()
      // No page-turn sound (removed by request); the pop-up cue still plays when a page lands.
    })
    this.turn.onTurnFinished.add((spread) => {
      // Any spread with pop-ups (levels and the Cat page) plays the pop-up SFX; Cover / The End don't.
      if (SPREADS[spread] && SPREADS[spread].cards.length > 0) this.audio.playPopUp()
      setSpreadIndex(spread)
    })
    this.zoom.onZoom.add((zoomedIn) => {
      if (zoomedIn) this.audio.playZoom()
    })
  }
}
