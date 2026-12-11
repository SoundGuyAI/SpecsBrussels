/**
 * StarPage: the success page, shown on the screen in place of a solved level until the page is turned. Three dashed
 * stars, one to three of them filled in for how quickly the page was solved (StarRules), and then, once
 * they are all in, "Turn the page to continue". Made and updated by ShadowRenderer, so it needs no scene set-up.
 */
import {DASH_FITS, DASH_STEPS, DASH_WAITING, DASH_WIDTH, drawDash, resample, shadowColor} from "./Dashes"
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {lockUnsolvedPages, starsWon, successCount} from "./LevelProgress"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"

/** The stars, board cm: their centres, and the size of their points and of the dips between. */
const STARS = [[-13.5, 0], [0, 4], [13.5, 0]]
const STAR_OUTER = 6.5
const STAR_INNER = 3.1
/** The dashes round them are finer than the hands', to suit their size. */
const STAR_DASH_WIDTH = DASH_WIDTH * 0.6
/** A filled star's size inside its dashes, and when the stars fill: the first, then one after another (s). */
const FILL_SIZE = 0.82
const FILL_FIRST = 0.6
const FILL_EVERY = 0.45
const FILL_TIME = 0.3
/** How long after the last star has filled the message comes up (s). */
const MESSAGE_AFTER = 0.25

const MESSAGE = "Turn the page to continue"
/** The message: its capitals' height and its baseline, board cm; line width and gap between letters, in heights. */
const TEXT_H = 4.6
const TEXT_Y = -21
const TEXT_WEIGHT = 0.13
const TEXT_GAP = 0.2
const TEXT_SOFT = 0.25
const Z = 0.06

function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): number[][] {
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 24))
  const pts: number[][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry])
  }
  return pts
}

const ROUND = arc(0.27, 0.31, 0.27, 0.31, 0, 360)
const ARCH = arc(0.25, 0.37, 0.25, 0.25, 180, 0).concat([[0.5, 0]])

/** The message's letters: width, and strokes (baseline at 0, capitals 1 high, small letters 0.62). */
const LETTERS: {[ch: string]: {w: number; strokes: number[][][]}} = {
  T: {w: 0.6, strokes: [[[0, 1], [0.6, 1]], [[0.3, 1], [0.3, 0]]]},
  a: {w: 0.54, strokes: [ROUND, [[0.54, 0.62], [0.54, 0]]]},
  c: {w: 0.48, strokes: [arc(0.28, 0.31, 0.28, 0.31, 45, 315)]},
  e: {w: 0.54, strokes: [[[0.02, 0.33], [0.52, 0.33]], arc(0.27, 0.31, 0.27, 0.31, 5, 320)]},
  g: {w: 0.54, strokes: [ROUND, [[0.54, 0.62], [0.54, -0.08]].concat(arc(0.28, -0.08, 0.26, 0.22, 0, -150))]},
  h: {w: 0.5, strokes: [[[0, 1], [0, 0]], ARCH]},
  i: {w: 0.06, strokes: [[[0.03, 0.62], [0.03, 0]], [[0.03, 0.85], [0.03, 0.87]]]},
  n: {w: 0.5, strokes: [[[0, 0.62], [0, 0]], ARCH]},
  o: {w: 0.54, strokes: [ROUND]},
  p: {w: 0.54, strokes: [[[0, 0.62], [0, -0.3]], ROUND]},
  r: {w: 0.36, strokes: [[[0, 0.62], [0, 0]], arc(0.26, 0.34, 0.26, 0.28, 180, 65)]},
  t: {w: 0.36, strokes: [[[0.14, 0.9], [0.14, 0.16]].concat(arc(0.28, 0.16, 0.14, 0.16, 180, 290)), [[0, 0.62], [0.34, 0.62]]]},
  u: {w: 0.5, strokes: [[[0, 0.62]].concat(arc(0.25, 0.25, 0.25, 0.25, 180, 360)), [[0.5, 0.62], [0.5, 0]]]},
  " ": {w: 0.2, strokes: []}
}

