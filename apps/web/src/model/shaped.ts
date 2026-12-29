import { circleOf, contains, dot, minus, onWall, overlap, plus, signedArea, strips, toWall, wallAxes } from './geometry.ts'
import { fittingRoom, wallOf } from './fittings.ts'
import { doorName, doorSweep, solidParts, TOLERANCE } from './layout.ts'
import type { Design, Fitting, Flat, Opening, Point, Room, RoundedCorner, Wall } from './schema.ts'

// A design can bend walls and round corners. The imported flat stays as it is, and `shaped` works out
// the flat that results: walls with a `bend`, and rooms whose outlines follow them.

/** Why a wall cannot be bent or a corner rounded, for the user to read. */
export class Refusal extends Error {}

/** Walls and room outlines read from a drawing agree to within this. */
const CLOSE = 15
/** Pascal draws a wall as straight if its bend is less than 30 mm. */
const LEAST_BEND = 40
/** The smallest radius for the inside of a rounded corner. */
const LEAST_INSIDE = 10

const times = ([x, y]: Point, by: number): Point => [x * by, y * by]
const unit = (p: Point) => times(p, 1 / Math.hypot(...p))
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0]
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

type Curves = Pick<Design, 'bends' | 'corners'>

interface Shape {
  flat: Flat
  /** The curves that this flat cannot have, by wall or by `cornerKey`. */
  refused: Map<string, string>
}

export const cornerKey = ({ room, at }: Pick<RoundedCorner, 'room' | 'at'>) => `${room} ${at.join(' ')}`

const cache = new WeakMap<Flat, WeakMap<Curves['bends'], WeakMap<Curves['corners'], Shape>>>()

/** Applies a design's curves to the imported flat. One that does not fit is left out, as when a flat is imported again with other walls. */
export function shapeOf(imported: Flat, { bends, corners }: Curves): Shape {
  // By the curves and not the design, which is a new object at every step of a drag.
  const byBends = cache.get(imported) ?? new WeakMap()
  cache.set(imported, byBends)
  const byCorners = byBends.get(bends) ?? new WeakMap()
  byBends.set(bends, byCorners)
  const known = byCorners.get(corners)
  if (known) return known

  let flat = imported
  const refused: Shape['refused'] = new Map()
  const attempt = (key: string, change: (flat: Flat) => Flat) => {
    try {
      flat = change(flat)
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      refused.set(key, error.message)
    }
  }
  for (const c of corners) attempt(cornerKey(c), (f) => rounded(f, c, bends))
  for (const [wall, by] of Object.entries(bends)) attempt(wall, (f) => bent(f, wall, by))
  // What is worked out from a wall is kept by wall, but depends on the rooms beside it too. So every wall is new.
  if (flat !== imported) {
    flat = { ...flat, walls: flat.walls.map((w) => ({ ...w })) }
    flat.fittings = refitted(imported, flat)
  }
  const shape = { flat, refused }
  byCorners.set(corners, shape)
  return shape
}

/** The flat with a design's walls bent and corners rounded. This is the one to draw and to measure in. */
export const shaped = (imported: Flat, design: Curves) => shapeOf(imported, design).flat

/** A room outline with some of its corners each replaced by one or more points. */
interface Redrawn {
  room: string
  corner: number
  points: Point[]
}
const redraw = (rooms: Room[], changes: Redrawn[]) =>
  rooms.map((room) => {
    const own = new Map(changes.filter((c) => c.room === room.id).map((c) => [c.corner, c.points]))
    return own.size > 0 ? { ...room, polygon: room.polygon.flatMap((p, i) => own.get(i) ?? [p]) } : room
  })

/** Where a line crosses a circle, nearest to `from`. */
function crossing(centre: Point, radius: number, from: Point, way: Point): Point {
  const to = minus(from, centre)
  const middle = -dot(to, way)
  const half = Math.sqrt(middle ** 2 - dot(to, to) + radius ** 2)
  if (Number.isNaN(half)) throw new Refusal('That is too much for so short a wall')
  return plus(from, times(way, Math.abs(middle - half) < Math.abs(middle + half) ? middle - half : middle + half))
}

