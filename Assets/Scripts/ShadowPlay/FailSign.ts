/**
 * FailSign: the letters F, A, I, L that drop from above the screen on chains when a try fails, on every Shadow
 * Play level (RetrySign owns it). They fall one after another, snap taut, swing and knock into each other, and are
 * hauled back up when the next try starts.
 *
 * Drawn over everything else on the screen: a solid lit backing first, then the letters' soft shadows on it, so they
 * stand out from dark scenery too. On the plain light the backing can't be seen.
 */
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"

/**
 * Draw order of the FAIL letters and the RETRY sign: in front of everything on the screen (the levels' art, effects
 * and the hand shadows are 8 or less), behind the book's pop-ups (10).
 */
export const FRONT_ORDER = 9
/** The FAIL letters' lit backing: just under them. */
const BACKING_ORDER = 8

/** Letter height, as a fraction of the screen's height, and the soft edge of the shadows, cm. */
const LETTER_H = 0.16
const EDGE = 0.6

/**
 * Letters for the hanging FAIL sign, same style as the numerals: strokes in letter units (height 1,
 * width 0.6, origin bottom-left). `hang` is the stroke point the chain's ring is wired to.
 */
const LETTERS: {[ch: string]: {strokes: number[][][]; hang: number[]}} = {
  F: {strokes: [[[0.12, 0.0], [0.12, 1.0], [0.52, 1.0]], [[0.12, 0.53], [0.44, 0.53]]], hang: [0.3, 1.0]},
  A: {strokes: [[[0.04, 0.0], [0.3, 1.0], [0.56, 0.0]], [[0.14, 0.36], [0.46, 0.36]]], hang: [0.3, 1.0]},
  I: {strokes: [[[0.3, 0.0], [0.3, 1.0]], [[0.16, 1.0], [0.44, 1.0]], [[0.16, 0.0], [0.44, 0.0]]], hang: [0.3, 1.0]},
  L: {strokes: [[[0.12, 1.0], [0.12, 0.0], [0.52, 0.0]]], hang: [0.12, 1.0]}
}

/** A point in the sign's little physics simulation (Verlet: position and previous position). */
interface SimPoint {
  x: number
  y: number
  px: number
  py: number
  /** Inverse mass: 0 = pinned (the chain's anchor). */
  w: number
}

/** One letter of the FAIL sign on its chain: points 0..n-1 are the chain (0 = anchor), then the letter's top and bottom. */
interface HangingLetter {
  ch: string
  pts: SimPoint[]
  /** Length of one chain link, cm. */
  link: number
  /** Time it starts to fall (the letters drop one after another). */
  release: number
}

export class FailSign {
  private builder: MeshBuilder
  private visual: RenderMeshVisual
  private verts: number[] = []
  private idx: number[] = []
  /** The letters' shapes again, plain lit. */
  private backBuilder: MeshBuilder
  private backVisual: RenderMeshVisual
  private backVerts: number[] = []
  private light: vec3 = vec3.one()
  private time = 0
  /** The letters (none = no sign), and whether they are being hauled back up. */
  private failSign: HangingLetter[] = []
  private failLifting = false

  constructor(private board: ShadowBoard, private shadows: ShadowRenderer) {
    const o = global.scene.createSceneObject("FailSign")
    o.setParent(board.getSceneObject())
    this.builder = createFlatBuilder()
    this.visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.visual.mesh = this.builder.getMesh()
    this.visual.mainMaterial = shadows.shadowMaterial
    this.visual.setRenderOrder(FRONT_ORDER)
    this.visual.enabled = false

    this.backBuilder = createFlatBuilder()
    this.backVisual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.backVisual.mesh = this.backBuilder.getMesh()
    const mat = shadows.poolMaterial.clone()
    mat.mainPass.depthTest = false
    mat.mainPass.depthWrite = false
    this.backVisual.mainMaterial = mat
    this.backVisual.setRenderOrder(BACKING_ORDER)
    this.backVisual.enabled = false
  }

