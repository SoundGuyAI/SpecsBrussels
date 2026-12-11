/**
 * PopUpBookPage: one leaf (two-sided page). This object IS the spine pivot; setTurn(t) rotates it 0..180 deg.
 * Owns: leaf meshes, face text, face frames for pop-ups, stack resting pose.
 * @inputs: none (configured through build() by PopUpBookBuilder).
 */
import {DEG, LEAF_COUNT, PAGE_THICKNESS_CM, COVER_THICKNESS_CM} from "./PopUpBookSceneContracts"
import {FaceStyle, Side, faceColorAt, hexColor} from "./PopUpBookSpreadData"
import {cardQuad, pageFace, toRenderMesh} from "./PopUpBookMeshBuilder"

@component
export class PopUpBookPage extends BaseScriptComponent {
  private index: number = 0
  private stackStepDeg: number = 1
  private thickness: number = PAGE_THICKNESS_CM
  private frontFrame: SceneObject
  private backFrame: SceneObject
  private tr: Transform

  onAwake(): void {
    this.tr = this.getSceneObject().getTransform()
  }

  getFrame(side: Side): SceneObject {
    return side === "right" ? this.frontFrame : this.backFrame
  }

  get leafIndex(): number {
    return this.index
  }

  build(
    index: number, front: FaceStyle | null, back: FaceStyle | null, size: number, isBoard: boolean,
    material: Material, stackTiltDeg: number, imageMaterial: Material | null = null,
    textures: {[slot: string]: Texture | null} = {}
  ): void {
    this.index = index
    this.stackStepDeg = stackTiltDeg * 0.4
    this.thickness = isBoard ? COVER_THICKNESS_CM : PAGE_THICKNESS_CM
    const t = this.thickness
    const root = this.getSceneObject()
    const faces: Array<{style: FaceStyle | null; up: boolean; side: Side}> = [
      {style: front, up: true, side: "right"},
      {style: back, up: false, side: "left"}
    ]
    for (const f of faces) {
      if (!f.style) continue
      const style = f.style
      const o = global.scene.createSceneObject(f.up ? "FrontFace" : "BackFace")
      o.setParent(root)
      const vis = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      vis.mesh = toRenderMesh(
        pageFace(size, size, 1.5, f.up ? t / 2 : -t / 2, f.up, (x, z) => faceColorAt(style, f.side, x, z, size))
      )
      vis.mainMaterial = material
    }
    this.frontFrame = global.scene.createSceneObject("FrontFrame")
    this.frontFrame.setParent(root)
    this.frontFrame.getTransform().setLocalPosition(new vec3(0, t / 2 + 0.01, 0))
    this.backFrame = global.scene.createSceneObject("BackFrame")
    this.backFrame.setParent(root)
    this.backFrame.getTransform().setLocalPosition(new vec3(0, -t / 2 - 0.01, 0))
    this.backFrame.getTransform().setLocalRotation(quat.angleAxis(Math.PI, vec3.forward()))
    if (front && front.texts) this.addTexts(this.frontFrame, front, size / 2)
    if (back && back.texts) this.addTexts(this.backFrame, back, -size / 2)
    if (imageMaterial) {
      if (front) this.addImage(this.frontFrame, front, size / 2, imageMaterial, textures)
      if (back) this.addImage(this.backFrame, back, -size / 2, imageMaterial, textures)
    }
    this.setTurn(0)
  }

  private addTexts(frame: SceneObject, style: FaceStyle, cx: number): void {
    for (const td of style.texts || []) {
      const o = global.scene.createSceneObject("Text")
      o.setParent(frame)
      o.getTransform().setLocalPosition(new vec3(cx, 0.02, td.z))
      // Lie flat on the page, readable from the viewer side (+Z).
      o.getTransform().setLocalRotation(quat.angleAxis(-Math.PI / 2, vec3.right()))
      const text = o.createComponent("Component.Text") as Text
      text.text = td.text
      text.size = td.size
      text.textFill.color = hexColor(td.color)
      text.horizontalAlignment = HorizontalAlignment.Center
      text.verticalAlignment = VerticalAlignment.Center
      // Depth-test so page text doesn't show through the pages stacked on top of it.
      text.depthTest = true
    }
  }

  /** A picture lying flat on the face, centred, readable from the viewer side (its top toward the far edge). */
  private addImage(frame: SceneObject, style: FaceStyle, cx: number, material: Material,
    textures: {[slot: string]: Texture | null}): void {
    const tex = style.image ? textures[style.image] || null : null
    if (!tex) return
    const s = style.imageCm || 18
    const o = global.scene.createSceneObject("FaceImage")
    o.setParent(frame)
    // cardQuad stands in XY from its bottom edge: lay it down so it spans z from +s/2 (near) to -s/2 (far).
    o.getTransform().setLocalPosition(new vec3(cx, 0.015, s / 2))
    o.getTransform().setLocalRotation(quat.angleAxis(-Math.PI / 2, vec3.right()))
    const vis = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mesh = toRenderMesh(cardQuad(s, s, new vec4(1, 1, 1, 1)))
    const mat = material.clone()
    mat.mainPass.baseTex = tex
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    vis.mainMaterial = mat
  }

  /** t: 0 = resting on the right stack, 1 = resting on the left stack. */
  setTurn(t: number): void {
    if (!this.tr) this.tr = this.getSceneObject().getTransform()
    const k = this.index
    const unAngle = (LEAF_COUNT - 1 - k) * this.stackStepDeg
    const trAngle = 180 - k * this.stackStepDeg
    const unY = 0.2 + (LEAF_COUNT - 1 - k) * 0.32
    const trY = 0.2 + k * 0.32
    const deg = unAngle + (trAngle - unAngle) * t
    const y = unY + (trY - unY) * t
    this.tr.setLocalPosition(new vec3(0, y, 0))
    this.tr.setLocalRotation(quat.angleAxis(deg * DEG, vec3.forward()))
  }
}
