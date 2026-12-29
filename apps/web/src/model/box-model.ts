import { metres } from './geometry.ts'

// oxfmt-ignore
const FACES: { normal: [number, number, number]; corners: [number, number, number][] }[] = [
  { normal: [0, 0, 1], corners: [[-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]] },
  { normal: [0, 0, -1], corners: [[1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]] },
  { normal: [1, 0, 0], corners: [[1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]] },
  { normal: [-1, 0, 0], corners: [[-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]] },
  { normal: [0, 1, 0], corners: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { normal: [0, -1, 0], corners: [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]] },
]

/** A GLB of a plain box standing on the floor, with one paintable part called `body`. */
export function boxModel([width, depth, height]: [number, number, number]): Uint8Array {
  const [w, d, h] = [metres(width), metres(depth), metres(height)]
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  FACES.forEach(({ normal, corners }, face) => {
    for (const [x, y, z] of corners) {
      const point = [(x * w) / 2, y * h, (z * d) / 2] as const
      positions.push(...point)
      normals.push(...normal)
      // One UV unit is one metre, as in the Blender kit.
      if (normal[1] !== 0) uvs.push(point[0], point[2])
      else if (normal[0] !== 0) uvs.push(point[2], point[1])
      else uvs.push(point[0], point[1])
    }
    indices.push(...[0, 1, 2, 0, 2, 3].map((i) => face * 4 + i))
  })

  const buffers = [positions, normals, uvs].map((v) => new Uint8Array(new Float32Array(v).buffer))
  buffers.push(new Uint8Array(new Uint16Array(indices).buffer))
  let offset = 0
  const views = buffers.map((b, i) => {
    const view = { buffer: 0, byteOffset: offset, byteLength: b.length, target: i === 3 ? 34963 : 34962 }
    offset += b.length
    return view
  })
  const accessor = (bufferView: number, type: string, count: number, rest = {}) => ({
    bufferView,
    componentType: bufferView === 3 ? 5123 : 5126,
    count,
    type,
    ...rest,
  })
  const json = {
    asset: { version: '2.0', generator: 'unflat' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'box' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ name: 'slot_body', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: offset }],
    bufferViews: views,
    accessors: [
      accessor(0, 'VEC3', 24, { min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] }),
      accessor(1, 'VEC3', 24),
      accessor(2, 'VEC2', 24),
      accessor(3, 'SCALAR', 36),
    ],
  }

  let text = JSON.stringify(json)
  text += ' '.repeat((4 - (text.length % 4)) % 4)
  const jsonBytes = new TextEncoder().encode(text)
  const total = 12 + 8 + jsonBytes.length + 8 + offset
  const out = new Uint8Array(total)
  const head = new DataView(out.buffer)
  const words = [0x46546c67, 2, total, jsonBytes.length, 0x4e4f534a]
  words.forEach((word, i) => head.setUint32(i * 4, word, true))
  out.set(jsonBytes, 20)
  let at = 20 + jsonBytes.length
  head.setUint32(at, offset, true)
  head.setUint32(at + 4, 0x004e4942, true)
  at += 8
  for (const b of buffers) {
    out.set(b, at)
    at += b.length
  }
  return out
}
