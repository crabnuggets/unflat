import { type AnyNode, type AnyNodeId, type SceneMaterialId, useScene } from '@pascal-app/core'
import { finishOf } from '../model/finishes.ts'
import type { Items } from '../model/layout.ts'
import type { Design, Flat } from '../model/schema.ts'
import { buildScene, recoloured, sceneMaterials } from './build-scene.ts'
import { addSurfaceMaps } from './surface-maps.ts'

let applied: { flat: string; nodes: Record<string, AnyNode> } | null = null

function changed(before: AnyNode, after: AnyNode) {
  const fields = Object.entries(after).filter(
    ([key, value]) => key !== 'children' && JSON.stringify(value) !== JSON.stringify((before as Record<string, unknown>)[key]),
  )
  return fields.length > 0 ? (Object.fromEntries(fields) as Partial<AnyNode>) : null
}

/**
 * Makes Pascal's scene match a design. Our design is the only source of truth: the scene is never
 * read back, and only what changed since the last call is written, so a swap stays quick.
 */
export function syncScene(flat: Flat, design: Design, items: Items) {
  const { nodes, rootNodeIds } = buildScene(flat, design, items)
  const scene = useScene.getState()
  const own = recoloured(design)
  if (applied?.flat !== flat.id) {
    scene.setScene(nodes, rootNodeIds, { materials: { ...sceneMaterials, ...Object.fromEntries(own.map((m) => [m.id, m])) } })
  } else {
    for (const m of own) if (!scene.materials[m.id as SceneMaterialId]) scene.addSceneMaterial(m)
    const before = applied.nodes
    const create = Object.values(nodes)
      .filter((n) => !before[n.id])
      .map((n) => ({ node: n, parentId: n.parentId as AnyNodeId }))
    const update = Object.values(nodes).flatMap((n) => {
      const data = before[n.id] && changed(before[n.id]!, n)
      return data ? [{ id: n.id, data }] : []
    })
    const gone = Object.keys(before).filter((id) => !(id in nodes)) as AnyNodeId[]
    if (create.length + update.length + gone.length > 0) scene.applyNodeChanges({ create, update, delete: gone })
  }
  const used = new Set([...JSON.stringify(nodes).matchAll(/"scene:mat_(.+?)(?:-lit)?"/g)].map(([, finish]) => finish!))
  addSurfaceMaps([...used].flatMap((finish) => finishOf(finish) ?? []))
  applied = { flat: flat.id, nodes }
}