// Bent walls

/** A corner of a room at one end of a wall. */
interface Meeting {
  room: string
  corner: number
  at: Point
  /** Along the outline, away from the wall. */
  way: Point
}

interface Straight {
  wall: Wall
  /** The rooms on sides `a` and `b`. */
  rooms: [string, string]
  /** The most it can be bent, in mm. */
  most: number
  ends: {
    sides: [Meeting, Meeting]
    /** The wall it makes a corner with, unless it ends against a wall that goes on past it. */ corner?: Wall
  }[]
}

/** What there is to know about a wall before bending it. Refuses one that cannot be bent at all. */
function straight(flat: Flat, id: string): Straight {
  const wall = flat.walls.find((w) => w.id === id)
  if (!wall) throw new Refusal(`There is no wall called ${id}`)
  if (wall.structural) throw new Refusal('It is structural')
  if (wall.height !== undefined) throw new Refusal('It does not reach the ceiling')
  if (flat.openings.some((o) => o.wall === id)) throw new Refusal('It has a door or window')
  const { length, toA } = wallAxes(wall)

  const sides = ([1, -1] as const).map((side) => {
    const found = flat.rooms.flatMap(({ id: room, kind, polygon }) => {
      const at = (i: number) => polygon[(i + polygon.length) % polygon.length]!
      return polygon.flatMap((p, i) => {
        const [[u0, v0], [u1, v1]] = [toWall(wall, p), toWall(wall, at(i + 1))]
        const face = (side * wall.thickness) / 2
        const shared = Math.min(Math.max(u0, u1), length) - Math.max(Math.min(u0, u1), 0)
        if (Math.abs(v0 - face) > CLOSE || Math.abs(v1 - face) > CLOSE || shared < CLOSE) return []
        const meeting = (corner: number, next: number): Meeting => ({
          room,
          corner: (corner + polygon.length) % polygon.length,
          at: at(corner),
          way: unit(minus(at(next), at(corner))),
        })
        const both = [meeting(i, i - 1), meeting(i + 1, i + 2)]
        return [{ kind, ends: u0 < u1 ? both : both.reverse() }]
      })
    })
    if (found.length === 0 || found.some((f) => f.kind === 'ledge')) throw new Refusal('It is not between two rooms')
    if (found.length > 1) throw new Refusal('Another wall meets it partway along')
    return found[0]!.ends
  })

  const ends = [0, 1].map((end) => {
    const pair = [sides[0]![end]!, sides[1]![end]!] as [Meeting, Meeting]
    // 1 where the outline turns into the room beside the wall, so another wall goes on past it. -1 where it turns round the wall's end.
    const turns = pair.map(({ way }, i) => dot(way, toA) * (i === 0 ? 1 : -1))
    const beyond = Math.max(...pair.map(({ at }) => Math.abs(toWall(wall, at)[0] - end * length)))
    const runsOn = new Refusal('One end runs on into another wall, or into a rounded corner')
    if (turns.some((t) => Math.abs(t) < 0.5)) throw runsOn
    if (turns.every((t) => t > 0)) {
      if (beyond > CLOSE) throw runsOn
      return { sides: pair }
    }
    const corner = flat.walls.find((other) => {
      if (other === wall || other.bend) return false
      const [[u0, v0], [u1, v1]] = [toWall(other, pair[0].at), toWall(other, pair[1].at)]
      const reach = wall.thickness + CLOSE
      return (
        Math.abs(Math.abs(v0) - other.thickness / 2) < CLOSE &&
        Math.abs(v0 + v1) < CLOSE &&
        [u0, u1].every((u) => Math.min(Math.abs(u), Math.abs(u - wallAxes(other).length)) < reach)
      )
    })
    if (!corner || turns.every((t) => t < 0)) throw new Refusal('One end of it is free')
    if (corner.structural) throw new Refusal('It makes a corner with a structural wall')
    if (beyond > corner.thickness + CLOSE) throw runsOn
    return { sides: pair, corner }
  })
  return { wall, rooms: [ends[0]!.sides[0].room, ends[0]!.sides[1].room], most: Math.floor(length / 4), ends }
}

