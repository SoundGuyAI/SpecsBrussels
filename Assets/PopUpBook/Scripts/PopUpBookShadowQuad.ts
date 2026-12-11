/**
 * PopUpBookShadowQuad: wall shadow for one pop-up. Black via alpha, unlit, no blur, front-facing.
 * Height from rise, sideways position from hinge, both times SHADOW.factor; width scaled by cos(turn).
 * Standing pop-ups cast; flat/closed ones are hidden.
 * Level title cards use a text silhouette so the level name appears as a shadow on the wall.
 * @inputs: none (configured through init() by PopUpBookBuilder).
 */
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {LAYOUT, SHADOW} from "./PopUpBookSceneContracts"
import {cardQuad, toRenderMesh} from "./PopUpBookMeshBuilder"
import {PopUpBookPopUpCard} from "./PopUpBookPopUpCard"

/** Tiny 5x7 uppercase glyphs for shadow labels (1 = ink). Space and unknown chars are blank. */
const FONT: {[ch: string]: string[]} = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10001", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"]
}

/**
 * Silhouette texture: black inside the shape, white outside.
 * Prefer `shadowLabel` text; otherwise rounded-rect (or legacy portal/profile ids).
 */
function makeSilhouette(id: string, shadowLabel?: string): Texture {
  if (shadowLabel && shadowLabel.trim().length > 0) return makeLabelSilhouette(shadowLabel)
  const n = 256
  const tex = ProceduralTextureProvider.createWithFormat(n, n, TextureFormat.RGBA8Unorm)
  const px = new Uint8Array(n * n * 4)
  const key = id.toLowerCase()
  const isProfile = key.indexOf("profile") >= 0
  const isPortal = key.indexOf("portal") >= 0
  const hit = (u: number, v: number): boolean => {
    if (isProfile) return u * u + v * v <= 0.9
    if (isPortal) return Math.abs(u) <= 0.8 && (v <= 0.2 || u * u + (v - 0.2) * (v - 0.2) <= 0.64)
    const r = 0.18
    const ax = Math.max(0, Math.abs(u) - (0.92 - r))
    const ay = Math.max(0, Math.abs(v) - (0.92 - r))
    return ax * ax + ay * ay <= r * r
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let cover = 0
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const u = (x + (sx + 0.5) / 2) / n * 2 - 1
          const v = (y + (sy + 0.5) / 2) / n * 2 - 1
          if (hit(u, v)) cover++
        }
      }
      const c = Math.round(255 * (1 - cover / 4))
      const i = (y * n + x) * 4
      px[i] = c
      px[i + 1] = c
      px[i + 2] = c
      px[i + 3] = 255
    }
  }
  ;(tex.control as ProceduralTextureProvider).setPixels(0, 0, n, n, px)
  return tex
}

/** Renders uppercase label glyphs into a Min-blend silhouette (ink = black hole in the light pool). */
function makeLabelSilhouette(label: string): Texture {
  const text = label.toUpperCase().replace(/\n/g, " ").trim()
  const chars = text.split("")
  const gw = 5
  const gh = 7
  const gap = 1
  const cols = chars.length * (gw + gap) - gap
  const rows = gh
  const pad = 2
  const scale = 6
  const w = (cols + pad * 2) * scale
  const h = (rows + pad * 2) * scale
  const tex = ProceduralTextureProvider.createWithFormat(w, h, TextureFormat.RGBA8Unorm)
  const px = new Uint8Array(w * h * 4)
  px.fill(255)

  const inkAt = (cx: number, cy: number): boolean => {
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return false
    const ci = Math.floor(cx / (gw + gap))
    const lx = cx - ci * (gw + gap)
    if (lx >= gw) return false
    const ch = chars[ci]
    const glyph = FONT[ch] || FONT[" "]
    return glyph[cy].charAt(lx) === "1"
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = Math.floor(x / scale) - pad
      const cy = Math.floor(y / scale) - pad
      const ink = inkAt(cx, cy)
      const i = (y * w + x) * 4
      const c = ink ? 0 : 255
      px[i] = c
      px[i + 1] = c
      px[i + 2] = c
      px[i + 3] = 255
    }
  }
  ;(tex.control as ProceduralTextureProvider).setPixels(0, 0, w, h, px)
  return tex
}

/**
 * Silhouette from artwork: the texture's alpha becomes the shadow shape (black-ish inside, white outside).
 * shade 0..1 = how dark the shape is, so far layers read as misty grey and near ones as solid black.
 * Returns null when the texture can't be read back (e.g. GPU-compressed); the caller falls back.
 */
export function makeTextureSilhouette(art: Texture, shade: number, uv: number[] = [0, 0, 1, 1]): Texture | null {
  try {
    const src = ProceduralTextureProvider.createFromTexture(art)
    const sw = src.getWidth()
    const sh = src.getHeight()
    const srcPx = new Uint8Array(sw * sh * 4)
    ;(src.control as ProceduralTextureProvider).getPixels(0, 0, sw, sh, srcPx)
    // Only the card's part of the artwork (same uvRect as the card), so the shadow matches the card.
    const [u0, v0, u1, v1] = uv
    const cw = Math.max(1, (u1 - u0) * sw)
    const ch = Math.max(1, (v1 - v0) * sh)
    const w = 256
    const h = Math.max(1, Math.min(1024, Math.round(w * ch / cw)))
    const tex = ProceduralTextureProvider.createWithFormat(w, h, TextureFormat.RGBA8Unorm)
    const px = new Uint8Array(w * h * 4)
    const ink = Math.max(0, Math.min(1, shade)) * 255
    for (let y = 0; y < h; y++) {
      const syi = Math.min(sh - 1, Math.floor(v0 * sh + (y + 0.5) * ch / h))
      for (let x = 0; x < w; x++) {
        const sxi = Math.min(sw - 1, Math.floor(u0 * sw + (x + 0.5) * cw / w))
        const a = srcPx[(syi * sw + sxi) * 4 + 3] / 255
        const c = Math.round(255 - a * ink)
        const i = (y * w + x) * 4
        px[i] = c
        px[i + 1] = c
        px[i + 2] = c
        px[i + 3] = 255
      }
    }
    ;(tex.control as ProceduralTextureProvider).setPixels(0, 0, w, h, px)
    return tex
  } catch (e) {
    print("[PopUpBook] artwork shadow unavailable, using a card shape: " + e)
    return null
  }
}

