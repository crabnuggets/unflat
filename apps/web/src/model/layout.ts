import { coveReach } from './cove.ts'
import { circleOf, contains, dot, minus, onWall, overlap, plus, reach, strips, toWall, turn, wallAxes } from './geometry.ts'
import type { Design, Flat, Item, Opening, Point, Spot, Wall } from './schema.ts'

export type Items = Map<string, Item>

/** Things thinner than this, such as rugs, can lie under other furniture. */
const FLAT_ON_FLOOR = 40
/** Touching is fine, and so is a skirting's worth of overlap in a plan read from a drawing. */
export const TOLERANCE = 5

const TUCKS_IN = new Set(['dining-chair', 'dining-bench', 'office-chair'])
const HAS_KNEE_ROOM = new Set(['dining-table', 'desk', 'kitchen-island'])

export const itemOf = (spot: Spot, items: Items) => items.get(spot.selected)

/** Corners in order: back left, back right, front right, front left. */
export function footprint(spot: Spot, item: Item): Point[] {
  const [w, d] = item.size
  const back = item.mount === 'wall' ? 0 : -d / 2
  const corners: Point[] = [
    [-w / 2, back],
    [w / 2, back],
    [w / 2, back + d],
    [-w / 2, back + d],
  ]
  return corners.map((c) => plus(spot.position, turn(c, spot.rotation)))
}

/** Bottom and top of an item above the floor. */
export function heights(spot: Spot, item: Item, flat: Flat, design: Design, items: Items): [number, number] {
  if (item.mount === 'ceiling') return [flat.ceilingHeight - item.size[2], flat.ceilingHeight]
  const base = baseHeight(spot, design, items)
  return [base, base + item.size[2]]
}

export function baseHeight(spot: Spot, design: Design, items: Items): number {
  const under = spot.on && design.spots.find((s) => s.id === spot.on)
  const item = under && itemOf(under, items)
  return item ? baseHeight(under, design, items) + (item.surface ?? item.size[2]) : spot.elevation
}

/** Everything standing on a spot, directly or not. */
export function standingOn(design: Design, id: string): Spot[] {
  const direct = design.spots.filter((s) => s.on === id)
  return direct.flatMap((s) => [s, ...standingOn(design, s.id)])
}

/** Whether you can walk through it. A window can reach the floor too. */
const isDoorway = (o: Opening) => o.kind !== 'window' && o.sill === 0

/** How many straight parts follow a bent wall to within 2 mm. More would make each too short to measure an overlap in. */
function bendParts(wall: Wall) {
  const { radius, sweep } = circleOf(wall)
  return Math.ceil(sweep / (2 * Math.acos(1 - 2 / radius)))
}

/** The solid parts of a wall at floor level, leaving out doorways. */
export function solidParts(flat: Flat, wall: Wall): Point[][] {
  const count = wall.bend ? bendParts(wall) : 1
  const doors = flat.openings.filter((o) => o.wall === wall.id && isDoorway(o)).sort((a, b) => a.at - b.at)
  const parts: Point[][] = []
  let from = 0
  const add = (to: number) => {
    if (to - from > 1) parts.push(...strips(wall, from, to, undefined, count))
  }
  for (const door of doors) {
    add(door.at - door.width / 2)
    from = door.at + door.width / 2
  }
  add(wallAxes(wall).length)
  return parts
}

const wallCache = new WeakMap<Flat, { wall: Wall; shape: Point[]; height: number }[]>()
export function wallShapes(flat: Flat) {
  let shapes = wallCache.get(flat)
  if (!shapes) {
    shapes = flat.walls.flatMap((wall) =>
      solidParts(flat, wall).map((shape) => ({ wall, shape, height: wall.height ?? flat.ceilingHeight })),
    )
    wallCache.set(flat, shapes)
  }
  return shapes
}

