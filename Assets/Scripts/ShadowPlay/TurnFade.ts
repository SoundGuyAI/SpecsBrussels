/**
 * TurnFade: fades every shadow on the screen out and in again as a page of the book turns. It is one layer of plain
 * lamplight over them all: clear while the page lies flat, solid when it is half way over (which is when one page's
 * shadows are swapped for the next's), so it follows the hand both ways. Nothing is drawn while no page is turning.
 * Made and updated by ShadowRenderer.
 */
import {createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FRONT_ORDER} from "./FailSign"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"

/** The layer's grid: fine enough to match the lamp patch's soft edge. */
const COLS = 20
const ROWS = 20
/** The dark wall at the patch's edge, roughly. */
const WALL = new vec3(0.1, 0.07, 0.05)
/** Where the lamp's patch is fainter than this (0..1) the layer fades away too, so the wall itself never changes. */
const PATCH_EDGE = 0.35
/** Just in front of the levels' art, cm. */
const Z = 0.15

export class TurnFade {
  private builder: MeshBuilder
  private visual: RenderMeshVisual | null = null
  private verts: number[] = []
  private idx: number[] = []

  constructor(private board: ShadowBoard, private shadows: ShadowRenderer) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const a = r * (COLS + 1) + c
        const d = a + COLS + 1
        this.idx.push(a, a + 1, d + 1, a, d + 1, d)
      }
    }
  }

  /** Call every frame, after the lamp patch has been lit. */
  update(): void {
    const book = this.board.popUpBook
    const position = book ? book.getBookPosition() : 0
    // How far over the turning page is, 0..1: 0 or 1 = flat, 0.5 = upright.
    const turn = position - Math.floor(position)
    const t = 1 - Math.abs(2 * turn - 1)
    const fade = t * t * (3 - 2 * t)
    if (fade <= 0.002) {
      if (this.visual) this.visual.enabled = false
      return
    }
    if (!this.visual) this.build()
    this.visual.enabled = true
    const w = this.board.width
    const h = this.board.height
    this.verts.length = 0
    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const x = (c / COLS - 0.5) * w
        const y = (r / ROWS - 0.5) * h
        const light = this.shadows.lightAt(x, y)
        const a = this.shadows.visibilityAt(x, y)
        const b = 1 - a
        pushVertex(this.verts, x, y, Z, 0, 0, light.x * a + WALL.x * b, light.y * a + WALL.y * b,
          light.z * a + WALL.z * b, fade * Math.min(1, a / PATCH_EDGE))
      }
    }
    if (this.builder.getVerticesCount() === 0) {
      replaceMesh(this.builder, this.verts, this.idx)
      return
    }
    // Same grid every time: only the vertices change.
    this.builder.eraseVertices(0, this.builder.getVerticesCount())
    this.builder.appendVerticesInterleaved(this.verts)
    if (this.builder.isValid()) this.builder.updateMesh()
  }

  /** Made at the first turn, so that it comes after (is drawn over) the levels' signs, which share its order. */
  private build(): void {
    const o = global.scene.createSceneObject("TurnFade")
    o.setParent(this.board.getSceneObject())
    this.builder = createFlatBuilder()
    this.visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = this.builder.getMesh()
    // Depth-tested, so the book in front of the wall stays clear of it.
    this.visual.mainMaterial = this.shadows.poolMaterial.clone()
    this.visual.mainMaterial.mainPass.depthTest = true
    this.visual.setRenderOrder(FRONT_ORDER)
  }
}
