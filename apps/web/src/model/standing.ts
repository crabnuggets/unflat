import { bounds, contains, onWall, overlap, wallAxes } from './geometry.ts'
import { footprint, heights, type Items, itemOf, roomAt, wallShapes } from './layout.ts'
import type { Design, Flat, Point } from './schema.ts'

export interface Standing {
  from: Point
  towards: Point
}

/** Room for one person's shoulders. */
const BODY = 560

const around = ([x, y]: Point): Point[] => {
  const h = BODY / 2
  return [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]]
}

/** Everything that stands in the way of a person: walls, and pieces too tall to step over and too low to pass under. */
function obstacles(flat: Flat, design: Design, items: Items) {
  const pieces = design.spots.flatMap((spot) => {
    const item = itemOf(spot, items)
    if (!item || spot.hidden) return []
    const [low, high] = heights(spot, item, flat, design, items)
    return low < 1900 && high > 80 ? [footprint(spot, item)] : []
  })
  return [...pieces, ...wallShapes(flat).map((w) => w.shape)]
}

/**
 * Where to stand in a room: on clear floor, back from its largest outside window and looking at it, or
 * looking across the room if it has none. Starting inside a piece of furniture would push the walker through a wall.
 */
export function standingPlace(flat: Flat, design: Design, items: Items, roomId: string | null): Standing {
  const room = flat.rooms.find((r) => r.id === roomId) ?? flat.rooms.find((r) => r.kind === 'living') ?? flat.rooms[0]!
  const box = bounds(room.polygon)
  const middle: Point = [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
  const windows = flat.openings
    .filter((o) => o.kind === 'window')
    .flatMap((o) => {
      const wall = flat.walls.find((w) => w.id === o.wall)!
      const beside = [1, -1].map((side) => roomAt(flat, onWall(wall, o.at, side * (wall.thickness / 2 + 200))))
      const outside = beside.some((r) => !r || r.kind === 'ledge')
      return beside.includes(room) && outside ? [{ at: onWall(wall, o.at, 0), size: o.width * o.height }] : []
    })
  const window = windows.sort((a, b) => b.size - a.size)[0]
  const towards = window?.at ?? middle

  const blocked = obstacles(flat, design, items)
  let best = { from: middle, score: Number.NEGATIVE_INFINITY }
  for (let x = box.left + BODY / 2; x <= box.right - BODY / 2; x += 100)
    for (let y = box.top + BODY / 2; y <= box.bottom - BODY / 2; y += 100) {
      const at: Point = [x, y]
      const body = around(at)
      if (!body.every((p) => contains(room.polygon, p)) || blocked.some((shape) => overlap(body, shape) > 0)) continue
      // As far from the window as three metres or so, and rather straight in front of it than to the side.
      const away = Math.hypot(at[0] - towards[0], at[1] - towards[1])
      const aside = window ? Math.min(Math.abs(at[0] - towards[0]), Math.abs(at[1] - towards[1])) : 0
      const score = Math.min(away, 3400) - aside * 0.45 - Math.max(0, away - 3400) * 0.5
      if (score > best.score) best = { from: at, score }
    }
  return { from: best.from, towards }
}

/** Whether a point is in the flat, counting its walls and doorways. */
export function indoors(flat: Flat, point: Point) {
  return (
    flat.rooms.some((r) => contains(r.polygon, point)) ||
    flat.walls.some((wall) => {
      const { length } = wallAxes(wall)
      const half = wall.thickness / 2 + 150
      return contains([onWall(wall, 0, -half), onWall(wall, length, -half), onWall(wall, length, half), onWall(wall, 0, half)], point)
    })
  )
}
