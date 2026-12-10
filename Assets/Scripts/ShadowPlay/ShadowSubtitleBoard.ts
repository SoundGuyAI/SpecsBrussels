/**
 * ShadowSubtitleBoard: floating subtitle text drawn as a Min-blend shadow on the board.
 * Shown during intro narration; cleared when game projections take over.
 */
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {ShadowBoard} from "./ShadowBoard"

/** Tiny 5x7 uppercase glyphs (1 = ink). Unknown chars become blank. */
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
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  ",": ["00000", "00000", "00000", "00000", "00100", "00100", "01000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"]
}

@component
export class ShadowSubtitleBoard extends BaseScriptComponent {
  @input board: ShadowBoard

  @input
  @hint("Unlit Min-blend material (same as hand shadows / ShadowCast).")
  shadowMaterial: Material

  @input
  @hint("Glyph height in cm on the board.")
  glyphHeight: number = 1.6

  @input
  @hint("Max characters per wrapped line.")
  wrapWidth: number = 40

  @input
  @hint("Vertical bob amplitude in cm.")
  floatAmp: number = 0.3

  @input
  @hint("Where the subtitle sits, as a fraction of the board height from its centre (-0.5 = bottom edge). Low, so the shadow play stays visible above it.")
  lineY: number = -0.27

  private builder: MeshBuilder
  private visual: RenderMeshVisual
  private root: SceneObject
  private verts: number[] = []
  private idx: number[] = []
  private text = ""
  private time = 0
  private visible = false

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    if (!this.board) {
      print("[ShadowSubtitleBoard] Missing board")
      return
    }
    this.root = global.scene.createSceneObject("ShadowSubtitles")
    this.root.setParent(this.board.getSceneObject())
    this.root.getTransform().setLocalPosition(new vec3(0, 0, 0.12))
    this.builder = createFlatBuilder()
    this.visual = this.root.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = this.builder.getMesh()
    if (this.shadowMaterial) this.visual.mainMaterial = this.shadowMaterial
    this.visual.setRenderOrder(this.board.isPinned ? 8 : 3)
    this.visual.enabled = false
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  setText(text: string): void {
    this.text = text || ""
    this.visible = this.text.trim().length > 0
    if (this.visual) this.visual.enabled = this.visible
    this.rebuild()
  }

  clear(): void {
    this.setText("")
  }

  private tick(): void {
    if (!this.visible || !this.root) return
    this.time += getDeltaTime()
    const bob = Math.sin(this.time * 1.4) * this.floatAmp
    this.root.getTransform().setLocalPosition(new vec3(0, bob, 0.12))
  }

  private rebuild(): void {
    if (!this.builder) return
    this.verts = []
    this.idx = []
    if (!this.visible) {
      replaceMesh(this.builder, this.verts, this.idx)
      return
    }
    const lines = this.wrap(this.text.toUpperCase(), this.wrapWidth)
    const gh = this.glyphHeight
    const gw = gh * (5 / 7)
    const gap = gw * 0.25
    const lineGap = gh * 0.45
    const totalH = lines.length * gh + Math.max(0, lines.length - 1) * lineGap
    let yTop = totalH * 0.5
    // Low on the board, under the picture or the level, clear of the bottom edge.
    const yOffset = Math.max(this.board.height * this.lineY, -this.board.height * 0.5 + totalH * 0.5 + gh)
    for (let li = 0; li < lines.length; li++) {
      const chars = lines[li].split("")
      const lineW = chars.length * (gw + gap) - gap
      let x = -lineW * 0.5
      const y0 = yOffset + yTop - gh
      for (const ch of chars) {
        this.drawGlyph(ch, x, y0, gw, gh)
        x += gw + gap
      }
      yTop -= gh + lineGap
    }
    replaceMesh(this.builder, this.verts, this.idx)
  }

  private wrap(text: string, width: number): string[] {
    const words = text.replace(/\n/g, " ").split(" ")
    const lines: string[] = []
    let cur = ""
    for (const w of words) {
      if (!w) continue
      const next = cur.length === 0 ? w : cur + " " + w
      if (next.length > width && cur.length > 0) {
        lines.push(cur)
        cur = w
      } else {
        cur = next
      }
    }
    if (cur.length > 0) lines.push(cur)
    return lines.length > 0 ? lines : [""]
  }

  private drawGlyph(ch: string, x0: number, y0: number, gw: number, gh: number): void {
    const glyph = FONT[ch] || FONT[" "]
    const cellW = gw / 5
    const cellH = gh / 7
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row]
      for (let col = 0; col < 5; col++) {
        if (bits.charAt(col) !== "1") continue
        const x = x0 + col * cellW
        const y = y0 + (6 - row) * cellH
        this.rect(x, y, x + cellW * 0.92, y + cellH * 0.92, 0)
      }
    }
  }

  private vertex(x: number, y: number, shade: number): number {
    const i = this.verts.length / FLOATS_PER_VERTEX
    pushVertex(this.verts, x, y, 0, 0, 0, shade, shade, shade, 1)
    return i
  }

  private rect(x0: number, y0: number, x1: number, y1: number, shade: number): void {
    const a = this.vertex(x0, y0, shade)
    const b = this.vertex(x1, y0, shade)
    const c = this.vertex(x1, y1, shade)
    const d = this.vertex(x0, y1, shade)
    this.idx.push(a, b, c, a, c, d)
  }
}
