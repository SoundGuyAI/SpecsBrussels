/**
 * PopUpBookShadowQuad: wall shadow for one pop-up. Black via alpha, unlit, no blur, front-facing.
 * Height from rise, sideways position from hinge, both times SHADOW.factor; width scaled by cos(turn).
 * Standing pop-ups cast; flat/closed ones are hidden.
 * @inputs: none (configured through init() by PopUpBookBuilder).
 */
import {LAYOUT, SHADOW} from "./PopUpBookSceneContracts"
import {cardQuad, toRenderMesh} from "./PopUpBookMeshBuilder"
import {PopUpBookPopUpCard} from "./PopUpBookPopUpCard"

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
    const mat = material.clone()
    mat.mainPass.baseColor = new vec4(0, 0, 0, 1)
    const st = card.getShadowState()
    if (st.texture) mat.mainPass.baseTex = st.texture
    vis.mainMaterial = mat
    vis.setRenderOrder(5)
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
