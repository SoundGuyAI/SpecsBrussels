/**
 * PopUpBookEndFinale: the wall shadow of The End pop-up, drawn in pieces (THE END and the five team figures) so it
 * can end with a joke: FINALE_DELAY seconds after the page has opened, a rock's shadow rolls in from the left, smacks
 * into the figures one after another and they scatter, tumbling off the wall. THE END stays. Turning away from the
 * page and back puts everyone back on their feet for another go.
 *
 * Built by PopUpBookBuilder for the card marked `finale` (its own wall shadow is switched off); the pieces are cut
 * from the card's shadow picture (shadowSlot) with its shadowScale / shadowX. Not under the shadow band, so the
 * book's shadow switch-off leaves it alone.
 * @inputs: none (configured through init()).
 */
import {LAYOUT, SHADOW} from "./PopUpBookSceneContracts"
import {cardQuad, toRenderMesh} from "./PopUpBookMeshBuilder"
import {PopUpBookPopUpCard} from "./PopUpBookPopUpCard"
import {bookRuntime} from "./PopUpBookRuntime"
import {makeTextureSilhouette} from "./PopUpBookShadowQuad"

/** Seconds after the page is fully open before the rock comes in. */
const FINALE_DELAY = 2
/** Parts of the shadow picture (Cover/end-shadow.png, u right / v up): the title, and the figures' band. */
const TITLE_UV = [0.0846, 0.7081, 0.8952, 0.9349]
const FIGURES_V1 = 0.7022
const FIGURE_COUNT = 5
/** Picture columns of the figures: 8 px padding, then 600 px each, of 3016. */
const FIGURE_U0 = 8 / 3016
const FIGURE_DU = 600 / 3016
/** Rock: radius, start speed and the fall (cm, cm/s, cm/s²). */
const ROCK_R = 7
const ROCK_SPEED = 95
const GRAVITY = -160
const SHADE = 0.85

interface Piece {
  pivot: SceneObject
  tr: Transform
  vis: RenderMeshVisual
  /** Bottom-left corner and size, as fractions of the whole shadow. */
  u0: number
  v0: number
  du: number
  dv: number
  flying: boolean
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  spin: number
}

@component
export class PopUpBookEndFinale extends BaseScriptComponent {
  private card: PopUpBookPopUpCard
  private spread = -1
  private scale = 1
  private shadowX = 0
  private title: Piece
  private figures: Piece[] = []
  private rock: Piece
  private open = 0
  private rockOut = false

