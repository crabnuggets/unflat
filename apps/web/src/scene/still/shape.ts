import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MeshBVH, SAH } from 'three-mesh-bvh'

/** One mesh as plain arrays, which can be sent to a worker. */
export interface RawMesh {
  position: Float32Array
  normal: Float32Array
  uv: Float32Array | null
  index: Uint32Array | null
  /** Start, count and material of each group. Empty if the mesh has one material. */
  groups: { start: number; count: number; materialIndex?: number }[]
}

/** One mesh ready for the GPU. Triangles are in the order the tree wants them. */
export interface Shape {
  /** 32 bytes a node: box min, box max, then the right child or first triangle, then the count of a leaf. */
  nodes: ArrayBuffer
  /** 12 floats a triangle: corner and material group, then two edges. */
  corners: Float32Array
  /** 9 words a triangle: three packed normals, then three UVs. */
  surface: Uint32Array
  low: [number, number, number]
  high: [number, number, number]
}

function pack(x: number, y: number, z: number) {
  // Octahedral: a unit vector in 32 bits.
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
  let [u, v] = [x / sum, y / sum]
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)]
  const word = (n: number) => Math.round(Math.max(-1, Math.min(1, n)) * 32767) & 0xffff
  return (word(u) | (word(v) << 16)) >>> 0
}

/** Builds the tree over a mesh's triangles. Takes seconds for a detailed piece, so it runs in a worker. */
export function shapeOf({ position, normal, uv, index, groups }: RawMesh): Shape {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  if (index) geometry.setIndex(new BufferAttribute(index, 1))
  const total = Math.floor((index?.length ?? position.length / 3) / 3)
  // The shader remembers 28 turnings on its way down.
  const bvh = new MeshBVH(geometry, { strategy: SAH, maxDepth: 28, targetLeafSize: 4, indirect: true, setBoundingBox: false })
  const tree = bvh as unknown as { _roots: ArrayBuffer[]; _indirectBuffer: Uint32Array | Uint16Array }
  const order = tree._indirectBuffer
  const groupOf = new Uint32Array(total)
  for (const g of groups) groupOf.fill(g.materialIndex ?? 0, Math.floor(g.start / 3), Math.min(total, Math.ceil((g.start + g.count) / 3)))

  const corners = new Float32Array(order.length * 12)
  const words = new Uint32Array(corners.buffer)
  const surface = new Uint32Array(order.length * 9)
  const floats = new Float32Array(surface.buffer)
  const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)]
  const p = [new Vector3(), new Vector3(), new Vector3()] as const
  for (let i = 0; i < order.length; i++) {
    const from = order[i]! * 3
    for (let k = 0; k < 3; k++) {
      const at = index ? index[from + k]! : from + k
      p[k as 0].fromArray(position, at * 3)
      low.min(p[k as 0])
      high.max(p[k as 0])
      surface[i * 9 + k] = pack(normal[at * 3]!, normal[at * 3 + 1]!, normal[at * 3 + 2]!)
      floats[i * 9 + 3 + k * 2] = uv ? uv[at * 2]! : 0
      floats[i * 9 + 4 + k * 2] = uv ? uv[at * 2 + 1]! : 0
    }
    p[1].sub(p[0])
    p[2].sub(p[0])
    corners.set([p[0].x, p[0].y, p[0].z, 0, p[1].x, p[1].y, p[1].z, 0, p[2].x, p[2].y, p[2].z, 0], i * 12)
    words[i * 12 + 3] = groupOf[order[i]!]!
  }
  return { nodes: tree._roots[0]!, corners, surface, low: low.toArray(), high: high.toArray() }
}
