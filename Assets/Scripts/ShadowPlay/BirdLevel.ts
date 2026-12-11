/**
 * BirdLevel: the little bird and the hawk on the Shadow Play screen (book page 6).
 *
 * Art (Assets/Puzzles/Bird Scene, baked into shadow silhouettes in Shadows/: white = no shadow, grey = ink):
 *  - the small bird: 8 flap frames (small-bird-animated.gif); the hawk: 5 flap frames (hawk-1..5) and the grab
 *    frame (hawk-grab: the hawk with the small bird in its claws); one cloud, baked soft and light for the sky.
 *  - The background scrolls right to left (we fly with the bird): two layers of clouds at different (medium) speeds,
 *    along the bottom a far city skyline and, nearer, darker and faster, a street of houses. Furthest back of all, a faint
 *    flock of tiny birds migrates to the right. It is all in one
 *    texture (bird-scenery-shadow.png, baked from cityscape, house-1..3, the clouds and the small bird) and one mesh: one draw call.
 *
 * Play (after the 3-2-1, same place as the other levels' countdown):
 *  - The small bird flies on from the left and tries to reach the right. Before half way the hawk swoops in from
 *    beyond the top left corner to snatch it.
 *  - The hands are walls: the hawk bounces off them and tries to fly up and over or down and under to get the
 *    bird. The small bird flies one layer further back (lighter, with head parallax): it passes behind the hands.
 *  - Small bird reaches the right edge: win (the hawk gives up). Hawk reaches it: it flies off with the bird in its
 *    claws: fail, and the level counts down again.
 * Collisions with the hands are worked out directly against the hand shadow's bones (capsules), every frame.
 */
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, JOINT_COUNT, PALM_LOOP} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {isLevelOn} from "./LevelGate"
import {drawCountdown} from "./Countdown"
import {addPlayTime, pageSolved, showSuccess, startPage} from "./LevelProgress"
import {RETRY_DELAY, RetrySign} from "./RetrySign"

/** How far behind the play paper the small bird flies, cm (the back layer, like the Rock level's far houses). */
const BIRD_DEPTH = 8

type State = "hidden" | "countdown" | "flying" | "won" | "caught" | "done"

/** Texture aspect (height / width) of the baked sprites. */
const HAWK_ASPECT = 270 / 320
const BIRD_ASPECT = 157 / 192
const CLOUD_ASPECT = 99 / 192
/** The background texture's size, and where its pictures are in it: left, top, right, bottom (pixels). */
const ATLAS = 512
const CITY_ART = [0, 4, 512, 59]
const HOUSE_ART = [[4, 66, 168, 249], [176, 66, 366, 253], [4, 262, 192, 441]]
const CLOUD_FAR_ART = [200, 262, 392, 361]
const CLOUD_NEAR_ART = [200, 366, 392, 465]
/** The flock's birds: the small bird's flap, four frames, tiny and faint. */
const FLOCK_ART = [[400, 110, 448, 149], [456, 110, 504, 149], [400, 158, 448, 197], [456, 158, 504, 197]]
/** The flock: how many birds, how big (of the screen's height), and how fast it goes (of the small bird's speed). */
const FLOCK_COUNT = 24
const FLOCK_SIZE = 0.034
const FLOCK_SPEED = 0.35
/** Plain house ink, for the ground under the houses. */
const GROUND_ART = [408, 74, 424, 90]
/** Plain skyline ink, for below the skyline. */
const CITY_INK = [200, 50, 216, 58]
/** One length of the skyline, as a fraction of the screen's width. */
const CITY_LENGTH = 1.3
/** How fast the skyline and the houses go by, as a fraction of the small bird's speed. */
const CITY_SPEED = 0.22
const HOUSE_SPEED = 0.75
/** House height, as a fraction of the screen's: the average, and how much they vary either way. */
const HOUSE_HEIGHT = 0.22
const HOUSE_VARY = 0.03
/** How far below the skyline's foot the houses stand, in house heights. */
const HOUSE_DROP = 0.25
/** The ground is where the lamp's light has faded to this (0..1) toward the bottom of the screen. */
const GROUND_LIGHT = 0.3
/** Where the small bird is when the hawk sets off, in half widths from the middle: early, as the hawk has far to come. */
const HAWK_LAUNCH = -0.25
/** In the hawk texture (u right, v up from the bottom): its body centre and where its claws hold the bird. */
const HAWK_BODY = {u: 0.55, v: 0.5}
const HAWK_CLAWS = {u: 0.7, v: 0.16}

/** One textured sprite mesh (a bird, or the whole background). */
interface Sprite {
  builder: MeshBuilder
  visual: RenderMeshVisual
  mat: Material
}

interface Cloud {
  x: number
  y: number
  w: number
  speed: number
  near: boolean
}

/** A house along the bottom, scrolling left. */
interface House {
  x: number
  w: number
  h: number
  /** Which picture (HOUSE_ART), and whether it is mirrored. */
  kind: number
  flip: boolean
}

/** One of the tiny birds migrating in the distance: its place in the flock, from its leader (board cm). */
interface FlockBird {
  dx: number
  dy: number
  w: number
  ph: number
}

