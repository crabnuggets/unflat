import type { AnyNode, AnyNodeId, SceneMaterial, SceneMaterialId } from '@pascal-app/core'
import type { Clicked } from '../model/comments.ts'
import { type Finish, FINISHES, finishOf } from '../model/finishes.ts'
import { bounds, contains, metres, onWall, wallAxes } from '../model/geometry.ts'
import { baseHeight, type Items, itemOf } from '../model/layout.ts'
import type { Design, Flat, Item, Opening, Point, Spot, Wall } from '../model/schema.ts'

const SITE = 'site_flat'
const BUILDING = 'building_flat'
const LEVEL = 'level_flat'
export const spotNodeId = (spot: string) => `item_${spot}` as AnyNodeId
export const spotOfNode = (id: string) => (id.startsWith('item_') ? id.slice(5) : null)
export const roomOfNode = (id: string) => id.match(/^(?:slab|ceiling|zone)_(?!doorway-)(.+)$/)?.[1] ?? null

/** What a node is, for pinning a comment to it. */
export function clickedNode(id: string, part?: string): Clicked | null {
  const [, type, rest] = id.match(/^(item|wall|door|window|slab|ceiling)_(.+)$/) ?? []
  if (!type || !rest) return null
  if (type === 'item') return { kind: 'spot', spot: rest, part }
  if (type === 'wall') return { kind: 'wall', wall: rest }
  if (type === 'door' || type === 'window') return { kind: 'opening', opening: rest }
  if (rest.startsWith('doorway-')) return { kind: 'opening', opening: rest.slice('doorway-'.length) }
  return { kind: type === 'slab' ? 'floor' : 'ceiling' }
}

export const materialRef = (finish: string) => `scene:mat_${finish}`
/** The same finish on a part that shines when its lamp is on. Designs only ever store the plain finish. */
export const litRef = (finish: string) => `${materialRef(finish)}-lit`
const shines = (part: string, finish: string) => part === 'bulb' || part === 'diffuser' || finish.split('#')[0] === 'paper'

/** A finish twice: plain, and for a part that shines. Pascal shares one material between equal ones, so they must differ a little. */
export const plainAndLit = (f: Finish) => [material(f), material({ ...f, id: `${f.id}-lit`, roughness: f.roughness - 0.001 })]

export const sceneMaterials = Object.fromEntries(FINISHES.flatMap(plainAndLit).map((m) => [m.id, m])) as Record<
  SceneMaterialId,
  SceneMaterial
>

/** The finishes that a design has in a colour of its own. */
export function recolouredFinishes(design: Design): Finish[] {
  const used = [
    design.doors,
    ...Object.values(design.rooms).flatMap((room) => Object.values(room)),
    ...design.spots.flatMap((spot) => Object.values(spot.finishes).flatMap((parts) => Object.values(parts))),
  ]
  return [...new Set(used)].filter((id) => id.includes('#')).flatMap((id) => finishOf(id) ?? [])
}
export const recoloured = (design: Design) => recolouredFinishes(design).flatMap(plainAndLit)

export function material(finish: Finish): SceneMaterial {
  const folder = `/textures/${finish.texture}`
  const repeat = 1 / (finish.tile ?? 1)
  return {
    id: `mat_${finish.id}` as SceneMaterialId,
    name: finish.name,
    material: {
      preset: 'custom',
      properties: {
        color: finish.color,
        roughness: finish.roughness,
        metalness: finish.metalness ?? 0,
        opacity: finish.opacity ?? 1,
        transparent: (finish.opacity ?? 1) < 1,
        side: 'front',
      },
      texture: finish.texture
        ? {
            url: `${folder}/color.webp`,
            repeat: [repeat, repeat],
            normalMap: finish.relief ? `${folder}/normal.webp` : undefined,
            normalScale: finish.relief,
          }
        : undefined,
    },
  }
}