/** The floor a hinged door needs clear to open to 90 degrees. */
export function doorSweep(flat: Flat, o: Opening): Point[] | null {
  if (!o.swing || !o.hinge || o.kind === 'folding-door') return null
  const wall = flat.walls.find((w) => w.id === o.wall)
  if (!wall) return null
  const side = o.swing === 'a' ? 1 : -1
  const way = o.hinge === 'start' ? 1 : -1
  const hinge = o.at - (way * o.width) / 2
  const face = (side * wall.thickness) / 2
  const arc = Array.from({ length: 7 }, (_, i) => {
    const a = (i * Math.PI) / 12
    return onWall(wall, hinge + way * o.width * Math.cos(a), face + side * o.width * Math.sin(a))
  })
  return [onWall(wall, hinge, face), ...arc]
}

/** The floor just inside and outside a doorway, which has to stay clear to walk through. */
export function threshold(flat: Flat, o: Opening): Point[] | null {
  const wall = flat.walls.find((w) => w.id === o.wall)
  if (!wall || !isDoorway(o)) return null
  const [half, deep] = [o.width / 2 - 60, wall.thickness / 2 + 450]
  return [
    onWall(wall, o.at - half, -deep),
    onWall(wall, o.at + half, -deep),
    onWall(wall, o.at + half, deep),
    onWall(wall, o.at - half, deep),
  ]
}

export function roomAt(flat: Flat, point: Point) {
  return flat.rooms.find((r) => contains(r.polygon, point))
}

/** The room a spot is in. Wall-mounted spots sit on the edge of the room, so look in front of them. */
export function roomOf(flat: Flat, spot: Spot) {
  const front = plus(spot.position, turn([0, 60], spot.rotation))
  return roomAt(flat, spot.position) ?? roomAt(flat, front)
}

function share(spot: Spot, other: Spot) {
  if (spot.on === other.id || other.on === spot.id) return true
  return (TUCKS_IN.has(spot.kind) && HAS_KNEE_ROOM.has(other.kind)) || (TUCKS_IN.has(other.kind) && HAS_KNEE_ROOM.has(spot.kind))
}

export interface Problem {
  text: string
  /** How far it goes in, in mm. */
  by: number
}

/** What a spot's item runs into where it stands, worst first. */
export function problems(spot: Spot, flat: Flat, design: Design, items: Items): Problem[] {
  const item = itemOf(spot, items)
  if (!item || spot.hidden) return []
  const shape = footprint(spot, item)
  const [low, high] = heights(spot, item, flat, design, items)
  const found: Problem[] = []

  const intoWall = Math.max(
    0,
    ...wallShapes(flat)
      .filter((w) => w.height > low + 1)
      .map((w) => overlap(shape, w.shape)),
  )
  if (intoWall > TOLERANCE) found.push({ text: `${Math.round(intoWall)} mm into the wall`, by: intoWall })
  if (high > flat.ceilingHeight + TOLERANCE)
    found.push({ text: `${Math.round(high - flat.ceilingHeight)} mm too tall`, by: high - flat.ceilingHeight })
  const intoCove = Math.max(0, ...coveReach(flat, design, high).map((cove) => overlap(shape, cove)))
  if (intoCove > TOLERANCE) found.push({ text: `${Math.round(intoCove)} mm into the cove`, by: intoCove })
  if (high - low <= FLAT_ON_FLOOR) return found

  for (const other of design.spots) {
    if (other.id === spot.id || other.hidden || share(spot, other)) continue
    const its = itemOf(other, items)
    if (!its) continue
    const [bottom, top] = heights(other, its, flat, design, items)
    if (top - bottom <= FLAT_ON_FLOOR || bottom >= high - 1 || top <= low + 1) continue
    const by = overlap(shape, footprint(other, its))
    if (by > TOLERANCE) found.push({ text: `${Math.round(by)} mm into ${other.name}`, by })
  }
  if (low < 2000)
    for (const o of flat.openings) {
      const sweep = doorSweep(flat, o)
      const swing = sweep ? overlap(shape, sweep) : 0
      const clear = threshold(flat, o)
      const by = clear ? overlap(shape, clear) : 0
      if (swing > TOLERANCE) found.push({ text: `Stops the ${doorName(flat, o)} opening fully`, by: swing })
      else if (by > TOLERANCE) found.push({ text: `Blocks the ${doorName(flat, o)}`, by })
    }
  return found.sort((a, b) => b.by - a.by)
}