/** Bends a wall into an arc whose middle is `by` off the straight line, and joins it to the walls and rooms around it. */
function bent(flat: Flat, id: string, by: number): Flat {
  const { wall, ends, most } = straight(flat, id)
  if (Math.abs(by) < LEAST_BEND || Math.abs(by) > most) throw new Refusal(`It can be bent by ${LEAST_BEND} to ${most} mm`)
  const half = wall.thickness / 2
  const { along, length } = wallAxes(wall)
  const circle = { ...wall, bend: by }
  const { centre, radius, towards } = circleOf(circle)
  const trimmed = new Map<string, Wall>()

  const met = ends.map(({ sides, corner }, end) => {
    const out = times(along, end === 0 ? -1 : 1)
    const points = sides.map(({ at, way }, i) => crossing(centre, radius + towards * (i === 0 ? half : -half), at, way)) as [Point, Point]
    if (corner) {
      // Both walls end where their middles cross, and Pascal cuts them to fit each other there.
      const own = trimmed.get(corner.id) ?? corner
      const { length, along: way } = wallAxes(corner)
      const [u] = toWall(corner, points[0])
      const at = crossing(centre, radius, onWall(corner, u, 0), way)
      const mitre = toWall(corner, points[0])[1] > 0 ? points : [points[1], points[0]]
      const place = u < length / 2 ? 'start' : 'end'
      trimmed.set(corner.id, { ...own, [place]: at, mitre: { ...own.mitre, [place]: mitre } })
      return { at, points, mitre: points }
    }
    // Go on into the other wall, so that neither corner of this one's end shows.
    const deep = sides.map(({ at, way }) => {
      const across: Point = [-way[1], way[0]]
      return crossing(centre, radius, plus(at, times(across, half * Math.sign(dot(across, out)))), way)
    })
    const [a, b] = deep.map((p) => dot(p, out)) as [number, number]
    return { at: deep[a > b ? 0 : 1]!, points }
  }) as { at: Point; points: [Point, Point]; mitre?: [Point, Point] }[]

  const [start, end] = [met[0]!, met[1]!]
  const swept = (toWall(circle, end.at)[0] - toWall(circle, start.at)[0]) / radius
  const next: Wall = { ...wall, start: start.at, end: end.at, bend: towards * radius * (1 - Math.cos(swept / 2)) }
  if (start.mitre || end.mitre) next.mitre = { ...(start.mitre && { start: start.mitre }), ...(end.mitre && { end: end.mitre }) }
  trimmed.set(id, next)

  const drawn = strips(next)
    .slice(1)
    .map((s) => [s[3]!, s[0]!] as const)
  const outlines = [0, 1].flatMap((i): Redrawn[] => {
    const [from, to] = [start.points[i]!, end.points[i]!]
    const [low, high] = [toWall(next, from)[0], toWall(next, to)[0]]
    const between = drawn.map((s) => s[i]!).filter((p) => toWall(next, p)[0] > low + 1 && toWall(next, p)[0] < high - 1)
    const [a, b] = [ends[0]!.sides[i]!, ends[1]!.sides[i]!]
    // The outline can run either way along the wall. The points between go after whichever end comes first.
    return (a.corner + 1) % flat.rooms.find((r) => r.id === a.room)!.polygon.length === b.corner
      ? [
          { ...a, points: [from, ...between] },
          { ...b, points: [to] },
        ]
      : [
          { ...b, points: [to, ...between.reverse()] },
          { ...a, points: [from] },
        ]
  })
  const result = {
    ...flat,
    walls: flat.walls.map((w) => trimmed.get(w.id) ?? w),
    openings: flat.openings.map((o) => moved(o, flat, trimmed)),
    rooms: redraw(flat.rooms, outlines),
  }
  checkJoins(result, next, ends)
  const [long] = strips(wall, -CLOSE, length + CLOSE)
  checkClear(
    result,
    next,
    flat.walls.filter((w) => strips(w).some((s) => overlap(long!, s) > 1)),
    strips(wall)[0],
  )
  return result
}