  private get failH(): number {
    return this.board.height * LETTER_H
  }
  private get halfH(): number {
    return this.board.height * 0.5
  }

  /**
   * Drops F, A, I, L from above the screen, each on its own chain hanging from just above the top edge.
   * They fall one after another, snap taut, swing, knock into each other and settle with a small sway.
   */
  drop(): void {
    const h = this.failH
    const top = this.halfH + 3
    const rest = this.halfH * 0.5 // where the letters' tops end up
    const spacing = h * 0.78 // close enough that swinging letters bump
    const word = "FAIL"
    const n = 8
    const lengths = [1.0, 1.08, 0.94, 1.04]
    this.failSign = []
    this.failLifting = false
    for (let i = 0; i < word.length; i++) {
      const ax = (i - (word.length - 1) / 2) * spacing
      const rope = Math.max(4, top - rest) * lengths[i]
      const link = rope / n // n links: between the n chain points, and from the last one to the letter
      const pts: SimPoint[] = []
      // Chain bunched up just above the anchor, the letter above it: all off screen, ready to fall.
      const lift = 4 + i * 2.5
      for (let k = 0; k < n; k++) {
        const x = ax + (Math.random() - 0.5) * 1.5
        const y = top + lift * (k / (n - 1))
        pts.push({x, y, px: x, py: y, w: k === 0 ? 0 : 1})
      }
      const tx = ax + (Math.random() - 0.5) * 3
      const ty = top + lift + 2
      // The letter is heavier than the chain links.
      pts.push({x: tx, y: ty, px: tx, py: ty, w: 0.25})
      pts.push({x: tx, y: ty - h, px: tx, py: ty - h, w: 0.25})
      this.failSign.push({ch: word[i], pts, link, release: this.time + i * 0.18})
    }
  }

  /** Hauls the letters back up out of the way. */
  lift(): void {
    if (this.failSign.length > 0) this.failLifting = true
  }

  /** Gone at once. */
  hide(): void {
    this.failSign = []
    this.failLifting = false
    this.visual.enabled = this.backVisual.enabled = false
  }

  /** Call every frame. */
  update(): void {
    if (this.failSign.length > 0) {
      const dt = Math.min(0.05, getDeltaTime())
      this.time += dt
      this.simulate(dt)
    }
    this.visual.enabled = this.backVisual.enabled = this.failSign.length > 0
    if (this.visual.enabled) this.drawFailSign()
  }

  private simulate(dt: number): void {
    const h = this.failH
    const sub = 6
    const sdt = dt / sub
    const gravity = 700
    for (let step = 0; step < sub; step++) {
      for (let li = 0; li < this.failSign.length; li++) {
        const L = this.failSign[li]
        if (this.time < L.release) continue
        // A light breeze keeps a small sway once they settle.
        const breeze = 18 * Math.sin(this.time * 0.9 + li * 1.3)
        for (const pt of L.pts) {
          if (pt.w === 0) continue
          const damp = 1 - 0.9 * sdt
          const vx = (pt.x - pt.px) * damp
          const vy = (pt.y - pt.py) * damp
          pt.px = pt.x
          pt.py = pt.y
          pt.x += vx + breeze * sdt * sdt
          pt.y += vy - gravity * sdt * sdt
        }
      }
      // Hauling the sign back up: the anchors rise.
      if (this.failLifting) {
        for (const L of this.failSign) {
          L.pts[0].y += 90 * sdt
          L.pts[0].py = L.pts[0].y
        }
      }
      for (let it = 0; it < 4; it++) {
        for (const L of this.failSign) {
          const n = L.pts.length
          // Chain links: a chain can go slack, never stretch.
          for (let k = 0; k < n - 2; k++) this.keepDistance(L.pts[k], L.pts[k + 1], L.link, true)
          // The letter itself is rigid, top to bottom.
          this.keepDistance(L.pts[n - 2], L.pts[n - 1], h, false)
        }
        // Neighbouring letters bump into each other (three circles down each letter).
        for (let li = 0; li + 1 < this.failSign.length; li++) this.bumpLetters(this.failSign[li], this.failSign[li + 1], h)
      }
    }
    if (this.failLifting) {
      let gone = true
      for (const L of this.failSign) if (L.pts[L.pts.length - 1].y < this.halfH + 6) gone = false
      if (gone) {
        this.failSign = []
        this.failLifting = false
      }
    }
  }

