/**
 * PopUpBookPopUpCard: one pop-up card hinged at its bottom edge. This object IS the hinge.
 * Owns: card quad, label, rise/lean/turn transform, shadow state, optional tap collider.
 * @inputs: none (configured through init() by PopUpBookBuilder).
 */
import {DEG, CARD_W_CM, CARD_H_CM} from "./PopUpBookSceneContracts"
import {CardDef, Side, hexColor, solidColor} from "./PopUpBookSpreadData"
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
  /** Visual's sideways offset from the hinge: 0 = centred, +-w/2 = hinged at its inner (spine) edge. */
  private visualX: number = 0
  private tex: Texture | null = null
  private tr: Transform
  /** Hinge position in its page frame as built (a V-fold half's world pose overrides the live one). */
  private restLocal: vec3 = vec3.zero()

  onAwake(): void {
    this.tr = this.getSceneObject().getTransform()
  }

  init(
    def: CardDef, side: Side, material: Material, texture: Texture | null, defaultLeanDeg: number, riseDeg: number,
    enableTap: boolean
  ): void {
    this.tr = this.getSceneObject().getTransform()
    this.restLocal = this.tr.getLocalPosition()
    this.def = def
    this.side = side
    this.riseDeg = riseDeg
    this.leanDeg = def.lean === null ? defaultLeanDeg : def.lean
    this.tex = texture
    this.widthCm = def.widthCm || CARD_W_CM * def.scale
    this.heightCm = def.heightCm || CARD_H_CM * def.scale
    this.gapCm = def.anchor === "top" && !def.heightCm ? CARD_H_CM * (1 - def.scale) : 0
    // pivot "inner": the hinge sits on the spine and the card extends outward from it (transform-origin at
    // the spine corner), so a V-fold's two halves meet at the gutter.
    this.visualX = def.pivot === "inner" ? (side === "right" ? 1 : -1) * this.widthCm / 2 : 0

    this.visualObj = global.scene.createSceneObject(def.id + "Visual")
    this.visualObj.setParent(this.getSceneObject())
    this.visualObj.getTransform().setLocalPosition(new vec3(this.visualX, this.gapCm, 0))
    const vis = this.visualObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mesh = toRenderMesh(cardQuad(this.widthCm, this.heightCm, new vec4(1, 1, 1, 1), def.uvRect))
    const mat = material.clone()
    if (texture) {
      mat.mainPass.baseTex = texture
      mat.mainPass.baseColor = def.tint ? hexColor(def.tint) : new vec4(1, 1, 1, 1)
    } else {
      mat.mainPass.baseColor = solidColor(hexColor(def.color))
    }
    vis.mainMaterial = mat
    vis.setRenderOrder(def.renderOrder === undefined ? 10 : def.renderOrder)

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
      // Depth-test so a folded card's label doesn't show through the pages lying on top of it.
      text.depthTest = true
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
   * stack can't be seen, so they're switched off to save draw calls. A V-fold half is also hidden while
   * its spread is fully closed.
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
    if (this.def.liftCm) {
      // Lift grows with the rise: lying flat, the card's up axis points along the page, so a full lift would
      // slide the folded card past the page edge.
      this.visualObj.getTransform().setLocalPosition(new vec3(this.visualX, this.gapCm + this.def.liftCm * r, 0))
    }
  }


  /** The page frame this card is glued to. */
  private frameTr(): Transform {
    return this.getSceneObject().getParent().getTransform()
  }

  /** World position of this card's hinge as built on its page (before any V-fold override). */
  restHingeWorld(): vec3 {
    return this.frameTr().getWorldTransform().multiplyPoint(this.restLocal)
  }

  /** World direction away from the spine on this card's page. */
  pageOutward(): vec3 {
    return this.frameTr().getWorldRotation().multiplyVec3(new vec3(this.side === "right" ? 1 : -1, 0, 0))
  }

  /** World direction toward this page's far (back) edge. */
  pageBack(): vec3 {
    return this.frameTr().getWorldRotation().multiplyVec3(new vec3(0, 0, -1))
  }

  /** World normal of this card's page. */
  pageUp(): vec3 {
    return this.frameTr().getWorldRotation().multiplyVec3(vec3.up())
  }

  /**
   * Rigid V-fold pose solved by the pose controller: world pivot, world rotation, and rise (0..1, how upright
   * the crease stands, used by the wall shadow).
   */
  setRigidPose(pivot: vec3, rotation: quat, rise: number): void {
    this.rise = rise
    this.tr.setWorldPosition(pivot)
    this.tr.setWorldRotation(rotation)
    if (this.def.liftCm) {
      // Same as setRise: the lift grows with the rise, so the folded half stays on its page.
      const r = Math.max(0, Math.min(1, rise))
      this.visualObj.getTransform().setLocalPosition(new vec3(this.visualX, this.gapCm + this.def.liftCm * r, 0))
    }
  }

  getShadowState(): CardShadowState {
    return {
      rise: this.rise,
      turnRad: this.def.turn * DEG,
      widthCm: this.widthCm,
      heightCm: this.heightCm,
      gapCm: this.gapCm,
      // The visual's centre, not the hinge: inner-pivot halves sit beside the spine, so their shadows do too.
      worldX: this.visualObj.getTransform().getWorldPosition().x,
      texture: this.tex
    }
  }
}