/** Keeps an opening where it is on the plan when its wall now starts somewhere else. */
function moved(o: Opening, flat: Flat, changed: Map<string, Wall>): Opening {
  const now = changed.get(o.wall)
  if (!now) return o
  const [u] = toWall(
    flat.walls.find((w) => w.id === o.wall)!,
    now.start,
  )
  return u === 0 ? o : { ...o, at: o.at - u }
}

/** Keeps fittings where they are on the plan, or straight across from there on a bent wall. One whose stretch of wall is gone is left out. */
function refitted(imported: Flat, flat: Flat): Fitting[] {
  const carry = (f: Fitting) => {
    const now = wallOf(flat, f)!
    return { ...f, at: toWall(now, carried(imported, onWall(wallOf(imported, f)!, f.at, 0), now))[0] }
  }
  return imported.fittings.map(carry).filter((f) => fittingRoom(flat, f))
}

/** Refuses a bend that pulls the wall's end out of the one it runs into. */
function checkJoins(flat: Flat, wall: Wall, ends: Straight['ends']) {
  const others = flat.walls.filter((w) => w.id !== wall.id).flatMap((w) => strips(w))
  const { length } = wallAxes(wall)
  ends.forEach(({ corner }, end) => {
    const tips = [0.45, -0.45].map((v) => onWall(wall, end * length, v * wall.thickness))
    if (!corner && !tips.every((p) => others.some((s) => contains(s, p)))) throw new Refusal('The wall at its end is too thin for that')
  })
}

/** Refuses a curved wall that goes through another one, a window or the way a door opens. It may touch the walls `beside` it, and cover what it did where it `was`. */
function checkClear(flat: Flat, curved: Wall, beside: Wall[], was?: Point[]) {
  const body = solidParts(flat, curved)
  const into = (shape: Point[]) => Math.max(...body.map((part) => overlap(part, shape)))
  for (const other of flat.walls) {
    if (other.id === curved.id || beside.some((w) => w.id === other.id)) continue
    if (strips(other).some((s) => into(s) > 1)) throw new Refusal('It would run into another wall')
  }
  for (const o of flat.openings) {
    const own = flat.walls.find((w) => w.id === o.wall)!
    const hole = strips(own, o.at - o.width / 2, o.at + o.width / 2)[0]!
    const worse = (shape: Point[]) => into(shape) > (was ? Math.max(0, overlap(was, shape)) : 0) + TOLERANCE
    if (worse(hole)) throw new Refusal(`It would cover part of a ${o.kind === 'window' ? 'window' : 'doorway'}`)
    const sweep = doorSweep(flat, o)
    if (sweep && worse(sweep)) throw new Refusal(`The ${doorName(flat, o)} would hit it`)
  }
}

// Rounded corners

interface Outside {
  room: Room
  corner: number
  /** The room on the inside, and its own corner there. */
  inside: { room: Room; corner: number }
  /** The walls on the two sides. Everything here is in the order of the outside room's outline. */
  walls: [Wall, Wall]
  /** From the corner along each wall, and from each wall's outside face to its inside one. */
  ways: [Point, Point]
  into: [Point, Point]
  thickness: number
}

const cornerAt = (room: Room, at: Point) => room.polygon.findIndex((p) => apart(p, at) < 1)
const besides = ({ polygon }: Room, i: number) =>
  [polygon.at(i - 1)!, polygon[(i + 1) % polygon.length]!].map((p) => minus(p, polygon[i]!)) as [Point, Point]
/** Positive where an outline turns round the outside of a corner. */
const outward = (room: Room, i: number) => {
  const [before, after] = besides(room, i)
  return cross(unit(before), unit(after)) * Math.sign(signedArea(room.polygon))
}

