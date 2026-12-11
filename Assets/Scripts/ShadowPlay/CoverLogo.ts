/**
 * CoverLogo: the Ombromanie logo as a shadow on the screen while the book is closed. It shrinks away as the cover
 * opens, and comes back when the book is closed again. Made and updated by ShadowRenderer.
 */
import {createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {ShadowBoard} from "./ShadowBoard"

/** Baked from Cover/howto-title.png: dark letters, paler sides, white = no shadow. */
const LOGO_TEX: Texture = requireAsset("../../Puzzles/Cover/cover-logo-shadow.png") as Texture
/** The picture's height for its width. */
const LOGO_ASPECT = 223 / 711
/** Its width, as a fraction of the screen's, and how far up its centre is (fraction of the half height). */
const LOGO_WIDTH = 0.6
const LOGO_Y = 0.12
/** How far the cover opens (0 to 1) before it has gone. */
const GONE_BY = 0.3

export class CoverLogo {
  private visual: RenderMeshVisual
  private tr: Transform

  constructor(private board: ShadowBoard) {
    const o = global.scene.createSceneObject("CoverLogo")
    o.setParent(board.getSceneObject())
    this.tr = o.getTransform()
    const builder = createFlatBuilder()
    const w = 0.5
    const h = LOGO_ASPECT * 0.5
    const v: number[] = []
    pushVertex(v, -w, -h, 0, 0, 0, 1, 1, 1, 1)
    pushVertex(v, w, -h, 0, 1, 0, 1, 1, 1, 1)
    pushVertex(v, w, h, 0, 1, 1, 1, 1, 1, 1)
    pushVertex(v, -w, h, 0, 0, 1, 1, 1, 1, 1)
    replaceMesh(builder, v, [0, 1, 2, 0, 2, 3])
    this.visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = builder.getMesh()
    const mat = (requireAsset("../../PopUpBook/Materials/PopUpBookBase.mat") as Material).clone()
    // Dims the lamp's light and keeps its colour.
    mat.mainPass.blendMode = BlendMode.Multiply
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    mat.mainPass.baseColor = new vec4(1, 1, 1, 1)
    mat.mainPass.baseTex = LOGO_TEX
    this.visual.mainMaterial = mat
    // With the pop-ups' shadows: over the lamp patch, under the hands.
    this.visual.setRenderOrder(6)
    this.visual.enabled = false
  }

  /** Call every frame. */
  update(): void {
    const book = this.board.popUpBook
    const s = book ? 1 - book.getBookPosition() / GONE_BY : 0
    this.visual.enabled = s > 0.01
    if (s <= 0.01) return
    const w = this.board.width * LOGO_WIDTH * Math.min(1, s)
    this.tr.setLocalPosition(new vec3(0, this.board.height * 0.5 * LOGO_Y, 0.05))
    this.tr.setLocalScale(new vec3(w, w, 1))
  }
}
