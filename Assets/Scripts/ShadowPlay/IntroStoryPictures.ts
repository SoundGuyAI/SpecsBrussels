/**
 * IntroStoryPictures: the prologue illustrations projected on the shadow board, like a moving storybook.
 * Not a component: IntroNarrationLevel owns one and drives it from the narration line callback, so the art
 * follows the voice (no free-running clock). See docs/SHADOW-PLAY-INTRO-ANIMATION.md.
 *
 * Panels (prologue line index, 0-based; the short prologue uses lines 0, 1 and 5):
 *   0 window, candle and cat   lines 0-3   candle flicker, rain
 *   1 flooded road             lines 4-7   ripples drifting across the flood, rain
 * The cat-in-the-rain and hands-and-lorry pictures are not shown (the lorry level follows straight after).
 *
 * Each picture is a textured quad with feathered edges (so it reads as a projection, not a pasted card)
 * under the hand shadows; rain and ripples are a Min-blend shadow overlay on top of it.
 */
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {ShadowBoard} from "./ShadowBoard"

/** Which panel each prologue line shows. */
const PANEL_FOR_LINE = [0, 0, 0, 0, 1, 1, 1, 1]
const FADE_TIME = 0.9
const OUT_TIME = 1.2
/** Source art aspect (622 x 438). */
const ASPECT = 622 / 438

interface Layer {
  obj: SceneObject
  tr: Transform
  mat: Material
  panel: number
}

export class IntroStoryPictures {
  private board: ShadowBoard
  private textures: Texture[]
  private root: SceneObject
  private layers: Layer[] = []
  private overlay: RenderMeshVisual
  private overlayBuilder: MeshBuilder
  private verts: number[] = []
  private idx: number[] = []

  private w = 60
  private h = 42
  private cy = 4

  /** Panel showing now, the one fading out under it, and how far the fade is (0..1). */
  private panel = -1
  private line = -1
  private fade = 1
  private panelTime = 0
  private lineTime = 0
  private time = 0
  /** Whole-picture opacity: rises on start, falls on finish. */
  private alpha = 0
  private alphaTarget = 0

  private pictureMaterial: Material
  private shadowMaterial: Material
  private built = false

  constructor(board: ShadowBoard, pictureMaterial: Material, shadowMaterial: Material, textures: Texture[]) {
    this.board = board
    this.pictureMaterial = pictureMaterial
    this.shadowMaterial = shadowMaterial
    this.textures = pictureMaterial ? (textures || []).filter((t) => !!t) : []
  }

  /** Built on first use: the board only knows its final size once it has pinned itself to the wall. */
  private build(): void {
    if (this.built) return
    this.built = true
    const board = this.board
    const pictureMaterial = this.pictureMaterial
    const shadowMaterial = this.shadowMaterial
    this.root = global.scene.createSceneObject("IntroStoryPictures")
    this.root.setParent(board.getSceneObject())
    this.root.getTransform().setLocalPosition(new vec3(0, 0, 0.05))

    this.w = Math.min(board.width * 0.56, (board.height * 0.62) * ASPECT)
    this.h = this.w / ASPECT
    this.cy = board.height * 0.07

    const pinned = board.isPinned
    for (let i = 0; i < 2; i++) {
      const obj = global.scene.createSceneObject("StoryPicture" + i)
      obj.setParent(this.root)
      const tr = obj.getTransform()
      tr.setLocalPosition(new vec3(0, this.cy, i * 0.01))
      const builder = createFlatBuilder()
      this.featheredQuad(builder)
      const v = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      v.mesh = builder.getMesh()
      const mat = pictureMaterial.clone()
      v.mainMaterial = mat
      // Above the light pool, below the hand shadows (they darken the art like any other shadow).
      v.setRenderOrder(pinned ? 6 : 1)
      obj.enabled = false
      this.layers.push({obj, tr, mat, panel: -1})
    }

    const o = global.scene.createSceneObject("StoryRain")
    o.setParent(this.root)
    o.getTransform().setLocalPosition(new vec3(0, 0, 0.03))
    this.overlayBuilder = createFlatBuilder()
    this.overlay = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.overlay.mesh = this.overlayBuilder.getMesh()
    if (shadowMaterial) this.overlay.mainMaterial = shadowMaterial
    this.overlay.setRenderOrder(pinned ? 7 : 2)
    this.overlay.enabled = false
  }