const node = (type: string, id: string, parentId: string | null, fields: object) =>
  ({ object: 'node', type, id, parentId, visible: true, metadata: {}, ...fields }) as unknown as AnyNode

const toMetres = (p: Point): Point => [metres(p[0]), metres(p[1])]

interface Run {
  room: string
  from: number
  to: number
}
const runCache = new WeakMap<Wall, { a: Run[]; b: Run[] }>()

/**
 * The runs of a wall face that look into each room, as distances along the wall in mm.
 * The faces are Pascal's: its `a` is the side that a flat's openings call `b`.
 */
function faceRuns(flat: Flat, wall: Wall) {
  let runs = runCache.get(wall)
  if (!runs) {
    runs = { a: findRuns(flat, wall, -1), b: findRuns(flat, wall, 1) }
    runCache.set(wall, runs)
  }
  return runs
}

function findRuns(flat: Flat, wall: Wall, side: 1 | -1) {
  const { length } = wallAxes(wall)
  const beside = (u: number) => {
    const point = onWall(wall, u, side * (wall.thickness / 2 + 40))
    return flat.rooms.find((r) => contains(r.polygon, point))
  }
  // A bent wall has one room on each side. Pascal measures its paint along the straight line between its ends, which the outside of a bend passes.
  if (wall.bend) {
    const room = beside(length / 2)
    return room ? [{ room: room.id, from: -wall.thickness, to: length + wall.thickness }] : []
  }
  const step = 20
  const runs: Run[] = []
  for (let u = step / 2; u < length; u += step) {
    const room = beside(u)
    if (!room) continue
    const last = runs.at(-1)
    // A little too long, so the paint always reaches into the corners.
    if (last?.room === room.id && u - last.to <= step) last.to = u + step
    else runs.push({ room: room.id, from: u - step, to: u + step })
  }
  return runs
}

function wallNodes(flat: Flat, design: Design, wall: Wall): AnyNode[] {
  const id = `wall_${wall.id}`
  const height = wall.height ?? flat.ceilingHeight
  const openings = flat.openings.filter((o) => o.wall === wall.id)
  // White wherever no room looks at the wall, which is mostly the outside of the flat.
  const white = materialRef('wall-white')
  const faceRegions = (['a', 'b'] as const).flatMap((face) =>
    faceRuns(flat, wall)[face].flatMap(({ room, from, to }, i) => {
      const finish = materialRef(design.rooms[room]?.walls ?? 'wall-white')
      return finish === white ? [] : [{ id: `${face}${i}`, face, u0: metres(from), u1: metres(to), finish }]
    }),
  )
  return [
    node('wall', id, LEVEL, {
      start: toMetres(wall.start),
      end: toMetres(wall.end),
      thickness: metres(wall.thickness),
      // Always given, as `sync.ts` only writes the fields it is given and has to straighten a wall again.
      curveOffset: metres(wall.bend ?? 0),
      height: metres(height),
      frontSide: 'interior',
      backSide: 'interior',
      slots: { a: white, b: white },
      faceRegions,
      children: openings.map((o) => openingId(o)),
    }),
    ...openings.map((o) => openingNode(design, wall, o)),
  ]
}

const openingId = (o: Opening) => `${o.kind === 'window' ? 'window' : 'door'}_${o.id}`

