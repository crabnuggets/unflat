import { minus, onWall, plus, toWall, turn, wallAxes } from './geometry.ts'
import { heights, type Items, itemOf, roomAt, roomOf } from './layout.ts'
import type { Comment, Design, Flat, Item, Pinned, Place, Point, Wall } from './schema.ts'

// Everything here takes the flat as `shaped` gives it, because that is what the user sees and clicks.

/** What was clicked, before it is known where on it. */
export type Clicked =
  | { kind: 'spot'; spot: string; part?: string }
  | { kind: 'wall'; wall: string }
  | { kind: 'opening'; opening: string }
  | { kind: 'floor' | 'ceiling' }

const across = ([x, y]: Place): Point => [x, y]
const SIDES = { a: 1, b: -1 } as const

/** The room that looks at one side of a wall. */
const beside = (flat: Flat, wall: Wall, u: number, side: 'a' | 'b') =>
  roomAt(flat, onWall(wall, u, SIDES[side] * (wall.thickness / 2 + 60)))?.id ?? null

/** Ties a clicked point to what is there. Returns null if that has gone since. */
export function pinTo(
  clicked: Clicked,
  at: Place,
  from: Place,
  flat: Flat,
  design: Design,
  items: Items,
): Pick<Comment, 'on' | 'room' | 'point'> | null {
  const point = at.map(Math.round) as Place
  if (clicked.kind === 'spot') {
    const spot = design.spots.find((s) => s.id === clicked.spot)
    const item = spot && itemOf(spot, items)
    if (!spot || !item) return null
    const [x, y] = turn(minus(across(point), spot.position), -spot.rotation).map(Math.round) as Point
    const offset: Place = [x, y, point[2] - Math.round(heights(spot, item, flat, design, items)[0])]
    return { on: { ...clicked, item: item.id, offset }, room: roomOf(flat, spot)?.id ?? null, point }
  }
  if (clicked.kind === 'floor' || clicked.kind === 'ceiling')
    return { on: { kind: clicked.kind }, room: roomAt(flat, across(point))?.id ?? null, point }

  const opening = clicked.kind === 'opening' ? flat.openings.find((o) => o.id === clicked.opening) : undefined
  const wall = flat.walls.find((w) => w.id === (clicked.kind === 'wall' ? clicked.wall : opening?.wall))
  if (!wall) return null
  const [u, v] = toWall(wall, across(point))
  // Glass is in the middle of the wall, so for a window go by where the user is.
  const facing = opening ? toWall(wall, across(from))[1] : v
  const sides = facing >= 0 ? (['a', 'b'] as const) : (['b', 'a'] as const)
  // From above, the outside of the flat is in the way of the inside, which is what a comment is about.
  const side = sides.find((s) => beside(flat, wall, u, s)) ?? sides[0]
  const on: Pinned = opening ? { kind: 'opening', opening: opening.id } : { kind: 'wall', wall: wall.id, side }
  return { on, room: beside(flat, wall, u, side), point }
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** A place on an item, moved in if the item is smaller than the one that was there. */
function within(item: Item, [x, y, z]: Place): Place {
  const [w, d, h] = item.size
  const back = item.mount === 'wall' ? 0 : -d / 2
  return [clamp(x, -w / 2, w / 2), clamp(y, back, back + d), clamp(z, 0, h)]
}

/** Where a comment's pin is now. `gone` means that the piece it was on has been removed. */
export function pinOf(
  { on, room, point }: Pick<Comment, 'on' | 'room' | 'point'>,
  flat: Flat,
  design: Design,
  items: Items,
): { point: Place; room: string | null; gone: boolean } {
  const still = { point, room, gone: false }
  if (on.kind === 'spot') {
    const spot = design.spots.find((s) => s.id === on.spot)
    const item = spot && itemOf(spot, items)
    if (!spot || !item) return { ...still, gone: true }
    const [x, y, z] = within(item, on.offset)
    const [px, py] = plus(spot.position, turn([x, y], spot.rotation))
    return { point: [px, py, heights(spot, item, flat, design, items)[0] + z], room: roomOf(flat, spot)?.id ?? null, gone: false }
  }
  const wall = on.kind === 'wall' && flat.walls.find((w) => w.id === on.wall)
  if (!wall) return still
  const u = clamp(toWall(wall, across(point))[0], 0, wallAxes(wall).length)
  return { ...still, point: [...onWall(wall, u, (SIDES[on.side] * wall.thickness) / 2), point[2]] }
}
