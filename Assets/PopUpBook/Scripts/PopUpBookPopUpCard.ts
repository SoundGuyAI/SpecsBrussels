/**
 * PopUpBookPopUpCard: one pop-up card hinged at its bottom edge. This object IS the hinge.
 * Owns: card quad, label, rise/lean/turn transform, shadow state, optional tap collider.
 * @inputs: none (configured through init() by PopUpBookBuilder).
 */
import {DEG, CARD_W_CM, CARD_H_CM} from "./PopUpBookSceneContracts"
import {CardDef, Side, hexColor} from "./PopUpBookSpreadData"
import {cardQuad, toRenderMesh} from "./PopUpBookMeshBuilder"

export interface CardShadowState {
  rise: number
  turnRad: number
  widthCm: number
  heightCm: number
  gapCm: number
  worldX: number
  texture: Texture | null
}

@component
export class PopUpBookPopUpCard extends BaseScriptComponent {
  def: CardDef
  side: Side = "right"
  rise: number = 0
  private riseDeg: number = 90
  private leanDeg: number = 15
  private visualObj: SceneObject
  private widthCm: number = CARD_W_CM
  private heightCm: number = CARD_H_CM
  private gapCm: number = 0
  private tex: Texture | null = null
  private tr: Transform

  onAwake(): void {
    this.tr = this.getSceneObject().getTransform()
  }

  init(
    def: CardDef, side: Side, material: Material, texture: Texture | null, defaultLeanDeg: number, riseDeg: number,
    enableTap: boolean
  ): void {
    this.tr = this.getSceneObject().getTransform()
    this.def = def
    this.side = side
    this.riseDeg = riseDeg
    this.leanDeg = def.lean === null ? defaultLeanDeg : def.lean
    this.tex = texture
    this.widthCm = CARD_W_CM * def.scale
    this.heightCm = CARD_H_CM * def.scale
    this.gapCm = def.anchor === "top" ? CARD_H_CM * (1 - def.scale) : 0

    this.visualObj = global.scene.createSceneObject(def.id + "Visual")
    this.visualObj.setParent(this.getSceneObject())
    this.visualObj.getTransform().setLocalPosition(new vec3(0, this.gapCm, 0))
    const vis = this.visualObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mesh = toRenderMesh(cardQuad(this.widthCm, this.heightCm, new vec4(1, 1, 1, 1)))
    const mat = material.clone()
    if (texture) {
      mat.mainPass.baseTex = texture
      mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    } else {
      mat.mainPass.baseColor = hexColor(def.color)
    }
    vis.mainMaterial = mat
    vis.setRenderOrder(10)

    if (def.label) {
      const lo = global.scene.createSceneObject("Label")
      lo.setParent(this.visualObj)
      lo.getTransform().setLocalPosition(new vec3(0, this.heightCm / 2, 0.05))
      const text = lo.createComponent("Component.Text") as Text
      text.text = def.label
      text.size = Math.round(40 * def.scale)
      text.textFill.color = new vec4(0.12, 0.09, 0.07, 1)
      text.horizontalAlignment = HorizontalAlignment.Center
      text.verticalAlignment = VerticalAlignment.Center
    }
    if (enableTap) {
      const col = this.visualObj.createComponent("Physics.ColliderComponent") as ColliderComponent
      const box = Shape.createBoxShape()
      box.size = new vec3(this.widthCm + 2, this.heightCm + 2, 2)
      col.fitVisual = false
      col.shape = box
    }
    this.setRise(0)
  }

  /**
   * Shows or hides the card (with its label and tap collider). Cards on spreads buried in the closed
   * stack can't be seen, so they're switched off to save draw calls.
   */
  setShown(on: boolean): void {
    if (this.visualObj && this.visualObj.enabled !== on) this.visualObj.enabled = on
  }

  getTapObject(): SceneObject {
    return this.visualObj
  }

  /** r: 0 = lying flat on the page, 1 = standing at riseDeg. */
  setRise(r: number): void {
    this.rise = r
    const tilt = quat.angleAxis(-(1 - r) * this.riseDeg * DEG, vec3.right())
    const sign = this.side === "right" ? 1 : -1
    const lean = quat.angleAxis(sign * this.leanDeg * r * DEG, vec3.forward())
    const yaw = quat.angleAxis(this.def.turn * DEG, vec3.up())
    this.tr.setLocalRotation(yaw.multiply(lean).multiply(tilt))
  }

  getShadowState(): CardShadowState {
    return {
      rise: this.rise,
      turnRad: this.def.turn * DEG,
      widthCm: this.widthCm,
      heightCm: this.heightCm,
      gapCm: this.gapCm,
      worldX: this.tr.getWorldPosition().x,
      texture: this.tex
    }
  }
}
