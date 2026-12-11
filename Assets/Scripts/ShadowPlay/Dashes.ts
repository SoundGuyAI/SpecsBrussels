/** Dashes: dashed outlines drawn as shadows on the screen (the hands on the cover, the stars on the success page). */
import {FLOATS_PER_VERTEX, pushVertex} from "./FlatMesh"
import {ShadowRenderer} from "./ShadowRenderer"

/** One dash and gap, board cm, cut into steps to follow the curves; how many are dash. */
export const DASH_PERIOD = 4
export const DASH_STEPS = 8
const DASH_ON = 5
export const DASH_WIDTH = 0.75
/** Darkness of the dashes: waiting, done. */
export const DASH_WAITING = 0.5
export const DASH_FITS = 0.7

/** The colour, rgb 0..1, of a shadow `dark` (0..1) at a point of the screen, for Min blending. */
export function shadowColor(shadows: ShadowRenderer, x: number, y: number, dark: number): vec3 {
  // The lamp's light here, less the darkness.
  const light = shadows.lightAt(x, y)
  const s = shadows.visibilityAt(x, y)
  const k = 1 - dark * s
  return new vec3(k * (light.x * s + 1 - s), k * (light.y * s + 1 - s), k * (light.z * s + 1 - s))
}

/** One dash: a ribbon along the closed line from point `from`. */
export function drawDash(
  shadows: ShadowRenderer, verts: number[], idx: number[], line: number[][], from: number, width: number, dark: number
): void {
  const mid = line[from + Math.floor(DASH_ON / 2)]
  const c = shadowColor(shadows, mid[0], mid[1], dark)
  const n = line.length
  const first = verts.length / FLOATS_PER_VERTEX
  for (let i = 0; i <= DASH_ON; i++) {
    const at = line[(from + i) % n]
    const prev = line[(from + i - 1 + n) % n]
    const next = line[(from + i + 1) % n]
    const dx = next[0] - prev[0]
    const dy = next[1] - prev[1]
    const h = (width * 0.5) / Math.max(1e-6, Math.sqrt(dx * dx + dy * dy))
    pushVertex(verts, at[0] - dy * h, at[1] + dx * h, 0.06, 0, 0, c.x, c.y, c.z, 1)
    pushVertex(verts, at[0] + dy * h, at[1] - dx * h, 0.06, 0, 0, c.x, c.y, c.z, 1)
    if (i === 0) continue
    // Both windings: a mirrored outline runs the other way round.
    const v = first + i * 2
    idx.push(v - 2, v - 1, v + 1, v - 2, v + 1, v, v - 2, v + 1, v - 1, v - 2, v, v + 1)
  }
}

/** Evenly spaced points round a closed line: `steps` of them for every `period` (about) of its length. */
export function resample(line: number[][], period: number, steps: number): number[][] {
  const n = line.length
  const lengths: number[] = []
  let total = 0
  for (let i = 0; i < n; i++) {
    const a = line[i]
    const b = line[(i + 1) % n]
    lengths.push(Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])))
    total += lengths[i]
  }
  const count = Math.max(1, Math.round(total / period)) * steps
  const out: number[][] = []
  let i = 0
  let before = 0
  for (let k = 0; k < count; k++) {
    const want = (k / count) * total
    while (i < n - 1 && before + lengths[i] < want) before += lengths[i++]
    const t = lengths[i] > 0 ? Math.min(1, (want - before) / lengths[i]) : 0
    const a = line[i]
    const b = line[(i + 1) % n]
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}