/** A speed line trailing behind a bird. */
interface Streak {
  x: number
  y: number
  vx: number
  vy: number
  /** Unit direction the line points (the way its bird was flying). */
  dx: number
  dy: number
  len: number
  age: number
  life: number
}

/** A confetti / feather bit. */
interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  s: number
  shade: number
  a: number
  spin: number
  ph: number
}

@component
export class BirdLevel extends BaseScriptComponent {
  @input board: ShadowBoard
  @input shadows: ShadowRenderer

  @input
  @allowUndefined
  @hint("The pop-up book. The level only runs while the book is open on Page. Empty = the level stays off.")
  popUpBook: PopUpBookMain

  @input
  @hint("Testing only: run this level on every page without the book. Leave off; it logs a warning when on.")
  testWithoutBook: boolean = false

  @input
  @allowUndefined
  @hint("Shadow Play sounds (optional).")
  sfx: ShadowPlaySfxBank

  @input
  @hint("Unlit vertex-colour material with Min blending (ShadowCast): speed lines, countdown, confetti.")
  shadowMaterial: Material

  @input
  @hint("Textured material (PopUpBookBase) cloned for the birds and clouds.")
  artMaterial: Material

  @input
  @hint("Book spread this level plays on (6 = Bird).")
  page: number = 6

  @input
  @hint("Seconds the small bird takes to cross the screen.")
  crossTime: number = 10

  @input
  @hint("Hawk top speed, as a multiple of the small bird's speed.")
  hawkSpeed: number = 2.6

  @input
  @hint("Small bird width, as a fraction of the screen height.")
  birdSize: number = 0.11

  @input
  @hint("Hawk width, as a fraction of the screen height.")
  hawkSize: number = 0.3

  @input
  @hint("Countdown digit height, cm on the screen.")
  digitHeight: number = 8

  private hawkTex: Texture[] = []
  private hawkGrabTex: Texture
  private birdTex: Texture[] = []
  private hawk: Sprite
  private bird: Sprite
  private backdrop: Sprite
  private fxBuilder: MeshBuilder
  private fxVisual: RenderMeshVisual
  private verts: number[] = []
  private idx: number[] = []
  private sv: number[] = []
  private si: number[] = []

  private state: State = "hidden"
  private timer = 0
  private time = 0
  private lr = 1
  private lg = 1
  private lb = 1

  // Small bird.
  private bx = 0
  private by = 0
  private bvx = 0
  private bvy = 0
  private laneY = 0
  // Hawk.
  private hawkOn = false
  private hx = 0
  private hy = 0
  private hvx = 0
  private hvy = 0
  private hawkFacing = 1
  private detourY: number | null = null
  private detourUntil = 0
  private lastBounce = -10
  private hawkTexShowing: Texture = null
  private birdTexShowing: Texture = null

  private clouds: Cloud[] = []
  private houses: House[] = []
  /** The flock, where its leader is, and how far back its last bird is (board cm). */
  private flock: FlockBird[] = []
  private flockX = 0
  private flockY = 0
  private flockLength = 0
  /** The skyline's left end, and the ground's height, board cm. */
  private cityX = 0
  private groundY = 0
  private bits: Bit[] = []
  private streaks: Streak[] = []
  private streakAccBird = 0
  private streakAccHawk = 0

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    if (!this.board || !this.shadows || !this.artMaterial || !this.shadowMaterial) {
      print("[BirdLevel] Missing board, shadows or materials: the level is off.")
      return
    }
    // Literal paths: Lens Studio only packs assets named by a literal requireAsset path.
    this.hawkTex = [
      requireAsset("../../Puzzles/Bird Scene/Shadows/hawk-1-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/hawk-2-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/hawk-3-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/hawk-4-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/hawk-5-shadow.png") as Texture,
    ]
    this.hawkGrabTex = requireAsset("../../Puzzles/Bird Scene/Shadows/hawk-grab-shadow.png") as Texture
    this.birdTex = [
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-1-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-2-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-3-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-4-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-5-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-6-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-7-shadow.png") as Texture,
      requireAsset("../../Puzzles/Bird Scene/Shadows/bird-8-shadow.png") as Texture,
    ]
    const scenery = requireAsset("../../Puzzles/Bird Scene/Shadows/bird-scenery-shadow.png") as Texture

    this.backdrop = this.makeSprite("BirdBackdrop", scenery)
    this.bird = this.makeSprite("BirdSmall", this.birdTex[0])
    this.hawk = this.makeSprite("BirdHawk", this.hawkTex[0])

    const fxObj = global.scene.createSceneObject("BirdFx")
    fxObj.setParent(this.board.getSceneObject())
    this.fxBuilder = createFlatBuilder()
    this.fxVisual = fxObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.fxVisual.mesh = this.fxBuilder.getMesh()
    this.fxVisual.mainMaterial = this.shadowMaterial
    this.fxVisual.setRenderOrder(this.board.isPinned ? 7 : 2)
    this.fxVisual.enabled = false
    this.retry = new RetrySign(this.board, this.shadows)

    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  // ---------- building ----------

