/**
 * PopUpBookMeshBuilder: runtime MeshBuilder geometry (rounded pages, card quads, boxes, grids).
 * Vertex layout: position(3) normal(3) texture0(2) color(4). Owns: geometry only.
 */
export interface MeshData {
  v: number[]
  i: number[]
}

const FPV = 12

export function createMeshBuilder(): MeshBuilder {
  const builder = new MeshBuilder([
    {name: "position", components: 3},
    {name: "normal", components: 3, normalized: true},
    {name: "texture0", components: 2},
    {name: "color", components: 4}
  ])
  builder.topology = MeshTopology.Triangles
  builder.indexType = MeshIndexType.UInt16
  return builder
}

export function toRenderMesh(d: MeshData): RenderMesh {
  const b = createMeshBuilder()
  b.appendVerticesInterleaved(d.v)
  b.appendIndices(d.i)
  if (b.isValid()) b.updateMesh()
  return b.getMesh()
}

function pv(
  o: number[], x: number, y: number, z: number, nx: number, ny: number, nz: number,
  u: number, v: number, c: vec4
): void {
  o.push(x, y, z, nx, ny, nz, u, v, c.x, c.y, c.z, c.w)
}

export function mergeData(a: MeshData, b: MeshData): MeshData {
  const off = a.v.length / FPV
  return {v: a.v.concat(b.v), i: a.i.concat(b.i.map((k) => k + off))}
}

/**
 * Page face in the XZ plane at height y: x in [0,w] (spine at x=0), z in [-d/2,d/2].
 * Outer corners (x=w) are rounded; spine corners are square. up=true faces +Y, else -Y.
 */
export function pageFace(
  w: number, d: number, r: number, y: number, up: boolean,
  colorAt: (x: number, z: number) => vec4, seg: number = 6
): MeshData {
  const pts: number[][] = [[0, d / 2], [w - r, d / 2]]
  for (let s = 1; s <= seg; s++) {
    const a = Math.PI / 2 - (s / seg) * (Math.PI / 2)
    pts.push([w - r + Math.cos(a) * r, d / 2 - r + Math.sin(a) * r])
  }
  for (let s = 1; s <= seg; s++) {
    const a = -(s / seg) * (Math.PI / 2)
    pts.push([w - r + Math.cos(a) * r, -d / 2 + r + Math.sin(a) * r])
  }
  pts.push([0, -d / 2])
  const v: number[] = []
  const idx: number[] = []
  const ny = up ? 1 : -1
  pv(v, w / 2, y, 0, 0, ny, 0, 0.5, 0.5, colorAt(w / 2, 0))
  for (const p of pts) pv(v, p[0], y, p[1], 0, ny, 0, p[0] / w, 0.5 - p[1] / d, colorAt(p[0], p[1]))
  const n = pts.length
  for (let k = 0; k < n; k++) {
    const a = 1 + k
    const b = 1 + ((k + 1) % n)
    if (up) idx.push(0, a, b)
    else idx.push(0, b, a)
  }
  return {v, i: idx}
}

/** Upright card quad in XY, bottom-centre origin, facing +Z. */
export function cardQuad(w: number, h: number, c: vec4, uv: number[] = [0, 0, 1, 1]): MeshData {
  const v: number[] = []
  const [u0, v0, u1, v1] = uv
  pv(v, -w / 2, 0, 0, 0, 0, 1, u0, v0, c)
  pv(v, w / 2, 0, 0, 0, 0, 1, u1, v0, c)
  pv(v, w / 2, h, 0, 0, 0, 1, u1, v1, c)
  pv(v, -w / 2, h, 0, 0, 0, 1, u0, v1, c)
  return {v, i: [0, 1, 2, 0, 2, 3]}
}

/** Centred grid quad in XY facing +Z with per-vertex colour. */
export function gridQuad(w: number, h: number, nx: number, ny: number, colorAt: (x: number, y: number) => vec4): MeshData {
  const v: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= ny; j++) {
    for (let k = 0; k <= nx; k++) {
      const x = (k / nx - 0.5) * w
      const y = (j / ny - 0.5) * h
      pv(v, x, y, 0, 0, 0, 1, k / nx, j / ny, colorAt(x, y))
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let k = 0; k < nx; k++) {
      const a = j * (nx + 1) + k
      const b = a + 1
      const c = a + nx + 1
      const e = c + 1
      idx.push(a, b, e, a, e, c)
    }
  }
  return {v, i: idx}
}

/** Centred box with a flat colour (outward faces). */
export function boxMesh(w: number, h: number, d: number, c: vec4): MeshData {
  const hx = w / 2, hy = h / 2, hz = d / 2
  const faces: number[][][] = [
    [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]],
    [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]],
    [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]],
    [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]],
    [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]],
    [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]
  ]
  const normals = [[0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0]]
  const v: number[] = []
  const idx: number[] = []
  faces.forEach((f, fi) => {
    const base = v.length / FPV
    const n = normals[fi]
    f.forEach((p, k) => pv(v, p[0], p[1], p[2], n[0], n[1], n[2], k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0, c))
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  })
  return {v, i: idx}
}
