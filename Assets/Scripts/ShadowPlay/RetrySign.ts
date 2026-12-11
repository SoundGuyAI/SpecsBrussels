/**
 * RetrySign: what every Shadow Play level shows between tries, in one place so all the levels match.
 *  - The FAIL letters that drop in on chains the moment a try fails (FailSign).
 *  - The RETRY sign: three rough planks on two posts, pushed up from the bottom middle of the screen like a stage
 *    prop, "RETRY" with the seconds left below it. It sinks back down when the next try starts.
 *
 * The sign is drawn solid (not Min blended like the shadows), in the lamp's light, so it reads the same whatever
 * scenery is behind it.
 */
import {FailSign} from "./FailSign"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"

/** Letter height, and where the sign's lowest plank rests, as fractions of the screen's height (0 = its middle). */
const LETTER_H = 0.055
const REST_Y = -0.17
/** Seconds after a fail before the RETRY sign comes up, once the FAIL letters have dropped (its countdown starts then). */
export const RETRY_DELAY = 1.0
const RISE_TIME = 0.6
const SINK_TIME = 0.4
/** In front of the level's art and the hand shadows (7), behind the book's pop-ups (10). */
const RENDER_ORDER = 8

function arc(cx: number, cy: number, r: number, a0: number, a1: number): number[][] {
  const n = 14
  const pts: number[][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

/** Strokes in letter units: origin bottom-left, height 1, width about 0.6. */
const GLYPHS: {[ch: string]: number[][][]} = {
  R: [[[0.1, 0.0], [0.1, 1.0], [0.36, 1.0], [0.48, 0.92], [0.52, 0.76], [0.48, 0.6], [0.36, 0.52], [0.1, 0.52]], [[0.3, 0.52], [0.54, 0.0]]],
  E: [[[0.5, 1.0], [0.1, 1.0], [0.1, 0.0], [0.5, 0.0]], [[0.1, 0.52], [0.42, 0.52]]],
  T: [[[0.04, 1.0], [0.56, 1.0]], [[0.3, 1.0], [0.3, 0.0]]],
  Y: [[[0.04, 1.0], [0.3, 0.5], [0.56, 1.0]], [[0.3, 0.5], [0.3, 0.0]]],
  "1": [[[0.14, 0.8], [0.36, 1.0], [0.36, 0.0]]],
  "2": [arc(0.3, 0.73, 0.23, 165, -35).concat([[0.06, 0.0], [0.56, 0.0]])],
  "3": [arc(0.29, 0.77, 0.2, 155, -90).concat(arc(0.29, 0.3, 0.27, 90, -155).slice(1))],
  "4": [[[0.42, 0.0], [0.42, 1.0], [0.06, 0.3], [0.56, 0.3]]],
  "5": [[[0.5, 1.0], [0.13, 1.0], [0.09, 0.56]].concat(arc(0.3, 0.32, 0.29, 136, -150))]
}

const WORD = "RETRY"

/** Repeatable pseudo-random 0..1 (the planks keep the same chips every frame). */
function noise(i: number, k: number): number {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}

export class RetrySign {
  private builder: MeshBuilder
  private visual: RenderMeshVisual
  private fail: FailSign
  private verts: number[] = []
  private idx: number[] = []
  /** When it starts rising / sinking (s), < 0 = not. */
  private upAt = -1
  private downAt = -1
  private drawnKey = ""
  /** Where the sign's middle is across the screen, board cm (0 = the middle). */
  x = 0
  private r = 1
  private g = 1
  private b = 1

  /** restY: where the lowest plank rests, if not at the usual height. */
  constructor(private board: ShadowBoard, private shadows: ShadowRenderer, private restY: number = REST_Y) {
    this.fail = new FailSign(board, shadows)
    const o = global.scene.createSceneObject("RetrySign")
    o.setParent(board.getSceneObject())
    this.builder = createFlatBuilder()
    this.visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = this.builder.getMesh()
    const mat = shadows.poolMaterial.clone()
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    this.visual.mainMaterial = mat
    this.visual.setRenderOrder(RENDER_ORDER)
    this.visual.enabled = false
  }

  /** A try failed: the FAIL letters drop, then the sign is pushed up from the bottom middle of the screen. */
  raise(): void {
    this.fail.drop()
    this.upAt = getTime() + RETRY_DELAY
    this.downAt = -1
  }

  /** The next try starts: the letters are hauled up and the sign sinks away. */
  lower(): void {
    this.fail.lift()
    if (this.upAt >= 0 && this.downAt < 0) this.downAt = getTime()
  }

  /** Gone at once (the page was turned). */
  hide(): void {
    this.fail.hide()
    this.sunk()
  }

  private sunk(): void {
    this.upAt = this.downAt = -1
    this.visual.enabled = false
  }

  /** Call every frame. secondsLeft: until the next try (0 or less = no number on the sign). */
  update(secondsLeft: number): void {
    this.fail.update()
    const now = getTime()
    if (this.upAt < 0 || now < this.upAt) {
      this.visual.enabled = false
      return
    }
    // Rises with a little overshoot (back-out), sinks smoothly.
    const t = Math.min(1, (now - this.upAt) / RISE_TIME)
    const c = 1.6
    let rise = 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)
    if (this.downAt >= 0) {
      const d = Math.min(1, (now - this.downAt) / SINK_TIME)
      if (d >= 1) {
        this.sunk()
        return
      }
      rise *= 1 - d * d * (3 - 2 * d)
    }
    // The light drifts a little with the head: redraw a few times a second even when nothing else changes.
    const key = rise.toFixed(3) + "/" + Math.ceil(secondsLeft) + "/" + Math.floor(now * 4)
    if (!this.visual.enabled || key !== this.drawnKey) {
      this.drawnKey = key
      this.draw(rise, secondsLeft)
    }
    this.visual.enabled = true
  }

  private draw(rise: number, secondsLeft: number): void {
    this.verts.length = 0
    this.idx.length = 0
    const H = this.board.height
    const h = H * LETTER_H
    const textW = WORD.length * 0.72 * h
    const w = textW + h * 1.6
    const gap = h * 0.1
    const signH = h * 3 + gap * 2
    const hidden = -H * 0.5 - signH - 3
    const bottom = hidden + (H * this.restY - hidden) * rise

    // Posts behind the planks, up from the bottom edge (in pieces: the light fades down there).
    const postW = h * 0.45
    const postTop = bottom + signH * 0.5
    const n = 8
    for (const sx of [-w * 0.3, w * 0.3]) {
      for (let i = 0; i < n; i++) {
        const y0 = -H * 0.5 + ((postTop + H * 0.5) * i) / n
        const y1 = -H * 0.5 + ((postTop + H * 0.5) * (i + 1)) / n
        if (y1 > y0) this.poly([[sx - postW / 2, y0], [sx + postW / 2, y0], [sx + postW / 2, y1], [sx - postW / 2, y1]], 0.25)
      }
    }
    for (let k = 0; k < 3; k++) {
      const y0 = bottom + k * (h + gap)
      // Each plank is a little offset and a different length, like hand-cut wood.
      const off = (noise(k, 1) - 0.5) * h * 0.5
      const lw = w * (0.96 + 0.06 * noise(k, 2))
      this.plank(off - lw / 2, off + lw / 2, y0, y0 + h, k, 0.6)
    }
    // RETRY with the seconds under it, centred as a block on the planks.
    const lineGap = h * 0.4
    const blockBottom = bottom + (signH - (2 * h + lineGap)) / 2
    let x = -textW / 2
    for (const ch of WORD) {
      this.glyph(ch, x + 0.06 * h, blockBottom + h + lineGap, h)
      x += 0.72 * h
    }
    if (secondsLeft > 0) this.glyph("" + Math.max(1, Math.min(5, Math.ceil(secondsLeft))), -0.3 * h, blockBottom, h)
    replaceMesh(this.builder, this.verts, this.idx)
  }

  /** A rough wooden plank: uneven top and bottom edges, a couple of chips, a faint grain line. */
  private plank(x0: number, x1: number, y0: number, y1: number, id: number, shade: number): void {
    const n = 16
    const ph = y1 - y0
    const xs: number[] = []
    const tops: number[] = []
    const bots: number[] = []
    for (let i = 0; i <= n; i++) {
      const u = i / n
      let top = y1 - noise(id * 31 + i, 3) * 0.1 * ph
      let bot = y0 + noise(id * 31 + i, 4) * 0.1 * ph
      for (let c = 0; c < 2; c++) {
        const at = 0.1 + 0.8 * noise(id * 7 + c, 5)
        const bite = 0.25 * ph * Math.max(0, 1 - Math.abs(u - at) / 0.06)
        if (noise(id * 7 + c, 8) < 0.5) top -= bite
        else bot += bite
      }
      xs.push(x0 + (x1 - x0) * u)
      tops.push(top)
      bots.push(bot)
    }
    for (let i = 0; i < n; i++) {
      this.poly([[xs[i], bots[i]], [xs[i + 1], bots[i + 1]], [xs[i + 1], tops[i + 1]], [xs[i], tops[i]]], shade)
    }
    const gy = y0 + ph * (0.35 + 0.3 * noise(id, 12))
    this.line(x0 + ph * 0.3, gy, x1 - ph * 0.3, gy + ph * 0.04, ph * 0.05, shade - 0.12)
  }

  /** A letter or digit as round-capped strokes, at (x0, y0) bottom-left, height h. */
  private glyph(ch: string, x0: number, y0: number, h: number): void {
    const t = h * 0.13
    for (const stroke of GLYPHS[ch] || []) {
      for (let i = 0; i < stroke.length; i++) {
        const x = x0 + stroke[i][0] * h
        const y = y0 + stroke[i][1] * h
        this.disc(x, y, t * 0.5)
        if (i > 0) this.line(x0 + stroke[i - 1][0] * h, y0 + stroke[i - 1][1] * h, x, y, t, 0)
      }
    }
  }

  private line(x0: number, y0: number, x1: number, y1: number, thick: number, shade: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
    const nx = (-dy / len) * thick * 0.5
    const ny = (dx / len) * thick * 0.5
    this.poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], shade)
  }

  private disc(cx: number, cy: number, r: number): void {
    const pts: number[][] = []
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    this.poly(pts, 0)
  }

  /** A convex shape lit by the lamp where it is (so it fades with the light's soft edge), kept on the screen. */
  private poly(pts: number[][], shade: number): void {
    const floor = -this.board.height * 0.5
    if (this.x !== 0) pts = pts.map((p) => [p[0] + this.x, p[1]])
    let cx = 0
    let cy = 0
    for (const p of pts) {
      cx += p[0] / pts.length
      cy += p[1] / pts.length
    }
    if (shade > 0) {
      const y = Math.max(floor, cy)
      const light = this.shadows.lightAt(cx, y)
      const k = shade * this.shadows.visibilityAt(cx, y)
      this.r = light.x * k
      this.g = light.y * k
      this.b = light.z * k
    } else {
      this.r = this.g = this.b = 0
    }
    const first = this.verts.length / FLOATS_PER_VERTEX
    for (const p of pts) pushVertex(this.verts, p[0], Math.max(floor, p[1]), 0.2, 0, 0, this.r, this.g, this.b, 1)
    // Both windings: the shapes are drawn either way round.
    for (let i = 1; i < pts.length - 1; i++) this.idx.push(first, first + i, first + i + 1, first, first + i + 1, first + i)
  }
}
