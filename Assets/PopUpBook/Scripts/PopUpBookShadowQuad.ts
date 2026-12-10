/**
 * PopUpBookShadowQuad: wall shadow for one pop-up. Black via alpha, unlit, no blur, front-facing.
 * Height from rise, sideways position from hinge, both times SHADOW.factor; width scaled by cos(turn).
 * Standing pop-ups cast; flat/closed ones are hidden.
 * @inputs: none (configured through init() by PopUpBookBuilder).
 */
import {LAYOUT, SHADOW} from "./PopUpBookSceneContracts"
import {cardQuad, toRenderMesh} from "./PopUpBookMeshBuilder"
import {PopUpBookPopUpCard} from "./PopUpBookPopUpCard"

/**
 * Silhouette texture for a placeholder card: black inside the shape, white outside, sharp edge.
 * Portal = arch, profile = ellipse, everything else = rounded rectangle.
 */
function makeSilhouette(id: string): Texture {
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
      // 2x2 supersampling gives anti-aliased, sharp (not blurred) silhouette edges.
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
    mat.mainPass.baseTex = makeSilhouette(card.def.id)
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
    const w = Math.max(0.01, s.widthCm * Math.abs(Math.cos(s.turnRad)) * k)
    const h = Math.max(0.01, s.heightCm * sinR * k)
    const x = (s.worldX - this.bookCenterX) * k
    const y = LAYOUT.shadowBottomY + s.gapCm * sinR * k
    this.tr.setWorldPosition(new vec3(x, y, LAYOUT.bandZ))
    this.tr.setWorldScale(new vec3(w, h, 1))
  }
}
