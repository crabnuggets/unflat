import { BATCHED_LAYER, SCENE_LAYER } from '@pascal-app/viewer'
import {
  type BufferAttribute,
  type BufferGeometry,
  type InstancedMesh,
  type InterleavedBufferAttribute,
  type Material,
  type Matrix4,
  Matrix4 as Mat4,
  type Mesh,
  type Object3D,
  type Scene,
  Vector3,
} from 'three'
import type { RawMesh, Shape } from './shape.ts'

/** A mesh that can be seen, where it stands. */
export interface Seen {
  mesh: Mesh
  /** Object to world. */
  matrix: Matrix4
  /** The material of each geometry group. */
  materials: Material[]
}

export interface Placed extends Seen {
  shape: Shape
}

const shapes = [new WeakMap<BufferGeometry, Promise<Shape>>(), new WeakMap<BufferGeometry, Promise<Shape>>()] as const
let worker: Worker | null = null
const waiting = new Map<number, { done: (shape: Shape) => void; failed: (error: Error) => void }>()
let last = 0

function build(mesh: RawMesh) {
  if (!worker) {
    worker = new Worker(new URL('./shape.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ id: number; shape?: Shape; error?: string }>) => {
      const own = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.shape) own?.done(data.shape)
      else own?.failed(new Error(data.error))
    }
    worker.onerror = (event) => {
      for (const { failed } of waiting.values()) failed(new Error(event.message || 'The worker stopped'))
      waiting.clear()
      worker = null
    }
  }
  const id = ++last
  worker.postMessage(
    { id, mesh },
    [mesh.position.buffer, mesh.normal.buffer, mesh.uv?.buffer, mesh.index?.buffer].filter((b) => b !== undefined),
  )
  return new Promise<Shape>((done, failed) => waiting.set(id, { done, failed }))
}

/** A copy of an attribute as plain floats, however the model stored it. */
function floats(from: BufferAttribute | InterleavedBufferAttribute, size: 2 | 3) {
  if (from.array instanceof Float32Array && !('isInterleavedBufferAttribute' in from) && from.itemSize === size)
    return from.array.slice(0, from.count * size)
  const out = new Float32Array(from.count * size)
  for (let i = 0; i < from.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = from.getComponent(i, k)
  return out
}

/** Finds the triangles of every mesh. The first time takes a while, and is done in a worker so that nothing else waits. */
export function shaped(seen: Seen[]): Promise<Placed[]> {
  return Promise.all(
    seen.map(async (one) => {
      const { geometry, material } = one.mesh
      // Groups only count for a mesh with a list of materials. Boxes have groups even when they use one material.
      const grouped = Array.isArray(material)
      const known = shapes[grouped ? 1 : 0]
      let shape = known.get(geometry)
      if (!shape) {
        const { position, normal, uv } = geometry.attributes
        shape = build({
          position: floats(position!, 3),
          normal: floats(normal!, 3),
          uv: uv ? floats(uv, 2) : null,
          index: geometry.index ? Uint32Array.from(geometry.index.array) : null,
          groups: grouped ? geometry.groups : [],
        })
        known.set(geometry, shape)
        shape.catch(() => known.delete(geometry))
      }
      return { ...one, shape: await shape }
    }),
  )
}

const shown = (object: Object3D | null): boolean => !object || (object.visible && shown(object.parent))

/** Every mesh that can be seen, once for each place it stands. */
export function visible(scene: Scene): Seen[] {
  const found: Seen[] = []
  scene.updateMatrixWorld()
  scene.traverse((object) => {
    const mesh = object as Mesh & { isBatchedMesh?: boolean }
    // Pascal draws small meshes in batches and moves the originals to their own layer. The originals are easier to read.
    if (
      !mesh.isMesh ||
      mesh.isBatchedMesh ||
      mesh.userData.backdrop ||
      !(mesh.layers.isEnabled(SCENE_LAYER) || mesh.layers.isEnabled(BATCHED_LAYER))
    )
      return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (!materials.some((m) => m.visible && m.colorWrite) || !shown(mesh)) return
    const { index, attributes } = mesh.geometry
    if (!attributes.position || !attributes.normal || (index ?? attributes.position).count < 3) return
    const instances = mesh as unknown as InstancedMesh
    if (instances.isInstancedMesh) {
      for (let i = 0; i < instances.count; i++) {
        const matrix = new Mat4()
        instances.getMatrixAt(i, matrix)
        found.push({ mesh, matrix: matrix.premultiply(mesh.matrixWorld), materials })
      }
    } else found.push({ mesh, matrix: mesh.matrixWorld.clone(), materials })
  })
  return found
}

interface Box {
  low: Vector3
  high: Vector3
}

/** A tree over whole pieces, with the same node layout as the trees over triangles. Each leaf holds one piece. */
export function treeOver(boxes: Box[]) {
  const order: number[] = []
  const nodes: { low: Vector3; high: Vector3; a: number; b: number }[] = []
  const middle = boxes.map((b) => b.low.clone().add(b.high).multiplyScalar(0.5))
  const build = (list: number[]) => {
    const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)]
    for (const i of list) {
      low.min(boxes[i]!.low)
      high.max(boxes[i]!.high)
    }
    const own = { low, high, a: order.length, b: 0xffff0001 }
    const at = nodes.push(own) - 1
    if (list.length === 1) {
      order.push(list[0]!)
      return
    }
    // Try splits along each axis, and take the one whose halves have the least surface to hit.
    let best = { cost: Infinity, axis: 'x' as 'x' | 'y' | 'z', at: 0, sorted: list }
    for (const axis of ['x', 'y', 'z'] as const) {
      const sorted = [...list].sort((i, j) => middle[i]![axis] - middle[j]![axis])
      const sweep = (items: number[]) => {
        const box = { low: new Vector3(Infinity, Infinity, Infinity), high: new Vector3(-Infinity, -Infinity, -Infinity) }
        return items.map((i) => {
          box.low.min(boxes[i]!.low)
          box.high.max(boxes[i]!.high)
          const { x, y, z } = box.high.clone().sub(box.low)
          return x * y + y * z + z * x
        })
      }
      const [left, right] = [sweep(sorted), sweep([...sorted].reverse()).reverse()]
      for (let cut = 1; cut < sorted.length; cut++) {
        const cost = left[cut - 1]! * cut + right[cut]! * (sorted.length - cut)
        if (cost < best.cost) best = { cost, axis, at: cut, sorted }
      }
    }
    build(best.sorted.slice(0, best.at))
    own.a = nodes.length - at
    own.b = 0
    build(best.sorted.slice(best.at))
  }
  if (boxes.length > 0) build(boxes.map((_, i) => i))
  const bytes = new ArrayBuffer(nodes.length * 32)
  const [f, u] = [new Float32Array(bytes), new Uint32Array(bytes)]
  nodes.forEach((n, i) => {
    f.set([n.low.x, n.low.y, n.low.z, n.high.x, n.high.y, n.high.z], i * 8)
    u.set([n.a, n.b], i * 8 + 6)
  })
  return { nodes: bytes, order }
}

/** The box around a shape once it is placed. */
export function boxOf({ shape, matrix }: Placed): Box {
  const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)]
  const p = new Vector3()
  for (let i = 0; i < 8; i++) {
    p.set((i & 1 ? shape.high : shape.low)[0], (i & 2 ? shape.high : shape.low)[1], (i & 4 ? shape.high : shape.low)[2]).applyMatrix4(
      matrix,
    )
    low.min(p)
    high.max(p)
  }
  return { low, high }
}