  onAwake(): void {
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  init(card: PopUpBookPopUpCard, material: Material, art: Texture, spread: number): void {
    this.card = card
    this.spread = spread
    this.scale = card.def.shadowScale || 1
    this.shadowX = card.def.shadowX || 0
    this.title = this.piece("Title", material, art, TITLE_UV)
    for (let i = 0; i < FIGURE_COUNT; i++) {
      const u0 = FIGURE_U0 + i * FIGURE_DU
      this.figures.push(this.piece("Figure" + i, material, art, [u0, 0, u0 + FIGURE_DU, FIGURES_V1]))
    }
    this.rock = this.piece("Rock", material, rockTexture(), [0, 0, 1, 1])
    this.reset()
  }

  /** A shadow piece: a quad standing on its bottom edge, under a pivot at its middle (so it can tumble). */
  private piece(name: string, material: Material, art: Texture, uv: number[]): Piece {
    const pivot = global.scene.createSceneObject(name)
    pivot.setParent(this.getSceneObject())
    const q = global.scene.createSceneObject(name + "Quad")
    q.setParent(pivot)
    q.getTransform().setLocalPosition(new vec3(0, -0.5, 0))
    const vis = q.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mesh = toRenderMesh(cardQuad(1, 1, new vec4(1, 1, 1, 1)))
    const mat = material.clone()
    // A hole in the wall's light, like every pop-up shadow (PopUpBookShadowQuad).
    mat.mainPass.blendMode = BlendMode.Min
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    const isRock = name === "Rock"
    mat.mainPass.baseTex = isRock ? art : makeTextureSilhouette(art, SHADE, uv) || art
    try {
      const sampler = (mat.mainPass.samplers as any).baseTex as SamplerWrapper
      if (sampler) sampler.wrap = WrapMode.ClampToEdge
    } catch (e) {
      // Older materials without a named baseTex sampler: keep the default.
    }
    vis.mainMaterial = mat
    vis.setRenderOrder(6)
    return {
      pivot, tr: pivot.getTransform(), vis,
      u0: uv[0], v0: uv[1], du: uv[2] - uv[0], dv: uv[3] - uv[1],
      flying: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0
    }
  }

  /** Everyone back in place, rock waiting off to the left. */
  private reset(): void {
    this.open = 0
    this.rockOut = false
    for (const f of this.figures) f.flying = false
    this.rock.flying = false
  }

  private show(p: Piece, on: boolean): void {
    if (p.vis.enabled !== on) p.vis.enabled = on
  }

  private tick(): void {
    if (!this.card) return
    const s = this.card.getShadowState()
    const here = bookRuntime.openSpread === this.spread && s.rise > 0.03
    if (!here) {
      this.show(this.title, false)
      for (const f of this.figures) this.show(f, false)
      this.show(this.rock, false)
      if (bookRuntime.openSpread !== this.spread) this.reset()
      return
    }
    const dt = Math.min(0.05, getDeltaTime())
    // The whole shadow's rectangle, as PopUpBookShadowQuad works it out.
    const k = SHADOW.factor * SHADOW.magnify * this.scale
    const sinR = Math.sin(s.rise * Math.PI / 2)
    const W = s.widthCm * Math.abs(Math.cos(s.turnRad)) * k
    const H = s.heightCm * sinR * k
    const X = this.shadowX
    const Y = LAYOUT.shadowBottomY + s.gapCm * sinR * k
    const z = LAYOUT.bandZ

    this.place(this.title, X, Y, W, H, z)
    for (const f of this.figures) {
      if (!f.flying) this.place(f, X, Y, W, H, z)
      else this.fly(f, dt, z)
      this.show(f, !f.flying || f.y > Y - 80)
    }
    this.show(this.title, true)

    if (s.rise > 0.98) this.open += dt
    if (!this.rockOut && this.open > FINALE_DELAY) {
      // In from the left, low, rolling.
      this.rockOut = true
      const r = this.rock
      r.flying = true
      r.x = X - W / 2 - 25
      r.y = Y + H * 0.45
      r.vx = ROCK_SPEED
      r.vy = 20
      r.rot = 0
      print("[EndFinale] Here comes the rock!")
    }
    const r = this.rock
    if (r.flying) {
      r.vy += GRAVITY * dt
      r.x += r.vx * dt
      r.y += r.vy * dt
      // Bounces along the shadow's baseline, rolling.
      if (r.y - ROCK_R < Y) {
        r.y = Y + ROCK_R
        r.vy = Math.abs(r.vy) * 0.45
      }
      r.rot -= (r.vx * dt) / ROCK_R
      for (const f of this.figures) {
        if (f.flying) continue
        const fx = X + (f.u0 + f.du / 2 - 0.5) * W
        if (r.x + ROCK_R > fx - f.du * W * 0.25) this.knock(f, fx, Y + (f.v0 + f.dv / 2) * H, r)
      }
      r.tr.setWorldPosition(new vec3(r.x, r.y, z))
      r.tr.setWorldRotation(quat.angleAxis(r.rot, vec3.forward()))
      r.tr.setWorldScale(new vec3(ROCK_R * 2, ROCK_R * 2, 1))
      const gone = r.x - ROCK_R > X + W / 2 + 60
      this.show(r, !gone)
      if (gone) r.flying = false
    } else {
      this.show(r, false)
    }
  }

  /** A piece at its place in the standing shadow. */
  private place(p: Piece, X: number, Y: number, W: number, H: number, z: number): void {
    p.x = X + (p.u0 + p.du / 2 - 0.5) * W
    p.y = Y + (p.v0 + p.dv / 2) * H
    p.tr.setWorldPosition(new vec3(p.x, p.y, z))
    p.tr.setWorldRotation(quat.quatIdentity())
    p.tr.setWorldScale(new vec3(Math.max(0.01, p.du * W), Math.max(0.01, p.dv * H), 1))
  }

  /** Hit by the rock: off it goes, up and away to the right, spinning. The rock loses a little speed. */
  private knock(f: Piece, x: number, y: number, r: Piece): void {
    f.flying = true
    f.x = x
    f.y = y
    f.vx = r.vx * (0.6 + Math.random() * 0.5) + 10
    f.vy = 55 + Math.random() * 45
    f.rot = 0
    f.spin = -(3 + Math.random() * 5)
    r.vx *= 0.88
    r.vy = Math.max(r.vy, 25)
  }

  private fly(f: Piece, dt: number, z: number): void {
    f.vy += GRAVITY * dt
    f.x += f.vx * dt
    f.y += f.vy * dt
    f.rot += f.spin * dt
    f.tr.setWorldPosition(new vec3(f.x, f.y, z))
    f.tr.setWorldRotation(quat.angleAxis(f.rot, vec3.forward()))
  }
}

/** A lumpy rock silhouette: dark inside, white outside (Min blending makes it a shadow). */
function rockTexture(): Texture {
  const n = 128
  const tex = ProceduralTextureProvider.createWithFormat(n, n, TextureFormat.RGBA8Unorm)
  const px = new Uint8Array(n * n * 4)
  const bumps = [0.0, 0.9, 1.7, 2.6, 3.3, 4.2, 5.1, 5.8]
  const ink = Math.round(255 * (1 - SHADE))
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1
      const v = (y + 0.5) / n * 2 - 1
      const a = Math.atan2(v, u)
      let edge = 0.86
      for (let i = 0; i < bumps.length; i++) edge += 0.035 * Math.cos(3 * a + bumps[i] * (i + 1))
      const inside = Math.sqrt(u * u + v * v) < Math.min(0.97, edge)
      const c = inside ? ink : 255
      const i4 = (y * n + x) * 4
      px[i4] = c
      px[i4 + 1] = c
      px[i4 + 2] = c
      px[i4 + 3] = 255
    }
  }
  ;(tex.control as ProceduralTextureProvider).setPixels(0, 0, n, n, px)
  return tex
}
