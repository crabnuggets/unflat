import { sceneRegistry, useInteractive } from '@pascal-app/core'
import { type Material, type MeshStandardMaterial, type Object3D, Vector3 } from 'three'
import { finishOf } from '../../model/finishes.ts'
import { metres, onWall, wallAxes } from '../../model/geometry.ts'
import { itemOf, roomAt } from '../../model/layout.ts'
import type { Design, Flat } from '../../model/schema.ts'
import { useStore } from '../../state/store.ts'
import { spotNodeId } from '../build-scene.ts'
import type { Placed } from './geometry.ts'
import type { Look, Model, Pane } from './tracer.ts'

/** Warm white, about 2700 K, with a brightness of 1. */
const LAMP: [number, number, number] = [1.42, 0.92, 0.5]

function windowsOf(flat: Flat): Pane[] {
  return flat.openings.flatMap((o) => {
    const wall = flat.walls.find((w) => w.id === o.wall)
    if (o.kind !== 'window' || !wall) return []
    const { along, toA } = wallAxes(wall)
    const side = roomAt(flat, onWall(wall, o.at, wall.thickness / 2 + 60)) ? 1 : -1
    const [x, z] = onWall(wall, o.at, 0)
    return [
      {
        middle: new Vector3(metres(x), metres(o.sill + o.height / 2), metres(z)),
        across: new Vector3(along[0], 0, along[1]).multiplyScalar(metres(o.width) / 2),
        up: new Vector3(0, metres(o.height) / 2, 0),
        inward: new Vector3(toA[0], 0, toA[1]).multiplyScalar(side),
      },
    ]
  })
}

function lookOf(material: Material, piece: Placed): Look {
  const finish = finishOf(material.userData.finish ?? '')
  const m = material as MeshStandardMaterial
  const { r, g, b } = m.color
  const slot = piece.mesh.userData.slotId
  return {
    color: [r, g, b],
    rough: finish?.roughness ?? m.roughness ?? 0.9,
    metal: m.metalness ?? 0,
    relief: finish?.relief ?? 0,
    texture: finish?.texture,
    repeat: 1 / (finish?.tile ?? 1),
    fuzz: finish?.group === 'Fabric' ? 0.5 : 0,
    // Paper glued over a hoop lets less through.
    through: finish?.texture !== 'paper' || slot === 'bulb' ? 0 : slot === 'ribs' ? 0.13 : 0.32,
    // The yarn wound over a rug's edge is modelled as it is.
    deep: slot === 'border' ? 0 : (finish?.deep ?? 0),
    kind:
      m.transparent && m.opacity < 0.6
        ? 'glass'
        : slot === 'bulb'
          ? 'bulb'
          : finish?.texture === 'oak' || finish?.texture === 'planks'
            ? 'wood'
            : 'plain',
  }
}

/** What the tracer needs to know about the flat, read from Pascal's scene and the design. */
export function modelOf(pieces: Placed[], flat: Flat, design: Design): Model {
  const items = useStore.getState().items
  const lit = useInteractive.getState().items
  const lamps = new Map<Object3D, number>()
  const bulbs: Model['bulbs'] = []
  for (const spot of design.spots) {
    const item = itemOf(spot, items)
    const object = sceneRegistry.nodes.get(spotNodeId(spot.id))
    if (!item?.light || spot.hidden || !object || !lit[spotNodeId(spot.id)]?.controlValues[0]) continue
    const [x, y, z] = item.light
    const lumens = spot.kind === 'pendant' ? 900 : item.mount === 'ceiling' ? 1500 : 550
    lamps.set(object, bulbs.length)
    bulbs.push({
      at: new Vector3(metres(x), metres(z), metres(-y)).applyMatrix4(object.matrixWorld),
      radius: 0.09,
      // One unit of light is about 3000 lux.
      power: LAMP.map((c) => (c * lumens) / 4 / Math.PI / 3000) as [number, number, number],
    })
  }
  const lampOf = (object: Object3D | null): number => (object ? (lamps.get(object) ?? lampOf(object.parent)) : -1)
  return {
    pieces: pieces.map((p) => ({ placed: p, looks: p.materials.map((m) => lookOf(m, p)), lamp: lampOf(p.mesh) })),
    windows: windowsOf(flat),
    bulbs,
  }
}