  get hasArt(): boolean {
    return this.textures.length > 0
  }

  /** Line `index` of the prologue started. */
  showLine(index: number): void {
    if (!this.hasArt || index < 0) return
    this.build()
    this.line = index
    this.lineTime = 0
    const p = Math.min(PANEL_FOR_LINE[Math.min(index, PANEL_FOR_LINE.length - 1)], this.textures.length - 1)
    this.alphaTarget = 1
    if (p === this.panel) return
    // The current picture becomes the one fading out; the new one fades in over it.
    const top = this.layers[1]
    const under = this.layers[0]
    under.panel = top.panel
    if (under.panel >= 0) under.mat.mainPass.baseTex = this.textures[under.panel]
    under.tr.setLocalScale(top.tr.getLocalScale())
    top.panel = p
    top.mat.mainPass.baseTex = this.textures[p]
    top.tr.setLocalScale(vec3.one())
    this.panel = p
    this.panelTime = 0
    this.fade = this.panel >= 0 && under.panel >= 0 ? 0 : 1
  }

  /** Narration finished: let the last picture fade away. */
  finish(): void {
    this.alphaTarget = 0
  }

  /** Skip or leaving the Cover: gone at once. */
  clear(): void {
    if (!this.built) return
    this.alpha = 0
    this.alphaTarget = 0
    this.panel = -1
    this.line = -1
    for (const l of this.layers) {
      l.panel = -1
      l.obj.enabled = false
    }
    this.overlay.enabled = false
    replaceMesh(this.overlayBuilder, [], [])
  }

  update(dt: number): void {
    if (this.panel < 0) return
    this.time += dt
    this.panelTime += dt
    this.lineTime += dt
    this.fade = Math.min(1, this.fade + dt / FADE_TIME)
    const rate = this.alphaTarget > this.alpha ? dt / FADE_TIME : dt / OUT_TIME
    this.alpha = this.alphaTarget > this.alpha ? Math.min(this.alphaTarget, this.alpha + rate) : Math.max(this.alphaTarget, this.alpha - rate)
    if (this.alpha <= 0 && this.alphaTarget <= 0) {
      this.clear()
      return
    }

    const top = this.layers[1]
    const under = this.layers[0]
    const ease = this.fade * this.fade * (3 - 2 * this.fade)
    this.applyLayer(top, this.alpha * ease, this.panelTime)
    this.applyLayer(under, under.panel >= 0 && this.fade < 1 ? this.alpha : 0, this.panelTime + 10)
    this.drawOverlay()
  }

  private applyLayer(l: Layer, a: number, t: number): void {
    l.obj.enabled = a > 0.002 && l.panel >= 0
    if (!l.obj.enabled) return
    let bright = 1
    let push = 0.006
    if (l.panel === 0) {
      // Candle flicker; the window darkens through its last line ("Of course I did.").
      const flick = Math.sin(this.time * 13.1) * 0.5 + Math.sin(this.time * 7.3 + 1.7) * 0.35 + Math.sin(this.time * 23.0) * 0.15
      bright = 0.96 + flick * 0.04
      if (this.line === 3 && l === this.layers[1]) bright *= 1 - Math.min(0.22, this.lineTime * 0.1)
    } else if (l.panel === 2) {
      push = 0.018
    } else if (l.panel === 3) {
      push = 0.004
    }
    const s = 1 + Math.min(0.09, t * push)
    l.tr.setLocalScale(new vec3(s, s, 1))
    l.mat.mainPass.baseColor = new vec4(bright, bright, bright, a)
  }