export function doorName(flat: Flat, o: Opening) {
  if (o.kind === 'entrance-door') return 'front door'
  const wall = flat.walls.find((w) => w.id === o.wall)!
  const side = wall.thickness / 2 + 60
  const rooms = [side, -side].map((v) => roomAt(flat, onWall(wall, o.at, v)))
  const room = rooms.find((r) => r && r.kind !== 'living') ?? rooms.find(Boolean)
  return room ? `${room.name.toLowerCase()} door` : 'door'
}

/** As seen when facing the piece, in the order of the sides of its footprint. */
const SIDES = ['back', 'right', 'front', 'left'] as const

export interface Clearance {
  side: (typeof SIDES)[number]
  from: Point
  to: Point
  distance: number
}

const SAMPLES = [0.04, 0.27, 0.5, 0.73, 0.96]

/** The free distance from each side of an item to the nearest wall or furniture. */
export function clearances(spot: Spot, flat: Flat, design: Design, items: Items): Clearance[] {
  const item = itemOf(spot, items)
  if (!item) return []
  const shape = footprint(spot, item)
  const [low, high] = heights(spot, item, flat, design, items)
  const around = wallShapes(flat)
    .filter((w) => w.height > low)
    .map((w) => w.shape)
  for (const other of design.spots) {
    const its = itemOf(other, items)
    if (other.id === spot.id || other.hidden || !its || other.on === spot.id || spot.on === other.id) continue
    const [bottom, top] = heights(other, its, flat, design, items)
    if (top - bottom > FLAT_ON_FLOOR && bottom < high && top > low) around.push(footprint(other, its))
  }
  return shape.flatMap((a, i) => {
    const b = shape[(i + 1) % 4]!
    const edge = minus(b, a)
    const length = Math.hypot(...edge)
    const out: Point = [edge[1] / length, -edge[0] / length]
    let best: Clearance | null = null
    // The middle of the side wins a tie, so the line does not jump to a corner.
    for (const t of [...SAMPLES].sort((p, q) => Math.abs(p - 0.5) - Math.abs(q - 0.5))) {
      const from = plus(a, [edge[0] * t, edge[1] * t])
      for (const other of around) {
        const distance = reach(from, out, other)
        if (distance === null || (best && distance > best.distance - 1)) continue
        best = { side: SIDES[i]!, from, to: plus(from, [out[0] * distance, out[1] * distance]), distance }
      }
    }
    return best ? [best] : []
  })
}

const SNAP = 80
const isSquare = (degrees: number) => Math.abs(degrees / 90 - Math.round(degrees / 90)) < 1e-6

/** Where an item lands when dropped near `wanted`: flush with a close wall or piece, or on a 10 mm grid. */
export function settle(spot: Spot, wanted: Point, flat: Flat, design: Design, items: Items): Pick<Spot, 'position' | 'rotation'> {
  const item = itemOf(spot, items)
  const grid: Point = [Math.round(wanted[0] / 10) * 10, Math.round(wanted[1] / 10) * 10]
  if (!item) return { position: grid, rotation: spot.rotation }
  if (item.mount === 'wall') return againstWall(item, wanted, flat) ?? { position: grid, rotation: spot.rotation }
  if (!isSquare(spot.rotation) || item.mount === 'ceiling') return { position: grid, rotation: spot.rotation }

  const shape = footprint({ ...spot, position: wanted }, item)
  const others = wallShapes(flat)
    .filter((w) => !w.wall.bend)
    .map((w) => w.shape)
  const moving = new Set([spot.id, ...standingOn(design, spot.id).map((s) => s.id)])
  for (const other of design.spots) {
    const its = itemOf(other, items)
    if (moving.has(other.id) || other.hidden || !its || its.mount !== 'floor' || !isSquare(other.rotation)) continue
    if (its.size[2] > FLAT_ON_FLOOR && other.id !== spot.on) others.push(footprint(other, its))
  }
  const position = [...wanted] as Point
  for (const axis of [0, 1] as const) {
    const [low, high] = span(shape, axis)
    const [crossLow, crossHigh] = span(shape, (1 - axis) as 0 | 1)
    let move = SNAP + 1
    for (const other of others) {
      const [otherLow, otherHigh] = span(other, axis)
      const [cl, ch] = span(other, (1 - axis) as 0 | 1)
      if (cl > crossHigh + SNAP || ch < crossLow - SNAP) continue
      for (const delta of [otherHigh - low, otherLow - high, otherLow - low, otherHigh - high])
        if (Math.abs(delta) < Math.abs(move)) move = delta
    }
    position[axis] = Math.abs(move) <= SNAP ? wanted[axis] + move : grid[axis]
  }
  return { position: [Math.round(position[0]), Math.round(position[1])], rotation: spot.rotation }
}