/** The ten corners of a star, the first point straight up. */
function starCorners(cx: number, cy: number, scale: number): number[][] {
  const pts: number[][] = []
  for (let i = 0; i < 10; i++) {
    const r = (i % 2 === 0 ? STAR_OUTER : STAR_INNER) * scale
    const a = Math.PI / 2 - (i * Math.PI) / 5
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

export class StarPage {
  private builder: MeshBuilder
  private visual: RenderMeshVisual
  private outlines: number[][][] = []
  private seen = 0
  /** The spread it is showing on (-1 = not showing), and for how long. */
  private spread = -1
  private age = 0
  private drawnKey = ""

  constructor(private board: ShadowBoard, private shadows: ShadowRenderer) {
    const o = global.scene.createSceneObject("StarPage")
    o.setParent(board.getSceneObject())
    this.builder = createFlatBuilder()
    this.visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = this.builder.getMesh()
    this.visual.mainMaterial = shadows.shadowMaterial
    this.visual.setRenderOrder(7)
    this.visual.enabled = false
    for (const [x, y] of STARS) {
      // Two dashes a side, every other one wrapped round a corner.
      const corners = starCorners(x, y, 1)
      const side = corners[0].map((v, i) => v - corners[1][i])
      const line = resample(corners, Math.sqrt(side[0] * side[0] + side[1] * side[1]) / 2, DASH_STEPS)
      this.outlines.push(line.slice(-2).concat(line.slice(0, -2)))
    }
    lockUnsolvedPages()
  }

  /** Call every frame. */
  update(): void {
    const spread = this.board.popUpBook.getSpreadIndex()
    if (successCount() !== this.seen) {
      this.seen = successCount()
      this.spread = spread
      this.age = 0
      this.drawnKey = ""
      print("[StarPage] " + starsWon() + " star(s): turn the page to continue.")
    }
    if (this.spread !== spread) this.spread = -1
    this.visual.enabled = this.spread >= 0
    if (this.spread < 0) return
    this.age += getDeltaTime()
    this.draw()
  }

  private draw(): void {
    const starsIn = FILL_FIRST + FILL_EVERY * Math.max(0, starsWon() - 1) + FILL_TIME
    const filling = this.age < starsIn + 0.1
    // Settled: only redraw as the light changes (it drifts with the head, and blends as the page turns).
    const c = this.shadows.tonedLampColor
    const key = [c.x, c.y, c.z].map((v) => v.toFixed(3)).join() + "/" + Math.floor(this.age * 4)
    if (!filling && key === this.drawnKey) return
    this.drawnKey = key
    const verts: number[] = []
    const idx: number[] = []
    for (let s = 0; s < 3; s++) {
      const k = s < starsWon() ? (this.age - FILL_FIRST - FILL_EVERY * s) / FILL_TIME : 0
      const line = this.outlines[s]
      for (let from = 0; from < line.length; from += DASH_STEPS) {
        drawDash(this.shadows, verts, idx, line, from, STAR_DASH_WIDTH, k > 0 ? DASH_FITS : DASH_WAITING)
      }
      if (k > 0) this.fillStar(verts, idx, s, Math.min(1, k))
    }
    if (this.age >= starsIn + MESSAGE_AFTER) this.message(verts, idx)
    replaceMesh(this.builder, verts, idx)
  }

  /** A solid star inside its dashes, popping up to size as k goes 0 to 1. */
  private fillStar(verts: number[], idx: number[], star: number, k: number): void {
    const u = k - 1
    const size = FILL_SIZE * Math.max(0, 1 + 2.7 * u * u * u + 1.7 * u * u)
    const [cx, cy] = STARS[star]
    const first = verts.length / FLOATS_PER_VERTEX
    for (const [x, y] of [[cx, cy]].concat(starCorners(cx, cy, size))) {
      const c = shadowColor(this.shadows, x, y, DASH_FITS)
      pushVertex(verts, x, y, Z, 0, 0, c.x, c.y, c.z, 1)
    }
    for (let i = 0; i < 10; i++) {
      const a = first + 1 + i
      const b = first + 1 + ((i + 1) % 10)
      idx.push(first, a, b, first, b, a)
    }
  }

  private message(verts: number[], idx: number[]): void {
    let width = -TEXT_GAP
    for (const ch of MESSAGE) width += LETTERS[ch].w + TEXT_GAP
    let x = (-width / 2) * TEXT_H
    for (const ch of MESSAGE) {
      const letter = LETTERS[ch]
      const mid = x + letter.w * 0.5 * TEXT_H
      const ink = shadowColor(this.shadows, mid, TEXT_Y, DASH_FITS)
      const rim = shadowColor(this.shadows, mid, TEXT_Y, 0)
      for (const stroke of letter.strokes) {
        this.ribbon(verts, idx, stroke.map((p) => [x + p[0] * TEXT_H, TEXT_Y + p[1] * TEXT_H]), ink, rim)
      }
      x += (letter.w + TEXT_GAP) * TEXT_H
    }
  }

  /** A soft-edged line: four points across (rim, ink, ink, rim) at each point along it. */
  private ribbon(verts: number[], idx: number[], line: number[][], ink: vec3, rim: vec3): void {
    const r = TEXT_H * TEXT_WEIGHT * 0.5
    const n = line.length
    const first = verts.length / FLOATS_PER_VERTEX
    for (let i = 0; i < n; i++) {
      const a = line[Math.max(0, i - 1)]
      const b = line[Math.min(n - 1, i + 1)]
      const len = Math.max(1e-6, Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])))
      const dx = (b[0] - a[0]) / len
      const dy = (b[1] - a[1]) / len
      // The ends stick out by half the line's width.
      const end = i === 0 ? -r : i === n - 1 ? r : 0
      const px = line[i][0] + dx * end
      const py = line[i][1] + dy * end
      for (const [w, c] of [[-r - TEXT_SOFT, rim], [-r, ink], [r, ink], [r + TEXT_SOFT, rim]] as [number, vec3][]) {
        pushVertex(verts, px - dy * w, py + dx * w, Z, 0, 0, c.x, c.y, c.z, 1)
      }
      if (i === 0) continue
      for (let k = 0; k < 3; k++) {
        const v = first + (i - 1) * 4 + k
        idx.push(v, v + 4, v + 5, v, v + 5, v + 1, v, v + 5, v + 4, v, v + 1, v + 5)
      }
    }
  }
}