  /** Keeps two points `len` apart (or, for a chain, no further than `len`), moving each by its inverse mass. */
  private keepDistance(a: SimPoint, b: SimPoint, len: number, slack: boolean): void {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d < 0.0001 || (slack && d <= len)) return
    const w = a.w + b.w
    if (w <= 0) return
    const k = (d - len) / (d * w)
    a.x += dx * k * a.w
    a.y += dy * k * a.w
    b.x -= dx * k * b.w
    b.y -= dy * k * b.w
  }

  /** Pushes two hanging letters apart where they overlap, treating each as three circles down its length. */
  private bumpLetters(A: HangingLetter, B: HangingLetter, h: number): void {
    const r = h * 0.3
    const at = A.pts[A.pts.length - 2]
    const ab = A.pts[A.pts.length - 1]
    const bt = B.pts[B.pts.length - 2]
    const bb = B.pts[B.pts.length - 1]
    for (const s of [0.3, 0.6, 0.9]) {
      for (const t of [0.3, 0.6, 0.9]) {
        const ax = at.x + (ab.x - at.x) * s
        const ay = at.y + (ab.y - at.y) * s
        const bx = bt.x + (bb.x - bt.x) * t
        const by = bt.y + (bb.y - bt.y) * t
        const dx = bx - ax
        const dy = by - ay
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d >= 2 * r || d < 0.0001) continue
        // Split the push between the two letters, and along each letter by where the circles are.
        const push = (2 * r - d) * 0.5
        const nx = dx / d
        const ny = dy / d
        at.x -= nx * push * (1 - s)
        at.y -= ny * push * (1 - s)
        ab.x -= nx * push * s
        ab.y -= ny * push * s
        bt.x += nx * push * (1 - t)
        bt.y += ny * push * (1 - t)
        bb.x += nx * push * t
        bb.y += ny * push * t
      }
    }
  }

  /** The chains (links alternately face-on rings and edge-on bars) and the letters. */
  private drawFailSign(): void {
    this.verts.length = 0
    this.idx.length = 0
    this.backVerts.length = 0
    const h = this.failH
    for (const L of this.failSign) {
      const n = L.pts.length
      for (let k = 0; k < n - 2; k++) {
        const a = L.pts[k]
        const b = L.pts[k + 1]
        if (k % 2 === 0) this.ring((a.x + b.x) / 2, (a.y + b.y) / 2, b.x - a.x, b.y - a.y, L.link * 0.62, 0.55, 0.28)
        else this.line(a.x, a.y, b.x, b.y, 0.4)
      }
      // The letter, in its own frame: down from its top point, rotated with the swing.
      const t = L.pts[n - 2]
      const bot = L.pts[n - 1]
      let dx = bot.x - t.x
      let dy = bot.y - t.y
      const dl = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
      dx /= dl
      dy /= dl
      const rx = -dy // right of "down"
      const ry = dx
      const glyph = LETTERS[L.ch]
      const g = h * 0.92 // glyph height: the ring hangs a little above it
      const ox = glyph.hang[0]
      const toWorld = (gx: number, gy: number): number[] => {
        const lx = (gx - 0.3) * g
        const ly = (1 - gy) * g + h * 0.08
        return [t.x + rx * lx + dx * ly, t.y + ry * lx + dy * ly]
      }
      // Wire from the ring to the letter's hang point, then the ring itself.
      const hp = toWorld(ox, 1.0)
      this.line(t.x, t.y, hp[0], hp[1], 0.35)
      this.ring(t.x, t.y, dx, dy, h * 0.05, h * 0.05, 0.3)
      const thick = g * 0.15
      for (const stroke of glyph.strokes) {
        for (let i = 0; i < stroke.length; i++) {
          const q = toWorld(stroke[i][0], stroke[i][1])
          this.disc(q[0], q[1], thick * 0.5)
          if (i > 0) {
            const q0 = toWorld(stroke[i - 1][0], stroke[i - 1][1])
            this.line(q0[0], q0[1], q[0], q[1], thick)
          }
        }
      }
    }
    replaceMesh(this.builder, this.verts, this.idx)
    replaceMesh(this.backBuilder, this.backVerts, this.idx)
  }

  // ---------- drawing (Min blended: shade 0 = full shadow, 1 = the plain light, i.e. nothing) ----------

  /** Takes the lamp's light on the wall at (x, y) for the next shape. */
  private lightFrom(x: number, y: number): void {
    const l = this.shadows.lightAt(x, y)
    this.light = l.uniformScale(this.shadows.visibilityAt(x, y))
  }

  private vertex(x: number, y: number, shade: number): void {
    pushVertex(this.verts, x, y, 0.1, 0, 0, this.light.x * shade, this.light.y * shade, this.light.z * shade, 1)
    pushVertex(this.backVerts, x, y, 0.1, 0, 0, this.light.x, this.light.y, this.light.z, 1)
  }

  /** Joins consecutive rows of `n` vertices into a band, from vertex `first`; closed = each row is a loop. */
  private bands(first: number, rows: number, n: number, closed: boolean): void {
    for (let k = 0; k + 1 < rows; k++) {
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = first + k * n + i
        const b = first + k * n + ((i + 1) % n)
        // Both windings: the shapes are drawn either way round.
        this.idx.push(a, b, b + n, a, b + n, a + n, a, b + n, b, a, a + n, b + n)
      }
    }
  }

  /** A thick line with soft sides. */
  private line(x0: number, y0: number, x1: number, y1: number, thick: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
    const nx = -dy / len
    const ny = dx / len
    const f = Math.min(EDGE, thick)
    this.lightFrom((x0 + x1) / 2, (y0 + y1) / 2)
    const first = this.verts.length / FLOATS_PER_VERTEX
    for (const [off, shade] of [[thick / 2 + f, 1], [thick / 2, 0], [-thick / 2, 0], [-thick / 2 - f, 1]]) {
      this.vertex(x0 + nx * off, y0 + ny * off, shade)
      this.vertex(x1 + nx * off, y1 + ny * off, shade)
    }
    this.bands(first, 4, 2, false)
  }

  private disc(cx: number, cy: number, r: number): void {
    const n = 12
    this.lightFrom(cx, cy)
    const first = this.verts.length / FLOATS_PER_VERTEX
    for (const [radius, shade] of [[0, 0], [r, 0], [r + Math.min(EDGE, r * 2), 1]]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        this.vertex(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, shade)
      }
    }
    this.bands(first, 3, n, true)
  }

  /** An oval ring outline (a chain link seen face-on) centred at (cx, cy), long axis along (ax, ay). */
  private ring(cx: number, cy: number, ax: number, ay: number, halfLen: number, halfWidth: number, thick: number): void {
    const l = Math.max(0.0001, Math.sqrt(ax * ax + ay * ay))
    const ux = ax / l
    const uy = ay / l
    const n = 12
    const t = thick * 0.5
    this.lightFrom(cx, cy)
    const f = Math.min(EDGE, thick)
    const first = this.verts.length / FLOATS_PER_VERTEX
    for (const [off, shade] of [[t + f, 1], [t, 0], [-t, 0], [-t - f, 1]]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const u = Math.cos(a) * Math.max(0.01, halfLen + off)
        const v = Math.sin(a) * Math.max(0.01, halfWidth + off)
        this.vertex(cx + ux * u - uy * v, cy + uy * u + ux * v, shade)
      }
    }
    this.bands(first, 4, n, true)
  }
}