function openingNode(design: Design, wall: Wall, o: Opening) {
  const shared = {
    wallId: `wall_${wall.id}`,
    position: [metres(o.at), metres(o.sill + o.height / 2), 0],
    rotation: [0, o.swing === 'b' ? Math.PI : 0, 0],
    width: metres(o.width),
    height: metres(o.height),
    frameThickness: 0.04,
  }
  if (o.kind === 'window') {
    const panes = Math.max(1, Math.round(o.width / 700))
    return node('window', openingId(o), `wall_${wall.id}`, {
      ...shared,
      windowType: 'fixed',
      frameDepth: metres(Math.min(wall.thickness / 2, 70)),
      columnRatios: Array.from({ length: panes }, () => 1 / panes),
      columnDividerThickness: 0.04,
      sill: false,
      slots: { frame: materialRef('metal-white') },
    })
  }
  const flush = { heightRatio: 1, columnRatios: [1], dividerThickness: 0.03, panelDepth: 0, panelInset: 0 }
  // Turning a door to face the other side also mirrors which end its hinge is on.
  const hingeAtStart = (o.hinge === 'start') !== (o.swing === 'b')
  return node('door', openingId(o), `wall_${wall.id}`, {
    ...shared,
    frameDepth: metres(Math.min(wall.thickness, 120)),
    doorType: o.kind === 'folding-door' ? 'folding' : 'hinged',
    leafCount: o.kind === 'folding-door' ? 2 : 1,
    openingKind: o.kind === 'gap' ? 'opening' : 'door',
    hingesSide: hingeAtStart ? 'left' : 'right',
    handleSide: hingeAtStart ? 'right' : 'left',
    swingDirection: 'inward',
    threshold: false,
    segments: [{ type: o.glass ? 'glass' : 'panel', ...flush }],
    contentPadding: o.glass ? [0.05, 0.05] : [0, 0],
    slots: {
      panel: materialRef(o.kind === 'shelter-door' ? 'metal-white' : design.doors),
      frame: materialRef(o.glass ? 'metal-white' : design.doors),
      hardware: materialRef('metal-black'),
    },
  })
}

function slab(id: string, polygon: Point[], finish: string, elevation = 0) {
  return node('slab', `slab_${id}`, LEVEL, {
    polygon: polygon.map(toMetres),
    elevation,
    thickness: 0.05,
    slots: { surface: materialRef(finish), side: materialRef(finish) },
  })
}

/** The floor inside a doorway, which lies outside the clear outline of both rooms. */
function doorway(flat: Flat, design: Design, wall: Wall, o: Opening) {
  const corner = (u: number, v: number) => onWall(wall, u, v)
  const [u0, u1, v] = [o.at - o.width / 2, o.at + o.width / 2, wall.thickness / 2]
  const beside = (side: number) => flat.rooms.find((r) => contains(r.polygon, corner(o.at, side * (v + 40))))
  const room = beside(1) ?? beside(-1)
  if (!room) return []
  const finish = design.rooms[room.id]?.floor ?? 'floor-tile-warm'
  return [slab(`doorway-${o.id}`, [corner(u0, -v), corner(u1, -v), corner(u1, v), corner(u0, v)], finish)]
}

/** Warm white, about 2700 K. */
const LAMP = '#ffd2a1'

function lamp(item: Item) {
  if (!item.light) return undefined
  const [x, y, z] = item.light
  const ceiling = item.mount === 'ceiling'
  return {
    controls: [{ kind: 'toggle', label: item.name }],
    effects: [
      {
        kind: 'light',
        color: LAMP,
        intensityRange: [0, ceiling ? 2.6 : 1.1],
        distance: ceiling ? 9 : 5,
        // The models have their front towards -y and height along z, as Blender does.
        offset: [metres(x), metres(z), metres(-y)],
      },
    ],
  }
}

function itemNode(flat: Flat, design: Design, spot: Spot, item: Item, items: Items): AnyNode {
  const [w, d, h] = item.size
  const finishes = { ...item.slots, ...spot.finishes[item.id] }
  // Wall items are placed by their back edge, but a Pascal item turns about its model's origin,
  // which for these models is also the back edge. So every mount uses the same position.
  const y = item.mount === 'ceiling' ? flat.ceilingHeight : baseHeight(spot, design, items)
  return node('item', spotNodeId(spot.id), LEVEL, {
    name: spot.name,
    visible: !spot.hidden,
    position: [metres(spot.position[0]), metres(y), metres(spot.position[1])],
    rotation: [0, (-spot.rotation * Math.PI) / 180, 0],
    scale: [1, 1, 1],
    children: [],
    slots: Object.fromEntries(
      Object.entries(finishes).map(([part, id]) => [part, item.light && shines(part, id) ? litRef(id) : materialRef(id)]),
    ),
    asset: {
      id: item.id,
      category: item.category,
      name: item.name,
      thumbnail: '',
      src: `/models/${item.id}.glb`,
      dimensions: [metres(w), metres(h), metres(d)],
      offset: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      interactive: lamp(item),
    },
  })
}

