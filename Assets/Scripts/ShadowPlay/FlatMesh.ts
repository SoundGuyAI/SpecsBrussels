/**
 * FlatMesh: tiny helpers for building flat (z = const) meshes in board-local cm
 * with MeshBuilder.
 *
 * Vertex layout: position(3), normal(3), texture0(2), color(4).
 * Per-frame rebuild pattern (erase + append + updateMesh) follows
 * jam-kit/context/specs-samples/Industrial Sketch/Assets/Scripts/Render/MeshFactory.ts (DynamicMesh).
 */
export const FLOATS_PER_VERTEX = 12

export function createFlatBuilder(): MeshBuilder {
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

/** Appends one vertex (facing +Z) into a flat float array. */
export function pushVertex(
  out: number[],
  x: number,
  y: number,
  z: number,
  u: number,
  v: number,
  r: number,
  g: number,
  b: number,
  a: number
): void {
  out.push(x, y, z, 0, 0, 1, u, v, r, g, b, a)
}

/** Replaces the builder contents with the given vertices and indices and refreshes the mesh. */
export function replaceMesh(builder: MeshBuilder, vertices: number[], indices: number[]): void {
  const vc = builder.getVerticesCount()
  if (vc > 0) builder.eraseVertices(0, vc)
  const ic = builder.getIndicesCount()
  if (ic > 0) builder.eraseIndices(0, ic)
  builder.appendVerticesInterleaved(vertices)
  builder.appendIndices(indices)
  if (builder.isValid()) builder.updateMesh()
}

/**
 * Builds a rounded rectangle (centre 0,0) as a triangle fan, CCW seen from +Z.
 * Colour is constant; uv spans 0..1 over the bounds.
 */
export function roundedRect(
  w: number,
  h: number,
  radius: number,
  z: number,
  color: vec4,
  segmentsPerCorner = 6
): {vertices: number[]; indices: number[]} {
  const vertices: number[] = []
  const indices: number[] = []
  const r = Math.min(radius, w / 2, h / 2)
  const hw = w / 2 - r
  const hh = h / 2 - r
  const corners = [
    [hw, hh, 0],
    [-hw, hh, Math.PI / 2],
    [-hw, -hh, Math.PI],
    [hw, -hh, (3 * Math.PI) / 2]
  ]
  pushVertex(vertices, 0, 0, z, 0.5, 0.5, color.r, color.g, color.b, color.a)
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= segmentsPerCorner; i++) {
      const a = start + (i / segmentsPerCorner) * (Math.PI / 2)
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      pushVertex(vertices, x, y, z, x / w + 0.5, y / h + 0.5, color.r, color.g, color.b, color.a)
    }
  }
  const ring = (vertices.length / FLOATS_PER_VERTEX) - 1
  for (let i = 0; i < ring; i++) {
    indices.push(0, 1 + i, 1 + ((i + 1) % ring))
  }
  return {vertices, indices}
}