/** What there is to know about an outside corner before rounding it. Refuses one that cannot be rounded at all. */
function outside(flat: Flat, id: string, at: Point): Outside {
  const room = flat.rooms.find((r) => r.id === id && r.kind !== 'ledge')
  const corner = room ? cornerAt(room, at) : -1
  if (!room || corner < 0) throw new Refusal('There is no such corner')
  if (outward(room, corner) < 0) throw new Refusal('It is not an outside corner')
  const ways = besides(room, corner).map(unit) as [Point, Point]
  const lean = dot(...ways)
  if (Math.abs(lean) > 0.7) throw new Refusal('It is not square enough')
  const into = ways.map((way, i) => unit(minus(ways[1 - i]!, times(way, lean)))) as [Point, Point]

  const walls = ways.map((way, i) => {
    const [a, b] = [plus(at, times(way, CLOSE)), plus(at, times(way, Math.hypot(...besides(room, corner)[i]!)))]
    const found = flat.walls.flatMap((wall) => {
      const { along, length } = wallAxes(wall)
      if (wall.bend || Math.abs(dot(along, way)) < 0.999) return []
      const [[u0, v0], [u1]] = [toWall(wall, a), toWall(wall, b)]
      const facing = Math.abs(Math.abs(v0) - wall.thickness / 2) < CLOSE && dot(minus(onWall(wall, u0, 0), a), into[i]!) > 0
      const shared = Math.min(Math.max(u0, u1), length) - Math.max(Math.min(u0, u1), 0)
      return facing && shared > CLOSE ? [{ wall, away: Math.max(0, -u0, u0 - length) }] : []
    })
    return found.sort((p, q) => p.away - q.away)[0]?.wall
  })
  const [first, second] = walls
  if (!first || !second) throw new Refusal('It is not the corner of two walls')
  for (const wall of [first, second]) {
    if (wall.structural) throw new Refusal('One of its walls is structural')
    if (wall.height !== undefined) throw new Refusal('One of its walls does not reach the ceiling')
  }
  const rest = 1 - lean ** 2
  const [t0, t1] = [first.thickness, second.thickness]
  const expected = plus(at, plus(times(into[0], (t0 - lean * t1) / rest), times(into[1], (t1 - lean * t0) / rest)))
  const inside = flat.rooms
    .filter((r) => r.kind !== 'ledge')
    .map((r) => ({ room: r, corner: r.polygon.findIndex((p) => apart(p, expected) < CLOSE) }))
    .find((r) => r.corner >= 0 && outward(r.room, r.corner) < 0)
  if (!inside) throw new Refusal('There is more than a plain corner of a room behind it')
  return { room, corner, inside, walls: [first, second], ways, into, thickness: Math.max(t0, t1) }
}

/**
 * Shortens the two walls of an outside corner and joins them with an arc. Real walls are drawn with slightly
 * different thicknesses. The arc takes the thicker one, so the outside is smooth and the step is inside.
 */