  private artClone(tex: Texture): Material {
    const mat = this.artMaterial.clone()
    mat.mainPass.blendMode = BlendMode.Min
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    if (tex) mat.mainPass.baseTex = tex
    try {
      const sampler = (mat.mainPass.samplers as any).baseTex as SamplerWrapper
      if (sampler) sampler.wrap = WrapMode.ClampToEdge
    } catch (e) {
      // Materials without a named baseTex sampler keep the default.
    }
    return mat
  }

  private makeSprite(name: string, tex: Texture): Sprite {
    const o = global.scene.createSceneObject(name)
    o.setParent(this.board.getSceneObject())
    const builder = createFlatBuilder()
    const visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
    const mat = this.artClone(tex)
    visual.mainMaterial = mat
    visual.setRenderOrder(this.board.isPinned ? 7 : 2)
    visual.enabled = false
    return {builder, visual, mat}
  }

  // ---------- sizes (board cm) ----------

  private get halfW(): number {
    return this.board.width * 0.5
  }
  private get halfH(): number {
    return this.board.height * 0.5
  }
  private get birdW(): number {
    return Math.max(0.02, this.birdSize) * this.board.height
  }
  private get hawkW(): number {
    return Math.max(0.05, this.hawkSize) * this.board.height
  }
  private get birdR(): number {
    return this.birdW * 0.32
  }
  private get hawkR(): number {
    return this.hawkW * 0.24
  }
  /** The small bird's cruising speed, cm/s. */
  private get birdSpeed(): number {
    return (this.board.width + this.birdW * 2) / Math.max(2, this.crossTime)
  }

  // ---------- game loop ----------

  private isActive(): boolean {
    if (!this.board || !this.shadows || !this.hawk) return false
    // One rule for every level (LevelGate): on only while the book is open on this level's page.
    return isLevelOn("Bird", this.popUpBook, this.page, this.testWithoutBook)
  }

  private setShown(on: boolean): void {
    for (const s of [this.backdrop, this.bird, this.hawk]) s.visual.enabled = on
    this.fxVisual.enabled = on
  }

  /** The RETRY sign (the same on every level). */
  private retry: RetrySign

  private tick(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.time += dt
    if (!this.isActive()) {
      if (this.state !== "hidden") {
        this.state = "hidden"
        this.bits.length = 0
        this.setShown(false)
        this.retry.hide()
        if (this.sfx) this.sfx.stopBirdAmbient()
      }
      return
    }
    if (this.state === "hidden") {
      startPage()
      this.setShown(true)
      this.makeSky()
      if (this.sfx) this.sfx.startBirdAmbient()
      print("[BirdLevel] Bird: get the little bird across; keep the hawk off it with your hands. 3, 2, 1...")
      this.startCountdown()
    }
    if (this.state === "done") return
    const light = this.shadows.lightAt(0, 0)
    this.lr = light.x
    this.lg = light.y
    this.lb = light.z
    const tint = new vec4(this.lr, this.lg, this.lb, 1)
    for (const s of [this.backdrop, this.bird, this.hawk]) s.mat.mainPass.baseColor = tint

    this.scrollSky(dt)
    switch (this.state) {
      case "countdown":
        if (this.sfx) this.sfx.tickCountdown(this.timer)
        this.timer -= dt
        // The bird waits just off the left edge.
        if (this.timer <= 0) {
          this.state = "flying"
          print("[BirdLevel] Fly!")
        }
        break
      case "flying":
        addPlayTime(dt)
        this.updateBird(dt)
        this.updateHawk(dt)
        this.checkOutcome()
        break
      case "won":
        this.updateBird(dt)
        this.hawkLeave(dt)
        this.timer -= dt
        if (this.timer <= 0) this.finish()
        break
      case "caught":
        this.hawkCarry(dt)
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
    }
    this.updateStreaks(dt)
    this.updateBits(dt)
    this.draw()
    this.retry.update(this.state === "caught" ? this.timer : 0)
  }

  private startCountdown(): void {
    this.laneY = this.board.height * 0.02
    this.bx = -this.halfW - this.birdW
    this.by = this.laneY
    this.bvx = 0
    this.bvy = 0
    this.hawkOn = false
    this.detourY = null
    this.streaks.length = 0
    this.setTex(this.hawk, this.hawkTex[0], true)
    if (this.sfx) this.sfx.resetCountdownTicks()
    this.retry.lower()
    this.state = "countdown"
    this.timer = 3
  }

  /** After a win: the success page has the screen until the page is turned. */
  private finish(): void {
    this.state = "done"
    this.setShown(false)
    showSuccess()
  }

  // ---------- the small bird ----------

  private updateBird(dt: number): void {
    const sp = this.birdSpeed
    // Wants to fly right along its lane, with a little bob.
    const wantVy = (this.laneY + Math.sin(this.time * 2.3) * this.board.height * 0.025 - this.by) * 2.5
    this.bvx += (sp - this.bvx) * Math.min(1, dt * 3)
    this.bvy += (wantVy - this.bvy) * Math.min(1, dt * 4)
    this.bx += this.bvx * dt
    this.by += this.bvy * dt
  }

  // ---------- the hawk ----------

