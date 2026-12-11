/**
 * Countdown: the 3-2-1 every level shows before it starts. One font, weight, softness and place for all of them,
 * drawn as a soft-edged shadow into the level's own Min-blended mesh.
 */
import {FLOATS_PER_VERTEX, pushVertex} from "./FlatMesh"
import {ShadowBoard} from "./ShadowBoard"

/** Line width, in digit heights. */
const WEIGHT = 0.12
/** Darkness of the shadow: 0 = black, 1 = none. */
const SHADE = 0.5
/** Soft rim round the lines, cm. */
const SOFT = 0.6
/** Just in front of the levels' art, cm. */
const Z = 0.12
const CAP_STEPS = 12

/** Points along a circular arc, angles in degrees (y up), in digit units (1 = digit height). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): number[][] {
  const n = 14
  const pts: number[][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

/** Each numeral as one stroke: origin at the bottom-left, height 1, width about 0.6. */
const DIGITS: {[d: number]: number[][]} = {
  1: [[0.14, 0.8], [0.36, 1.0], [0.36, 0.0]],
  2: arc(0.3, 0.73, 0.23, 165, -35).concat([[0.06, 0.0], [0.56, 0.0]]),
  3: arc(0.29, 0.77, 0.2, 155, -90).concat(arc(0.29, 0.3, 0.27, 90, -155).slice(1))
}

/** Board y of the bottom of the digit: below the light's soft top edge. Its x centre is 0. */
function countdownY(board: ShadowBoard, height: number): number {
  const hh = board.height * 0.5
  return hh - Math.max(16, hh * 0.5) - height
}

/** Adds the digit for `secondsLeft` (3, 2, 1) to a mesh, `height` cm tall, in `light` (the lamp's colour) darkened. */
export function drawCountdown(
  verts: number[], idx: number[], board: ShadowBoard, light: vec3, secondsLeft: number, height: number
): void {
  const stroke = DIGITS[Math.max(1, Math.min(3, Math.ceil(secondsLeft)))]
  const r = height * WEIGHT * 0.5
  const x0 = -0.3 * height
  const y0 = countdownY(board, height)

  /** A counter-clockwise shape and its rim, which fades to the plain light (so under Min blending it vanishes). */
  const shape = (inner: number[][], outer: number[][]): void => {
    const n = inner.length
    const first = verts.length / FLOATS_PER_VERTEX
    for (const [x, y] of inner) pushVertex(verts, x, y, Z, 0, 0, light.x * SHADE, light.y * SHADE, light.z * SHADE, 1)
    for (const [x, y] of outer) pushVertex(verts, x, y, Z, 0, 0, light.x, light.y, light.z, 1)
    for (let i = 2; i < n; i++) idx.push(first, first + i - 1, first + i)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      idx.push(first + i, first + n + j, first + j, first + i, first + n + i, first + n + j)
    }
  }
  const ring = (x: number, y: number, radius: number): number[][] => {
    const pts: number[][] = []
    for (let i = 0; i < CAP_STEPS; i++) {
      const a = (i / CAP_STEPS) * Math.PI * 2
      pts.push([x + Math.cos(a) * radius, y + Math.sin(a) * radius])
    }
    return pts
  }

  for (let i = 0; i < stroke.length; i++) {
    const x = x0 + stroke[i][0] * height
    const y = y0 + stroke[i][1] * height
    // Round joins and ends.
    shape(ring(x, y, r), ring(x, y, r + SOFT))
    if (i === 0) continue
    const px = x0 + stroke[i - 1][0] * height
    const py = y0 + stroke[i - 1][1] * height
    const len = Math.max(0.0001, Math.sqrt((x - px) * (x - px) + (y - py) * (y - py)))
    const nx = -(y - py) / len
    const ny = (x - px) / len
    const bar = (half: number): number[][] => [
      [px - nx * half, py - ny * half], [x - nx * half, y - ny * half],
      [x + nx * half, y + ny * half], [px + nx * half, py + ny * half]
    ]
    shape(bar(r), bar(r + SOFT))
  }
}