function rounded(flat: Flat, rounding: RoundedCorner, bends: Curves['bends']): Flat {
  const { at, radius } = rounding
  const { room, corner, inside, walls, ways, into, thickness } = outside(flat, rounding.room, at)
  if (walls.some((w) => bends[w.id])) throw new Refusal('One of its walls is bent')
  const least = leastRadius(thickness)
  if (radius < least) throw new Refusal(`Its radius can be ${least} mm or more, to go round the wall`)
  // For a square corner this is the radius.
  const reach = radius * Math.sqrt((1 + dot(...ways)) / (1 - dot(...ways)))
  const tooLarge = new Refusal('That is too large for these walls')
  if (besides(room, corner).some((edge) => Math.hypot(...edge) < reach - 0.5)) throw tooLarge

  const changed = new Map<string, Wall>()
  const ends = walls.map((wall, i) => {
    const point = plus(at, times(ways[i]!, reach))
    const { along, length } = wallAxes(wall)
    const [u] = toWall(wall, point)
    const cutStart = dot(along, ways[i]!) > 0
    if ((cutStart ? length - u : u) < LEAST_BEND) throw tooLarge
    const [low, high] = cutStart ? [-CLOSE, u] : [u, length + CLOSE]
    if (flat.openings.some((o) => o.wall === wall.id && o.at + o.width / 2 > low && o.at - o.width / 2 < high))
      throw new Refusal('A door or window is in the way')
    const [gone] = strips(wall, low, high, wall.thickness / 2 + CLOSE)
    if (flat.walls.some((w) => !walls.includes(w) && strips(w).some((s) => overlap(gone!, s) > 1)))
      throw new Refusal('Another wall meets it there')
    changed.set(wall.id, { ...wall, [cutStart ? 'start' : 'end']: onWall(wall, u, 0) })
    return { point, middle: plus(point, times(into[i]!, thickness / 2)) }
  })
  const [start, end] = [ends[0]!.middle, ends[1]!.middle]
  const arc: Wall = { id: `rounded-corner ${cornerKey(rounding)}`, start, end, thickness, structural: false }
  const bulge = Math.sign(dot(wallAxes(arc).toA, minus(at, start)))
  // It turns by what is left of a half circle after the corner's own angle.
  arc.bend = bulge * (radius - thickness / 2) * (1 - Math.sin(Math.acos(dot(...ways)) / 2))
  const face = (side: number) => {
    const shape = strips(arc).map((s) => (side > 0 ? [s[3]!, s[2]!] : [s[0]!, s[1]!]))
    return [shape[0]![0]!, ...shape.map((s) => s[1]!)]
  }

  const own = inside.room.polygon[inside.corner]!
  const near = besides(inside.room, inside.corner)
  const sameWay = dot(unit(near[0]), ways[0]) > 0.9
  const steps = ends.map(({ point }, i) => {
    const along = dot(minus(point, own), ways[i]!)
    if (along > Math.hypot(...near[sameWay ? i : 1 - i]!) + 0.5) throw tooLarge
    return plus(own, times(ways[i]!, along))
  })
  const line = [steps[0]!, ...face(-bulge), steps[1]!].filter(
    (p, i, all) => i === 0 || i === all.length - 1 || Math.min(apart(p, all[0]!), apart(p, all.at(-1)!)) > 2,
  )
  const result = {
    ...flat,
    walls: [...flat.walls.map((w) => changed.get(w.id) ?? w), arc],
    openings: flat.openings.map((o) => moved(o, flat, changed)),
    rooms: redraw(flat.rooms, [
      { room: room.id, corner, points: face(bulge) },
      { room: inside.room.id, corner: inside.corner, points: sameWay ? line : line.reverse() },
    ]),
  }
  checkClear(result, arc, walls)
  return result
}

const leastRadius = (thickness: number) => Math.ceil((thickness + LEAST_INSIDE) / 10) * 10

// What a design may curve

export interface Bendable {
  wall: Wall
  /** The rooms on its sides `a` and `b`. */
  rooms: [string, string]
  most: number
}

/** Whether a wall of the imported flat can be bent, or why not. */
export function bendable(imported: Flat, id: string): Bendable | string {
  try {
    return straight(imported, id)
  } catch (error) {
    if (error instanceof Refusal) return error.message
    throw error
  }
}

/** The outside corners of a room of the imported flat that can be rounded, with the room behind each and the smallest radius. */
export function roundable(imported: Flat, id: string): { at: Point; behind: string; least: number }[] {
  const room = imported.rooms.find((r) => r.id === id)!
  return room.polygon.flatMap((at) => {
    try {
      const { inside, thickness } = outside(imported, id, at)
      return [{ at, behind: inside.room.id, least: leastRadius(thickness) }]
    } catch (error) {
      if (error instanceof Refusal) return []
      throw error
    }
  })
}

/** Where a point on the middle of a wall goes when the wall changes to `now`: straight across, so bending it back brings the point back. */
export function carried(imported: Flat, point: Point, now: Wall): Point {
  const wall = imported.walls.find((w) => w.id === now.id)
  if (!wall || !now.bend) return point
  const { centre, radius } = circleOf(now)
  return crossing(centre, radius, point, wallAxes(wall).toA)
}