function span(shape: Point[], axis: 0 | 1): [number, number] {
  const values = shape.map((p) => p[axis])
  return [Math.min(...values), Math.max(...values)]
}

/** How far the flat back of a piece stays off the hollow side of a bent wall, where its ends touch first. */
export function hollow(wall: Wall, side: number, width: number) {
  if (!wall.bend || Math.sign(wall.bend) === side) return 0
  const face = circleOf(wall).radius - wall.thickness / 2
  return width < 2 * face ? face - Math.sqrt(face ** 2 - width ** 2 / 4) : face
}

/** The nearest stretch of wall facing into a room, for something that hangs on it. Give `only` to stay on one side of one wall. */
export function againstWall(item: Item, wanted: Point, flat: Flat, only?: Hung) {
  const width = item.size[0]
  let best: { position: Point; rotation: number; away: number } | null = null
  for (const wall of only ? [only.wall] : flat.walls) {
    const { length } = wallAxes(wall)
    // A rounded corner is too short to hang a wide piece on.
    if (wall.bend && length < width) continue
    const from = toWall(wall, wanted)
    const [u, v] = [Math.round(from[0]), from[1]]
    const side = only?.side ?? (v >= 0 ? 1 : -1)
    const at = length > width ? Math.min(Math.max(u, width / 2), length - width / 2) : length / 2
    const face = side * (wall.thickness / 2 + hollow(wall, side, width))
    const away = Math.hypot(u - at, v - face)
    if (best && away >= best.away) continue
    if (!roomAt(flat, onWall(wall, at, face + side * 60))) continue
    const { toA } = wallAxes(wall, at)
    const degrees = (Math.atan2(-toA[0] * side, toA[1] * side) * 180) / Math.PI
    // Half a degree matters over the width of a shelf, and a bent wall faces every way.
    best = { position: onWall(wall, at, face), rotation: wall.bend ? (Math.round(degrees * 10) / 10 + 360) % 360 : normal(degrees), away }
  }
  return best && { position: best.position.map(Math.round) as Point, rotation: best.rotation }
}

/** One side of a wall. */
interface Hung {
  wall: Wall
  side: number
}

/** The wall a piece hangs on, if its back is against one. */
export function hungOn(spot: Spot, item: Item, flat: Flat): Hung | undefined {
  const facing = turn([0, 1], spot.rotation)
  return flat.walls
    .map((wall) => {
      const [u, v] = toWall(wall, spot.position)
      const [side, { length, toA }] = [Math.sign(v), wallAxes(wall, u)]
      const off = Math.abs(v) - wall.thickness / 2 - hollow(wall, side, item.size[0])
      return { wall, side, fits: Math.abs(off) < 10 && u > -10 && u < length + 10 && dot(facing, toA) * side > 0.99 }
    })
    .find((hung) => hung.fits)
}

export const normal = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360

/** Moves a spot, and everything standing on it. */
export function place(design: Design, id: string, to: Pick<Spot, 'position' | 'rotation'>): Design {
  const spot = design.spots.find((s) => s.id === id)
  if (!spot) return design
  const riders = new Set(standingOn(design, id).map((s) => s.id))
  const by = to.rotation - spot.rotation
  return {
    ...design,
    spots: design.spots.map((s) => {
      if (s.id === id) return { ...s, ...to }
      if (!riders.has(s.id)) return s
      const offset = turn(minus(s.position, spot.position), by)
      const [x, y] = plus(to.position, offset)
      return { ...s, position: [Math.round(x), Math.round(y)], rotation: normal(s.rotation + by) }
    }),
  }
}