/** Soft, even light for the view from above, so pale finishes read as pale. */
const STUDIO = {
  edges: 'off',
  exposure: 1,
  lighting: {
    // Pascal only smooths edges when there is a sky, so this is a sky of one colour.
    background: '#e6e9e8',
    backgroundSky: '#e6e9e8',
    ambient: { color: '#ffffff', intensity: 0 },
    hemi: { sky: '#ffffff', ground: '#e6dccb', intensity: 0.85 },
    lights: [
      { position: [9, 16, 10], color: '#fff6ea', intensity: 2.2, castShadow: true, shadow: { radius: 4 } },
      { position: [-10, 12, -8], color: '#ffffff', intensity: 0.4 },
    ],
    environment: { source: 'room', intensity: 0.25 },
  },
}

export function buildScene(flat: Flat, design: Design, items: Items) {
  const { left, right, top, bottom } = bounds(flat.walls.flatMap((w) => [w.start, w.end]))
  const pad = 6000
  const nodes: AnyNode[] = []
  for (const wall of flat.walls) nodes.push(...wallNodes(flat, design, wall))
  for (const room of flat.rooms) {
    const finish = design.rooms[room.id]
    nodes.push(slab(room.id, room.polygon, finish?.floor ?? 'floor-tile-warm'))
    if (room.kind === 'ledge') continue
    nodes.push(
      node('ceiling', `ceiling_${room.id}`, LEVEL, {
        polygon: room.polygon.map(toMetres),
        height: metres(flat.ceilingHeight),
        slots: { surface: materialRef(finish?.ceiling ?? 'wall-white') },
      }),
      node('zone', `zone_${room.id}`, LEVEL, {
        name: room.name,
        polygon: room.polygon.map(toMetres),
        spaceRole: 'room',
        enclosureStatus: 'enclosed',
        ceilingHeight: metres(flat.ceilingHeight),
      }),
    )
  }
  for (const wall of flat.walls)
    for (const o of flat.openings) if (o.wall === wall.id && o.sill === 0) nodes.push(...doorway(flat, design, wall, o))
  for (const spot of design.spots) {
    const item = itemOf(spot, items)
    if (item) nodes.push(itemNode(flat, design, spot, item, items))
  }

  const children = nodes.filter((n) => n.parentId === LEVEL).map((n) => n.id)
  const outline: Point[] = [
    [left - pad, top - pad],
    [right + pad, top - pad],
    [right + pad, bottom + pad],
    [left - pad, bottom + pad],
  ]
  nodes.push(
    node('site', SITE, null, {
      polygon: { type: 'polygon', points: outline.map(toMetres) },
      children: [BUILDING],
      northRotation: (-flat.site.planUpBearing * Math.PI) / 180,
      parcel: { originLngLat: [flat.site.longitude, flat.site.latitude] },
      showGround: false,
      presentation: STUDIO,
      // Hides the boundary line. A site's flag does not reach the building on it.
      visible: false,
    }),
    node('building', BUILDING, SITE, { children: [LEVEL], position: [0, 0, 0], rotation: [0, 0, 0] }),
    node('level', LEVEL, BUILDING, { children, level: 0, baseElevation: 0, height: metres(flat.ceilingHeight) }),
  )
  return {
    nodes: Object.fromEntries(nodes.map((n) => [n.id, n])) as Record<AnyNodeId, AnyNode>,
    rootNodeIds: [SITE as AnyNodeId],
  }
}