@component
export class PopUpBookShadowQuad extends BaseScriptComponent {
  private card: PopUpBookPopUpCard
  private tr: Transform
  private obj: SceneObject
  private bookCenterX: number = 0
  private vis: RenderMeshVisual
  private artShadow: boolean = false
  /** Back-layer shadows: where the eye was when the shadow came up. */
  private eye: vec3 = vec3.zero()

  onAwake(): void {
    this.obj = this.getSceneObject()
    this.tr = this.obj.getTransform()
    this.createEvent("UpdateEvent").bind(() => this.sync())
  }

  /** `shadowArt`: a picture made for the wall (the card's shadowSlot), used in place of the card's own artwork. */
  init(card: PopUpBookPopUpCard, material: Material, bookCenterX: number, shadowArt: Texture | null = null): void {
    this.card = card
    this.bookCenterX = bookCenterX
    const vis = this.obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mesh = toRenderMesh(cardQuad(1, 1, new vec4(1, 1, 1, 1)))
    // Additive display: a shadow is a hole in the wall's light pool. Min blend keeps the darker value,
    // so black (shape) removes the pool's light and white (outside the shape) leaves it untouched.
    const mat = material.clone()
    // A back layer is pale: Multiply dims the light but keeps its colour (Min would leave a flat grey tint).
    mat.mainPass.blendMode = card.def.shadowDepth ? BlendMode.Multiply : BlendMode.Min
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    const art = card.def.shadowShade !== undefined ? shadowArt || card.getShadowState().texture : null
    this.artShadow = !!art
    mat.mainPass.baseTex = (art && makeTextureSilhouette(art, card.def.shadowShade, card.def.uvRect)) ||
      makeSilhouette(card.def.id, card.def.shadowLabel)
    // Clamp, don't wrap: with repeat, filtering bleeds the opposite edge in (the dark cut column through the
    // cat showed as a thin line on the far edge, and the opaque ground rows as a line along the top).
    try {
      const sampler = (mat.mainPass.samplers as any).baseTex as SamplerWrapper
      if (sampler) sampler.wrap = WrapMode.ClampToEdge
    } catch (e) {
      // Older materials without a named baseTex sampler: keep the default.
    }
    vis.mainMaterial = mat
    // Own layer: wall 4 < Shadow Play lamp patch 5 < pop-up shadows 6 < hand shadows 7 < cards 10.
    // Sharing an order with the lamp patch let the two swap draw order frame to frame (shadows flickering away).
    vis.setRenderOrder(6)
    vis.enabled = false
    this.vis = vis
  }

  private sync(): void {
    if (!this.card) return
    const s = this.card.getShadowState()
    const k = SHADOW.factor * SHADOW.magnify * (this.card.def.shadowScale || 1)
    const standing = s.rise > 0.03
    if (this.vis.enabled !== standing) {
      this.vis.enabled = standing
      const cam = this.card.def.shadowDepth ? WorldCameraFinderProvider.getInstance() : null
      if (cam) this.eye = cam.getWorldPosition()
    }
    if (!standing) return
    const sinR = Math.sin(s.rise * Math.PI / 2)
    // Text labels read better a bit wider on the wall.
    const labelBoost = this.card.def.shadowLabel ? 1.35 : 1
    const w = Math.max(0.01, s.widthCm * Math.abs(Math.cos(s.turnRad)) * k * labelBoost)
    // Artwork layers keep their true proportions and stand on the baseline; block/label shadows are squashed.
    const h = Math.max(0.01, s.heightCm * sinR * k * (this.artShadow ? 1 : 0.55))
    // shadowScale makes the shadow bigger, not further out to the side (it would slide off the light pool);
    // shadowX pins it to a spot on the wall instead (0 = the middle of the light).
    const x = this.card.def.shadowX !== undefined ? this.card.def.shadowX
      : (s.worldX - this.bookCenterX) * SHADOW.factor * SHADOW.magnify
    // The quad's pivot is its bottom edge (cardQuad spans y 0..h), so artwork silhouettes stand exactly on the
    // baseline near the bottom of the light pool; block/label shadows keep their original lift.
    const y = LAYOUT.shadowBottomY + s.gapCm * sinR * k + (this.artShadow ? 0 : h * 0.35)
    const pos = new vec3(x, y, LAYOUT.bandZ)
    // A back layer is set back along the line of sight and grown to match, so it lines up the same on the wall.
    const b = 1 + (this.card.def.shadowDepth || 0) / Math.max(20, this.eye.z - LAYOUT.bandZ)
    this.tr.setWorldPosition(this.eye.add(pos.sub(this.eye).uniformScale(b)))
    this.tr.setWorldScale(new vec3(w * b, h * b, 1))
  }
}