  private launchHawk(): void {
    this.hawkOn = true
    // Off the page, beyond the top left corner of the screen.
    this.hx = -this.halfW - this.hawkW * 0.6
    this.hy = this.halfH + this.hawkW * 0.6
    const sp = this.birdSpeed * this.hawkSpeed
    this.hvx = sp * 0.35
    this.hvy = -sp * 0.6
    this.detourY = null
    if (this.sfx) {
      this.sfx.playHawkCry()
      this.sfx.playWingFlap()
    }
    print("[BirdLevel] The hawk swoops!")
  }

  private updateHawk(dt: number): void {
    if (!this.hawkOn) {
      if (this.bx >= this.halfW * HAWK_LAUNCH) this.launchHawk()
      return
    }
    const sp = this.birdSpeed * this.hawkSpeed
    // Aim at the bird (a touch ahead of it), or at the detour height while going over / under a hand.
    let tx = this.bx + this.bvx * 0.25
    let ty = this.by
    // The claws, not the body, have to reach the bird.
    ty += this.hawkW * HAWK_ASPECT * (HAWK_BODY.v - HAWK_CLAWS.v)
    if (this.detourY !== null) {
      ty = this.detourY
      // Hold back a little while climbing / diving past the hand.
      tx = this.hx + (tx - this.hx) * 0.35
      if (Math.abs(this.hy - this.detourY) < this.hawkR * 0.5 || this.time > this.detourUntil) this.detourY = null
    }
    const dx = tx - this.hx
    const dy = ty - this.hy
    const d = Math.max(0.001, Math.sqrt(dx * dx + dy * dy))
    const want = Math.min(sp, d * 3)
    const steer = this.detourY !== null ? 5 : 2.6
    this.hvx += ((dx / d) * want - this.hvx) * Math.min(1, dt * steer)
    this.hvy += ((dy / d) * want - this.hvy) * Math.min(1, dt * steer)
    this.hx += this.hvx * dt
    this.hy += this.hvy * dt
    if (Math.abs(this.hvx) > sp * 0.15) this.hawkFacing = this.hvx >= 0 ? 1 : -1

    // The hands are a wall: bounce off, then go over or under.
    const push = this.pushOutOfHands(this.hx, this.hy, this.hawkR)
    if (push) {
      this.hx = push[0]
      this.hy = push[1]
      const nx = push[3]
      const ny = push[4]
      const vn = this.hvx * nx + this.hvy * ny
      if (vn < 0) {
        this.hvx -= nx * vn * 1.5
        this.hvy -= ny * vn * 1.5
      }
      if (this.time - this.lastBounce > 0.5) {
        this.lastBounce = this.time
        this.chooseDetour(push[5])
        if (this.sfx) this.sfx.playWingFlap()
      }
    }
  }

  /** Bounced off a hand: pick going over it or under it, whichever is free and nearer the bird's side. */
  private chooseDetour(hand: number): void {
    let minY = 1e9
    let maxY = -1e9
    for (let j = 0; j < JOINT_COUNT; j++) {
      const p = this.shadows.getShadowJoint(hand, j)
      minY = Math.min(minY, p[1] - p[2])
      maxY = Math.max(maxY, p[1] + p[2])
    }
    const margin = this.hawkR + this.board.height * 0.04
    const overY = maxY + margin
    const underY = minY - margin
    const canOver = overY < this.halfH + this.hawkR
    const canUnder = underY > -this.halfH + this.hawkR * 0.6
    let over = this.by >= (minY + maxY) / 2
    if (Math.random() < 0.25) over = !over
    if (over && !canOver) over = false
    else if (!over && !canUnder) over = true
    this.detourY = over ? overY : underY
    this.detourUntil = this.time + 1.6
  }

  private checkOutcome(): void {
    // Caught: the claws reach the bird.
    if (this.hawkOn) {
      const c = this.clawPoint()
      const dx = c[0] - this.bx
      const dy = c[1] - this.by
      if (dx * dx + dy * dy < Math.pow(this.birdR * 1.4, 2)) {
        this.state = "caught"
        this.timer = RETRY_DELAY + 3
        this.retry.raise()
        this.setTex(this.hawk, this.hawkGrabTex, true)
        this.hawkFacing = 1
        print("[BirdLevel] The hawk caught the little bird: fail.")
        if (this.sfx) {
          this.sfx.playBirdShriek()
          this.sfx.playFail()
        }
        this.feathers(this.bx, this.by)
        return
      }
    }
    // Escaped off the right edge.
    if (this.bx > this.halfW + this.birdW * 0.6) {
      this.state = "won"
      pageSolved("bird")
      this.timer = 3
      print("[BirdLevel] The little bird got away: success!")
      if (this.sfx) this.sfx.playSuccess(0.4)
      this.confetti()
    }
  }

  /** Where the hawk's claws are now (board cm). */
  private clawPoint(): number[] {
    const w = this.hawkW
    const h = w * HAWK_ASPECT
    const cu = this.hawkFacing >= 0 ? HAWK_CLAWS.u : 1 - HAWK_CLAWS.u
    const bu = this.hawkFacing >= 0 ? HAWK_BODY.u : 1 - HAWK_BODY.u
    return [this.hx + (cu - bu) * w, this.hy + (HAWK_CLAWS.v - HAWK_BODY.v) * h]
  }