  /** Rain on panels 0-2 and ripples over the flood (panel 1), drawn as faint shadow strokes. */
  private drawOverlay(): void {
    this.verts.length = 0
    this.idx.length = 0
    const a = this.alpha
    const p = this.panel
    if (a > 0.02 && p <= 2) {
      const count = p === 2 ? 26 : 40
      const x0 = -this.w * 0.5
      const y0 = this.cy - this.h * 0.5
      for (let i = 0; i < count; i++) {
        const fx = this.hash(i, 1)
        const speed = 0.55 + this.hash(i, 2) * 0.35
        const fy = 1 - ((this.time * speed + this.hash(i, 3)) % 1)
        const x = x0 + fx * this.w + (1 - fy) * this.w * 0.06
        const y = y0 + fy * this.h
        const len = this.h * (0.035 + this.hash(i, 4) * 0.03)
        // Fade the streaks in and out at the picture's edges.
        const edge = Math.min(1, fy * 6, (1 - fy) * 6, fx * 8, (1 - fx) * 8)
        const shade = 1 - (1 - 0.62) * a * edge
        this.stroke(x, y, x - len * 0.32, y - len, 0.12, shade)
      }
    }
    if (a > 0.02 && p === 1) {
      // Pale-water ripples sliding across the lower third of the flooded road.
      const rows = 6
      for (let r = 0; r < rows; r++) {
        const y = this.cy - this.h * 0.5 + this.h * (0.05 + r * 0.05)
        const drift = (this.time * (3 + r * 0.8)) % (this.w * 0.5)
        for (let k = -1; k < 3; k++) {
          const xs = -this.w * 0.5 + k * this.w * 0.5 + drift + r * 3.1
          const xe = xs + this.w * 0.22
          const cx0 = Math.max(-this.w * 0.48, xs)
          const cx1 = Math.min(this.w * 0.48, xe)
          if (cx1 - cx0 < 1) continue
          const shade = 1 - 0.3 * a
          this.stroke(cx0, y, cx1, y + Math.sin(this.time + r) * 0.3, 0.1, shade)
        }
      }
    }
    this.overlay.enabled = this.idx.length > 0
    replaceMesh(this.overlayBuilder, this.verts, this.idx)
  }

  private stroke(x0: number, y0: number, x1: number, y1: number, width: number, shade: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.sqrt(dx * dx + dy * dy) || 1
    const nx = (-dy / len) * width
    const ny = (dx / len) * width
    const i = this.verts.length / FLOATS_PER_VERTEX
    pushVertex(this.verts, x0 + nx, y0 + ny, 0, 0, 0, shade, shade, shade, 1)
    pushVertex(this.verts, x0 - nx, y0 - ny, 0, 0, 0, shade, shade, shade, 1)
    pushVertex(this.verts, x1 - nx, y1 - ny, 0, 0, 0, shade, shade, shade, 1)
    pushVertex(this.verts, x1 + nx, y1 + ny, 0, 0, 0, shade, shade, shade, 1)
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  /** A 4x4 grid quad: opaque inside, alpha 0 on the rim, so the art fades into the wall like a projection. */
  private featheredQuad(builder: MeshBuilder): void {
    const hw = this.w * 0.5
    const hh = this.h * 0.5
    const f = Math.min(this.w, this.h) * 0.08
    const xs = [-hw, -hw + f, hw - f, hw]
    const ys = [-hh, -hh + f, hh - f, hh]
    const verts: number[] = []
    const idx: number[] = []
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        const inner = i > 0 && i < 3 && j > 0 && j < 3
        const u = (xs[i] + hw) / this.w
        const v = (ys[j] + hh) / this.h
        pushVertex(verts, xs[i], ys[j], 0, u, v, 1, 1, 1, inner ? 1 : 0)
      }
    }
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const a = j * 4 + i
        idx.push(a, a + 1, a + 5, a, a + 5, a + 4)
      }
    }
    replaceMesh(builder, verts, idx)
  }

  private hash(i: number, k: number): number {
    const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
}
