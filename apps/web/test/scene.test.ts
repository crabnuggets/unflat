import {
  AnyNode,
  buildWallFinishLayout,
  getWallCurveFrameAt,
  getWallFaceAtLocalPoint,
  resolveWallFinish,
  type WallNode,
} from '@pascal-app/core'
import { Box3, type Mesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { boxModel } from '../src/model/box-model.ts'
import { onWall, wallAxes } from '../src/model/geometry.ts'
import { shaped } from '../src/model/shaped.ts'
import { buildScene, recoloured, sceneMaterials, spotNodeId } from '../src/scene/build-scene.ts'
import { reveals } from '../src/scene/reveals.ts'
import { trims } from '../src/scene/trim.ts'
import { curveDesign, curveFlat, designOf, items, sampleDesign, sampleFlat, spot } from './fixtures.ts'

describe('buildScene', () => {
  const { nodes } = buildScene(sampleFlat, sampleDesign, items)

  it('makes only nodes that Pascal accepts', () => {
    for (const node of Object.values(nodes)) {
      const result = AnyNode.safeParse(node)
      expect(result.success, `${node.id}: ${result.error?.message}`).toBe(true)
    }
  })

  it('lists every node under its parent', () => {
    for (const node of Object.values(nodes))
      if (node.parentId) expect((nodes[node.parentId as keyof typeof nodes] as { children: string[] }).children).toContain(node.id)
  })

  it('uses only finishes that exist', () => {
    const used = JSON.stringify(nodes).match(/scene:mat_[a-z0-9-]+/g)!
    for (const ref of new Set(used)) expect(sceneMaterials).toHaveProperty([ref.slice('scene:'.length)])
  })

  it('has a material for every finish in a colour of its own', () => {
    const table = {
      ...spot('table', 'dining-oak-rect', [2700, 4100]),
      candidates: ['dining-oak-rect', 'dining-oak-round'],
      finishes: { 'dining-oak-rect': { body: 'oak-light#7a4e33' }, 'dining-oak-round': { top: 'oak-light#111111' } },
    }
    const design = { ...designOf(table), doors: 'lacquer-white#222222' }
    design.rooms = { ...design.rooms, living: { floor: 'floor-oak#333333', walls: 'wall-cream#444444', ceiling: 'wall-white#555555' } }
    const own = new Map(recoloured(design).map((m) => [m.id, m]))
    const used = JSON.stringify(buildScene(sampleFlat, design, items).nodes).match(/scene:mat_[a-z0-9-]+#[0-9a-f]{6}/g)!
    expect(new Set(used).size).toBe(5)
    for (const ref of used) expect([...own.keys()]).toContain(ref.slice('scene:'.length))
    expect([...own.keys()]).toContain('mat_oak-light#111111')
  })

  it('keeps a piece at its locked size, in metres', () => {
    const node = nodes[spotNodeId('sofa')] as any
    expect(node.asset.dimensions).toEqual([2.2, 0.76, 0.92])
    expect(node.scale).toEqual([1, 1, 1])
    expect(node.position).toEqual([0.5, 0, 1.9])
  })

  it('paints a wall on the side that faces the room', () => {
    const finishAt = (wall: string, along: number, side: number) => {
      const node = nodes[`wall_${wall}` as keyof typeof nodes] as WallNode
      const face = getWallFaceAtLocalPoint(node, [along, 1, side * (node.thickness! / 2)])!
      const hit = resolveWallFinish(buildWallFinishLayout(node, []), face, along, 1)
      return hit.source === 'slot' ? node.slots![face] : hit.ref
    }
    // Both walls run along the plan, where Pascal's local z points down the page.
    const [up, down] = [-1, 1]
    expect(finishAt('south', 8, up)).toBe('scene:mat_wall-tile-white')
    expect(finishAt('south', 3, up)).toBe('scene:mat_wall-white')
    expect(finishAt('south', 8, down)).toBe('scene:mat_wall-white')
    expect(finishAt('bath', 1, up)).toBe('scene:mat_wall-limewash')
    expect(finishAt('bath', 1, down)).toBe('scene:mat_wall-tile-white')
  })

  it('stands a lamp on whatever table is chosen', () => {
    const table = spot('table', 'bedside-oak-drawer', [3000, 2000])
    const lamp = spot('lamp', 'lamp-table', [3000, 2000], { on: 'table' })
    const node = buildScene(sampleFlat, designOf(table, lamp), items).nodes[spotNodeId('lamp')] as any
    expect(node.position[1]).toBe(0.48)
  })
})

describe('a flat with curves', () => {
  const nodesOf = (design: typeof curveDesign) => buildScene(shaped(curveFlat, design), design, items).nodes
  const wall = (nodes: ReturnType<typeof nodesOf>, id: string) => nodes[`wall_${id}` as keyof typeof nodes] as WallNode

  it('makes only nodes that Pascal accepts', () => {
    for (const node of Object.values(nodesOf(curveDesign))) expect(AnyNode.safeParse(node).success, node.id).toBe(true)
  })

  it('bends the wall the way the model does', () => {
    const [node, own] = [
      wall(nodesOf(curveDesign), 'kitchen-west'),
      shaped(curveFlat, curveDesign).walls.find((w) => w.id === 'kitchen-west')!,
    ]
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const { point } = getWallCurveFrameAt(node, t)
      const [x, y] = onWall(own, t * wallAxes(own).length, 0)
      expect(point.x * 1000).toBeCloseTo(x, 1)
      expect(point.y * 1000).toBeCloseTo(y, 1)
    }
  })

  it('says that a straight wall is straight, so that undoing a bend shows', () => {
    const nodes = nodesOf({ ...curveDesign, bends: {} })
    expect(wall(nodes, 'kitchen-west')).toMatchObject({ curveOffset: 0 })
    expect(wall(nodes, 'north')).toMatchObject({ curveOffset: 0 })
  })

  it('paints each side of a bent wall for its own room', () => {
    const node = wall(nodesOf(curveDesign), 'kitchen-west')
    const finishAt = (side: number, t: number) => {
      const length = Math.hypot(node.end[0] - node.start[0], node.end[1] - node.start[1])
      const face = side > 0 ? 'a' : 'b'
      const hit = resolveWallFinish(buildWallFinishLayout(node, []), face, t * length, 1)
      return hit.source === 'slot' ? node.slots![face] : hit.ref
    }
    for (const t of [0.01, 0.5, 0.99]) {
      expect(new Set([finishAt(1, t), finishAt(-1, t)])).toEqual(new Set(['scene:mat_wall-white', 'scene:mat_wall-tile-white']))
      expect(finishAt(1, t)).toBe(finishAt(1, 0.5))
    }
  })
})

it('runs the skirting round bends and rounded corners', () => {
  const flat = shaped(curveFlat, curveDesign)
  const { polygon } = flat.rooms.find((r) => r.id === 'living')!
  // The front face of each board, as its ends on the plan in mm.
  const boards = trims(flat, curveDesign)
    .filter(
      (r) => r.finish === 'lacquer-white' && r.normal[1] === 0 && r.corners[0][1] === 0 && r.corners[2][1] > 0.07 && r.corners[2][1] < 0.08,
    )
    .map((r) => [r.corners[0], r.corners[1]].map(([x, , y]) => [x * 1000, y * 1000] as const))
  const reach = (x: number, y: number) => Math.min(...boards.flat().map((p) => Math.hypot(p[0] - x, p[1] - y)))
  const curved = polygon.filter(([x, y]) => y > 2850 && y < 5999 && x > 5000)
  expect(curved.length).toBeGreaterThan(40)
  for (const [x, y] of curved) expect(reach(x, y)).toBeLessThan(20)
})

it('covers every edge of every opening in paint', () => {
  const found = reveals(sampleFlat, sampleDesign)
  const paints = new Set(Object.values(sampleDesign.rooms).map((r) => r.walls))
  expect(found.length).toBeGreaterThanOrEqual(sampleFlat.openings.length * 3)
  for (const { finish } of found) expect([...paints, 'wall-white']).toContain(finish)
})

it('writes a box that loads at its exact size, standing on the floor', async () => {
  const { scene } = await new GLTFLoader().parseAsync(boxModel([600, 350, 1800]).buffer as ArrayBuffer, '')
  const box = new Box3().setFromObject(scene)
  const size = box.getSize(new Vector3())
  expect([size.x, size.y, size.z].map((v) => Math.round(v * 1000))).toEqual([600, 1800, 350])
  expect(box.min.y).toBe(0)
  const mesh = scene.children[0] as Mesh
  expect((mesh.material as { name: string }).name).toBe('slot_body')
})
