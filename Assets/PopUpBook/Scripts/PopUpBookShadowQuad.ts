/**
 * PopUpBookShadowQuad: wall shadow for one pop-up. Black via alpha, unlit, no blur, front-facing.
 * Height from rise, sideways position from hinge, both times SHADOW.factor; width scaled by cos(turn).
 * Standing pop-ups cast; flat/closed ones are hidden.
 * Level title cards use a text silhouette so the level name appears as a shadow on the wall.
 * @inputs: none (configured through init() by PopUpBookBuilder).
 */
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
  const tex = ProceduralTextureProvider.create(n, n, Colorspace.RGBA)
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
  const tex = ProceduralTextureProvider.create(w, h, Colorspace.RGBA)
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

@component
export class PopUpBookShadowQuad extends BaseScriptComponent {
  private card: PopUpBookPopUpCard
  private tr: Transform
  private obj: SceneObject
  private bookCenterX: number = 0
  private vis: RenderMeshVisual

  onAwake(): void {
    this.obj = this.getSceneObject()
    this.tr = this.obj.getTransform()
    this.createEvent("UpdateEvent").bind(() => this.sync())
  }

  init(card: PopUpBookPopUpCard, material: Material, bookCenterX: number): void {
    this.card = card
    this.bookCenterX = bookCenterX
    const vis = this.obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mesh = toRenderMesh(cardQuad(1, 1, new vec4(1, 1, 1, 1)))
    // Additive display: a shadow is a hole in the wall's light pool. Min blend keeps the darker value,
    // so black (shape) removes the pool's light and white (outside the shape) leaves it untouched.
    const mat = material.clone()
    mat.mainPass.blendMode = BlendMode.Min
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    mat.mainPass.baseTex = makeSilhouette(card.def.id, card.def.shadowLabel)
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
    const k = SHADOW.factor * SHADOW.magnify
    const standing = s.rise > 0.03
    if (this.vis.enabled !== standing) this.vis.enabled = standing
    if (!standing) return
    const sinR = Math.sin(s.rise * Math.PI / 2)
    // Text labels read better a bit wider on the wall.
    const labelBoost = this.card.def.shadowLabel ? 1.35 : 1
    const w = Math.max(0.01, s.widthCm * Math.abs(Math.cos(s.turnRad)) * k * labelBoost)
    const h = Math.max(0.01, s.heightCm * sinR * k * 0.55)
    const x = (s.worldX - this.bookCenterX) * k
    const y = LAYOUT.shadowBottomY + s.gapCm * sinR * k + h * 0.35
    this.tr.setWorldPosition(new vec3(x, y, LAYOUT.bandZ))
    this.tr.setWorldScale(new vec3(w, h, 1))
  }
}