  /** After a win the hawk gives up and climbs away. */
  private hawkLeave(dt: number): void {
    if (!this.hawkOn) return
    const sp = this.birdSpeed * this.hawkSpeed
    this.hvx += (-sp * 0.5 - this.hvx) * Math.min(1, dt * 2)
    this.hvy += (sp * 0.8 - this.hvy) * Math.min(1, dt * 2)
    this.hx += this.hvx * dt
    this.hy += this.hvy * dt
    this.hawkFacing = this.hvx >= 0 ? 1 : -1
  }

  /** Caught: the hawk flies off up and to the right with the bird in its claws. */
  private hawkCarry(dt: number): void {
    const sp = this.birdSpeed * this.hawkSpeed
    this.hvx += (sp * 0.9 - this.hvx) * Math.min(1, dt * 2)
    this.hvy += (sp * 0.45 - this.hvy) * Math.min(1, dt * 2)
    this.hx += this.hvx * dt
    this.hy += this.hvy * dt
    this.hawkFacing = 1
  }

  /**
   * Pushes a circle out of every hand bone it overlaps. Returns null if it touched nothing, else
   * [x, y, normal x of the push, normal x, normal y, hand] for the deepest contact.
   */
  private pushOutOfHands(x: number, y: number, r: number): number[] | null {
    let hit: number[] | null = null
    for (let hand = 0; hand < 2; hand++) {
      if (!this.shadows.isHandShown(hand)) continue
      for (const [ia, ib] of BONES) {
        const a = this.shadows.getShadowJoint(hand, ia)
        const b = this.shadows.getShadowJoint(hand, ib)
        const ex = b[0] - a[0]
        const ey = b[1] - a[1]
        const l2 = ex * ex + ey * ey
        const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2)) : 0
        const qx = a[0] + ex * t
        const qy = a[1] + ey * t
        const rr = Math.max(0.3, Math.min(a[2], b[2])) + r
        let nx = x - qx
        let ny = y - qy
        const d2 = nx * nx + ny * ny
        if (d2 >= rr * rr) continue
        const d = Math.sqrt(d2)
        if (d > 1e-4) {
          nx /= d
          ny /= d
        } else {
          nx = -1
          ny = 0
        }
        x = qx + nx * rr
        y = qy + ny * rr
        hit = [x, y, nx, nx, ny, hand]
      }
    }
    if (hit) {
      hit[0] = x
      hit[1] = y
    }
    return hit
  }

  // ---------- the sky ----------

  private makeSky(): void {
    this.clouds.length = 0
    for (let i = 0; i < 9; i++) {
      const near = i % 3 === 0
      this.clouds.push(this.newCloud(-this.halfW + Math.random() * this.board.width * 1.3, near))
    }
    this.makeFlock()
    // The ground: just above where the light gives out.
    this.groundY = 0
    while (this.groundY > -this.halfH && this.shadows.visibilityAt(0, this.groundY - 1) > GROUND_LIGHT) this.groundY -= 1
    this.cityX = -this.halfW
    this.houses.length = 0
    let x = -this.halfW - Math.random() * 10
    while (x < this.halfW + this.board.height * 0.4) {
      const house = {x, w: 0, h: 0, kind: -1, flip: false}
      this.newHouse(house, x, this.houses.length > 0 ? this.houses[this.houses.length - 1].kind : -1)
      this.houses.push(house)
      x = this.nextHouseX(house)
    }
  }

  /** The migrating flock: ragged arrowheads, one behind another, already part of the way across. */
  private makeFlock(): void {
    const H = this.board.height
    this.flock.length = 0
    this.flockLength = 0
    const perArrow = 8
    for (let i = 0; i < FLOCK_COUNT; i++) {
      const arrow = Math.floor(i / perArrow)
      const k = i % perArrow
      const row = Math.ceil(k / 2)
      const arm = k % 2 === 0 ? 1 : -1
      const dx = -H * (arrow * 0.27 + row * 0.05 + Math.random() * 0.02)
      const dy = H * ((arrow % 2) * 0.09 + arm * row * 0.03 + (Math.random() - 0.5) * 0.016)
      this.flock.push({dx, dy, w: H * FLOCK_SIZE * (0.75 + Math.random() * 0.5), ph: Math.random() * 4})
      this.flockLength = Math.max(this.flockLength, -dx + H * FLOCK_SIZE)
    }
    this.flockX = -this.halfW * 0.35
    this.flockY = this.halfH * (0.3 + Math.random() * 0.15)
  }

  private newCloud(x: number, near: boolean): Cloud {
    const H = this.board.height
    const w = H * (near ? 0.26 + Math.random() * 0.12 : 0.16 + Math.random() * 0.1)
    // Clouds keep to the sky above the bottom scenery.
    const y = -this.halfH * 0.1 + Math.random() * this.halfH * 0.85
    const speed = this.birdSpeed * (near ? 0.55 + Math.random() * 0.2 : 0.28 + Math.random() * 0.15)
    return {x, y, w, speed, near}
  }

  /** Makes `house` a new one at x: any kind but `notKind` (its neighbour's). */
  private newHouse(house: House, x: number, notKind: number): void {
    const kinds = HOUSE_ART.length
    let kind = Math.floor(Math.random() * kinds)
    if (kind === notKind) kind = (kind + 1 + Math.floor(Math.random() * (kinds - 1))) % kinds
    const art = HOUSE_ART[kind]
    house.x = x
    house.h = this.board.height * (HOUSE_HEIGHT + (Math.random() * 2 - 1) * HOUSE_VARY)
    house.w = (house.h * (art[2] - art[0])) / (art[3] - art[1])
    house.kind = kind
    house.flip = Math.random() < 0.5
  }

  /** Where the house after this one goes: a small gap on. */
  private nextHouseX(house: House): number {
    return house.x + house.w + this.board.height * (0.03 + Math.random() * 0.1)
  }

  private scrollSky(dt: number): void {
    const sp = this.birdSpeed
    for (const c of this.clouds) {
      c.x -= c.speed * dt
      if (c.x + c.w < -this.halfW - 4) {
        const n = this.newCloud(this.halfW + 4 + Math.random() * this.board.width * 0.3, c.near)
        c.x = n.x
        c.y = n.y
        c.w = n.w
        c.speed = n.speed
      }
    }
    // The flock goes the other way; once it has all gone off to the right it comes round again.
    this.flockX += sp * FLOCK_SPEED * dt
    if (this.flockX - this.flockLength > this.halfW) this.flockX = -this.halfW
    const length = this.board.width * CITY_LENGTH
    this.cityX -= sp * CITY_SPEED * dt
    if (this.cityX <= -this.halfW - length) this.cityX += length
    for (const h of this.houses) h.x -= sp * HOUSE_SPEED * dt
    // The row is in order, left to right: one that has gone by joins the far end as a new house.
    while (this.houses.length > 1 && this.houses[0].x + this.houses[0].w < -this.halfW) {
      const last = this.houses[this.houses.length - 1]
      const h = this.houses.shift()
      this.newHouse(h, this.nextHouseX(last), last.kind)
      this.houses.push(h)
    }
  }

  // ---------- speed lines ----------

  private updateStreaks(dt: number): void {
    const flying = this.state === "flying" || this.state === "won"
    if (flying) this.streakAccBird = this.emitStreaks(this.streakAccBird, dt, this.bx, this.by, this.bvx, this.bvy, this.birdW, 1)
    if (this.hawkOn && this.state !== "countdown") {
      this.streakAccHawk = this.emitStreaks(this.streakAccHawk, dt, this.hx, this.hy, this.hvx, this.hvy, this.hawkW, 1.6)
    }
    let w = 0
    for (let i = 0; i < this.streaks.length; i++) {
      const s = this.streaks[i]
      s.age += dt
      if (s.age >= s.life) continue
      s.x += s.vx * dt
      s.y += s.vy * dt
      this.streaks[w++] = s
    }
    this.streaks.length = w
  }

  /** Spawns speed lines off the back of a bird flying at (vx, vy); returns the leftover spawn time. */
  private emitStreaks(acc: number, dt: number, x: number, y: number, vx: number, vy: number, size: number, k: number): number {
    const sp = Math.sqrt(vx * vx + vy * vy)
    if (sp < this.birdSpeed * 0.3) return 0
    const dx = vx / sp
    const dy = vy / sp
    acc += dt * 22 * k
    while (acc >= 1) {
      acc -= 1
      // From somewhere across the bird's back edge, lagging behind it.
      const side = (Math.random() - 0.5) * size * 0.5
      const back = size * (0.35 + Math.random() * 0.15)
      this.streaks.push({
        x: x - dx * back - dy * side,
        y: y - dy * back + dx * side,
        vx: -dx * sp * 0.25,
        vy: -dy * sp * 0.25,
        dx, dy,
        len: size * (0.18 + Math.random() * 0.22) * Math.min(1.4, sp / this.birdSpeed / 1.5 + 0.4),
        age: 0,
        life: 0.22 + Math.random() * 0.2
      })
    }
    return acc
  }

  /** Speed lines: thin strokes that fade and shrink toward their tail. */
  private drawStreaks(): void {
    for (const s of this.streaks) {
      const k = 1 - s.age / s.life
      const len = s.len * (0.5 + 0.5 * k)
      const shade = 1 - 0.6 * k
      this.line(s.x, s.y, s.x - s.dx * len, s.y - s.dy * len, 0.5 * (0.4 + 0.6 * k), shade)
    }
  }

  // ---------- bits ----------

  private feathers(x: number, y: number): void {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 8 + Math.random() * 14
      this.bits.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 6, age: 0, life: 1.6 + Math.random(),
        s: 0.5 + Math.random() * 0.5, shade: 0.55, a: Math.random() * 3, spin: (Math.random() - 0.5) * 8,
        ph: Math.random() * 6
      })
    }
  }

  private confetti(): void {
    const x = this.halfW - 6
    const y = this.by
    for (let i = 0; i < 50; i++) {
      const a = Math.PI * (0.6 + Math.random() * 0.8)
      const sp = 30 + Math.random() * 35
      this.bits.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8 + 20, age: 0, life: 3 + Math.random() * 1.5,
        s: 0.5 + Math.random() * 0.5, shade: 0.15 + Math.random() * 0.45, a: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 14, ph: Math.random() * Math.PI * 2
      })
    }
  }

  private updateBits(dt: number): void {
    let w = 0
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i]
      b.age += dt
      if (b.age >= b.life) continue
      b.vx *= Math.exp(-2.2 * dt)
      b.vy = b.vy * Math.exp(-2.2 * dt) - 30 * dt
      b.x += (b.vx + Math.sin(this.time * 6 + b.ph) * 4) * dt
      b.y += b.vy * dt
      b.a += b.spin * dt
      this.bits[w++] = b
    }
    this.bits.length = w
  }

  // ---------- drawing ----------

  private setTex(s: Sprite, tex: Texture, hawk: boolean): void {
    if (!tex) return
    if (hawk) {
      if (this.hawkTexShowing === tex) return
      this.hawkTexShowing = tex
    } else {
      if (this.birdTexShowing === tex) return
      this.birdTexShowing = tex
    }
    s.mat.mainPass.baseTex = tex
  }

  /** A textured quad centred on (cx, cy), w wide; flip mirrors it left-right. */
  private quad(cx: number, cy: number, w: number, h: number, flip: boolean, z: number): void {
    const i = this.sv.length / FLOATS_PER_VERTEX
    const u0 = flip ? 1 : 0
    const u1 = flip ? 0 : 1
    pushVertex(this.sv, cx - w / 2, cy - h / 2, z, u0, 0, 1, 1, 1, 1)
    pushVertex(this.sv, cx + w / 2, cy - h / 2, z, u1, 0, 1, 1, 1, 1)
    pushVertex(this.sv, cx + w / 2, cy + h / 2, z, u1, 1, 1, 1, 1, 1)
    pushVertex(this.sv, cx - w / 2, cy + h / 2, z, u0, 1, 1, 1, 1, 1)
    this.si.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  /** One picture of the background texture, cut off at the screen's left and right edges. */
  private art(a: number[], x0: number, x1: number, y0: number, y1: number, flip: boolean, z: number): void {
    const left = Math.max(x0, -this.halfW)
    const right = Math.min(x1, this.halfW)
    if (right <= left) return
    // Half a pixel in, so its neighbours in the texture don't bleed into it.
    const a0 = (flip ? a[2] - 0.5 : a[0] + 0.5) / ATLAS
    const a1 = (flip ? a[0] + 0.5 : a[2] - 0.5) / ATLAS
    const u0 = a0 + ((a1 - a0) * (left - x0)) / (x1 - x0)
    const u1 = a0 + ((a1 - a0) * (right - x0)) / (x1 - x0)
    const v0 = 1 - (a[3] - 0.5) / ATLAS
    const v1 = 1 - (a[1] + 0.5) / ATLAS
    const i = this.sv.length / FLOATS_PER_VERTEX
    pushVertex(this.sv, left, y0, z, u0, v0, 1, 1, 1, 1)
    pushVertex(this.sv, right, y0, z, u1, v0, 1, 1, 1, 1)
    pushVertex(this.sv, right, y1, z, u1, v1, 1, 1, 1, 1)
    pushVertex(this.sv, left, y1, z, u0, v1, 1, 1, 1, 1)
    this.si.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  /** The background: the clouds, the skyline, the houses and their ground. */
  private drawBackdrop(): void {
    const z = 0.04
    // The flock is lighter than everything else, so (darkest wins) all of it goes behind.
    for (const b of this.flock) {
      const x = this.flockX + b.dx
      const y = this.flockY + b.dy + Math.sin(this.time * 1.3 + b.ph) * b.w * 0.15
      const h = (b.w * 39) / 48 / 2
      const f = Math.floor(this.time * 7 + b.ph) % FLOCK_ART.length
      this.art(FLOCK_ART[f], x - b.w, x, y - h, y + h, false, z)
    }
    for (const c of this.clouds) {
      const h = (c.w * CLOUD_ASPECT) / 2
      this.art(c.near ? CLOUD_NEAR_ART : CLOUD_FAR_ART, c.x, c.x + c.w, c.y - h, c.y + h, false, z)
    }
    const g = this.groundY
    const length = this.board.width * CITY_LENGTH
    const tall = (length * (CITY_ART[3] - CITY_ART[1])) / (CITY_ART[2] - CITY_ART[0])
    for (let x = this.cityX; x < this.halfW; x += length) this.art(CITY_ART, x, x + length, g, g + tall, false, z)
    this.art(CITY_INK, -this.halfW, this.halfW, -this.halfH, g, false, z)
    const street = g - this.board.height * HOUSE_HEIGHT * HOUSE_DROP
    // The houses stand a little way into the ground, which hides their uneven bottom edges.
    for (const h of this.houses) this.art(HOUSE_ART[h.kind], h.x, h.x + h.w, street - h.h * 0.04, street + h.h * 0.96, h.flip, z)
    if (street > -this.halfH) this.art(GROUND_ART, -this.halfW, this.halfW, -this.halfH, street, false, z)
    this.flush(this.backdrop)
  }

  private flush(s: Sprite): void {
    replaceMesh(s.builder, this.sv, this.si)
    this.sv.length = 0
    this.si.length = 0
  }

  private draw(): void {
    this.drawBackdrop()

    // The small bird (hidden once the hawk has it).
    if (this.state !== "caught" && this.state !== "hidden") {
      const f = Math.floor(this.time * 12) % this.birdTex.length
      this.setTex(this.bird, this.birdTex[f], false)
      // On the back layer: seen from the eyes, it lines up with the play paper's middle.
      const eye = this.board.worldToLocal(WorldCameraFinderProvider.getInstance().getWorldPosition())
      const dist = Math.max(20, Math.abs(eye.z))
      const k = (dist + BIRD_DEPTH) / dist
      const z = 0.05 - BIRD_DEPTH * (eye.z >= 0 ? 1 : -1)
      const w = this.birdW * k
      this.quad(eye.x * (1 - k) + this.bx * k, eye.y * (1 - k) + this.by * k, w, w * BIRD_ASPECT, false, z)
    }
    this.flush(this.bird)

    // The hawk.
    if (this.hawkOn) {
      if (this.state !== "caught") {
        const f = Math.floor(this.time * 9) % this.hawkTex.length
        this.setTex(this.hawk, this.hawkTex[f], true)
      }
      const w = this.hawkW
      const h = w * HAWK_ASPECT
      // Placed by its body centre.
      const bu = this.hawkFacing >= 0 ? HAWK_BODY.u : 1 - HAWK_BODY.u
      const cx = this.hx + (0.5 - bu) * w
      const cy = this.hy + (0.5 - HAWK_BODY.v) * h
      this.quad(cx, cy, w, h, this.hawkFacing < 0, 0.11)
    }
    this.flush(this.hawk)

    // Speed lines, confetti and the countdown in the vertex-colour mesh (no draw call while there are none).
    this.verts.length = 0
    this.idx.length = 0
    this.drawStreaks()
    for (const b of this.bits) {
      const c = Math.cos(b.a)
      const s = Math.sin(b.a)
      const hw = b.s * 0.6
      const hh = b.s * 0.35 * Math.abs(Math.cos(this.time * 7 + b.ph))
      const q = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [b.x + x * c - y * s, b.y + x * s + y * c])
      this.poly(q, b.shade)
    }
    if (this.state === "countdown") {
      drawCountdown(this.verts, this.idx, this.board, new vec3(this.lr, this.lg, this.lb), this.timer, this.digitHeight)
    }
    const any = this.idx.length > 0
    if (any) replaceMesh(this.fxBuilder, this.verts, this.idx)
    if (this.fxVisual.enabled !== any) this.fxVisual.enabled = any
  }

  private line(x0: number, y0: number, x1: number, y1: number, thick: number, shade: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
    const nx = (-dy / len) * thick * 0.5
    const ny = (dx / len) * thick * 0.5
    this.poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], shade)
  }

  /** Shadow colour: the lamp's light darkened to `shade` (1 = no shadow; keeps its hue under Min blending). */
  private vertex(x: number, y: number, shade: number): number {
    const i = this.verts.length / FLOATS_PER_VERTEX
    pushVertex(this.verts, x, y, 0.12, 0, 0, this.lr * shade, this.lg * shade, this.lb * shade, 1)
    return i
  }

  private poly(pts: number[][], shade: number): void {
    const first = this.vertex(pts[0][0], pts[0][1], shade)
    let prev = this.vertex(pts[1][0], pts[1][1], shade)
    for (let i = 2; i < pts.length; i++) {
      const cur = this.vertex(pts[i][0], pts[i][1], shade)
      this.tri(first, prev, cur)
      prev = cur
    }
  }

  private tri(a: number, b: number, c: number): void {
    const ax = this.verts[a * FLOATS_PER_VERTEX]
    const ay = this.verts[a * FLOATS_PER_VERTEX + 1]
    const bx = this.verts[b * FLOATS_PER_VERTEX]
    const by = this.verts[b * FLOATS_PER_VERTEX + 1]
    const cx = this.verts[c * FLOATS_PER_VERTEX]
    const cy = this.verts[c * FLOATS_PER_VERTEX + 1]
    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (cross >= 0) this.idx.push(a, b, c)
    else this.idx.push(a, c, b)
  }
}

/** The hand shadow's bones: each finger chain from the wrist, and around the palm. */
const BONES: number[][] = (() => {
  const pairs: number[][] = []
  for (const s of FINGER_STARTS) {
    const chain = [0, s, s + 1, s + 2, s + 3, s + 4]
    for (let i = 0; i < chain.length - 1; i++) pairs.push([chain[i], chain[i + 1]])
  }
  for (let i = 0; i < PALM_LOOP.length; i++) pairs.push([PALM_LOOP[i], PALM_LOOP[(i + 1) % PALM_LOOP.length]])
  return pairs
})()
