import { contains, distanceToEdge, dot, minus, onWall, plus, signedArea, strips } from './geometry.ts'
import type { Design, Flat, Point, Room } from './schema.ts'

// A cove is a quarter circle that hollows out the line where the walls of a room meet its ceiling.

/** The largest cove to offer, in mm. */
const LARGEST = 600
/** Walls read from a drawing miss or pass each other by less than this. A cove runs over such a gap, and does not start for such a sliver. */
const GAP = 50

/** A straight stretch of a room's outline. */
interface Edge {
  at: Point
  along: Point
  /** Unit vector into the room. */
  inward: Point
  /** Whether a cove runs along it. The others are open, or the end of a cove where the wall beside it stops. */
  coved: boolean
}

const times = ([x, y]: Point, by: number): Point => [x * by, y * by]
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0]

/** The part of the line `from` + t `along` inside a convex shape, as values of t. */
function within(shape: Point[], from: Point, along: Point): [number, number] | null {
  const turn = Math.sign(signedArea(shape))
  let [low, high] = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]
  shape.forEach((p, i) => {
    const edge = times(minus(shape[(i + 1) % shape.length]!, p), turn)
    const [speed, start] = [cross(edge, along), cross(edge, minus(from, p))]
    if (Math.abs(speed) < 1e-9) {
      if (start < 0) high = Number.NEGATIVE_INFINITY
    } else if (speed > 0) low = Math.max(low, -start / speed)
    else high = Math.min(high, -start / speed)
  })
  return high > low ? [low, high] : null
}

/** The stretches of an edge that a wall stands behind up to the ceiling, as distances along it. */
function backed(flat: Flat, from: Point, along: Point, inward: Point, length: number) {
  const behind = plus(from, times(inward, -20))
  const inside = (shape: Point[]) => {
    const part = within(shape, behind, along)
    const [low, high] = [Math.max(0, part?.[0] ?? 0), Math.min(length, part?.[1] ?? 0)]
    return high > low ? [[low, high] as [number, number]] : []
  }
  const walls = flat.walls.filter((w) => w.height === undefined).flatMap((w) => strips(w).flatMap(inside))
  const joined: [number, number][] = []
  for (const [low, high] of walls.sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1)
    if (last ? low - last[1] < GAP : low < GAP) joined.splice(-1, 1, [last?.[0] ?? 0, Math.max(high, last?.[1] ?? 0)])
    else joined.push([low, high])
  }
  const last = joined.at(-1)
  if (last && length - last[1] < GAP) last[1] = length
  // An opening up to the ceiling has nothing above it to carry a cove.
  for (const o of flat.openings) {
    if (o.sill + o.height < flat.ceilingHeight - 1) continue
    const wall = flat.walls.find((w) => w.id === o.wall)!
    for (const [low, high] of strips(wall, o.at - o.width / 2, o.at + o.width / 2).flatMap(inside)) {
      const cut = joined.flatMap(([a, b]): [number, number][] => [
        [a, Math.min(b, low)],
        [Math.max(a, high), b],
      ])
      joined.splice(0, joined.length, ...cut)
    }
  }
  return joined.filter(([low, high]) => high - low > Math.min(GAP, length - 1))
}

const edgeCache = new WeakMap<Room, Edge[]>()

/** A room's outline split into stretches with and without a wall to carry a cove. */
function edgesOf(flat: Flat, room: Room) {
  const known = edgeCache.get(room)
  if (known) return known
  const turn = Math.sign(signedArea(room.polygon))
  const pieces = room.polygon.flatMap((p, i): Edge[] => {
    const edge = minus(room.polygon[(i + 1) % room.polygon.length]!, p)
    const length = Math.hypot(...edge)
    if (length < 0.5) return []
    const along = times(edge, 1 / length)
    const inward = times([-along[1], along[0]], turn)
    const found: Edge[] = []
    const add = (from: number, coved: boolean) => found.push({ at: plus(p, times(along, from)), along, inward, coved })
    let done = 0
    for (const [low, high] of backed(flat, p, along, inward, length)) {
      if (low > done) add(done, false)
      add(low, true)
      done = high
    }
    if (done < length) add(done, false)
    return found
  })
  // Where a cove stops partway along a straight wall, it is cut off square.
  const edges = pieces.flatMap((edge, i) => {
    const next = pieces[(i + 1) % pieces.length]!
    if (edge.coved === next.coved || Math.abs(cross(edge.along, next.along)) > 0.2) return [edge]
    const along = times(edge.inward, edge.coved ? -1 : 1)
    return [edge, { at: next.at, along, inward: times([-along[1], along[0]], turn), coved: false }]
  })
  edgeCache.set(room, edges)
  return edges
}

/**
 * The two ends of every edge once the coved ones have moved `by` into the room. An edge that has
 * shrunk to nothing is one point, where the edges beside it now meet. Null if the room is too narrow.
 */
function inset(edges: Edge[], by: number): [Point, Point][] | null {
  const left = edges.map((_, i) => i)
  const line = (i: number) => plus(edges[i]!.at, times(edges[i]!.inward, edges[i]!.coved ? by : 0))
  /** Where one edge meets the next. */
  const joint = (i: number, j: number): Point | null => {
    const [a, b] = [edges[i]!, edges[j]!]
    const turned = cross(a.along, b.along)
    if (Math.abs(turned) > 0.005) return plus(line(i), times(a.along, cross(minus(line(j), line(i)), b.along) / turned))
    // The strips of a very gentle bend are all but in line.
    return dot(a.along, b.along) > 0 && j === (i + 1) % edges.length ? line(j) : null
  }
  while (left.length > 2) {
    const joints = left.map((i, k) => joint(i, left[(k + 1) % left.length]!))
    if (joints.includes(null)) return null
    const lengths = left.map((i, k) => dot(minus(joints[k]!, joints.at(k - 1)!), edges[i]!.along))
    const shortest = Math.min(...lengths)
    if (shortest > -1e-6) {
      const ends = new Map(left.map((i, k) => [i, [joints.at(k - 1)!, joints[k]!] as [Point, Point]]))
      let last = joints.at(-1)!
      return edges.map((_, i) => {
        const own = ends.get(i) ?? [last, last]
        last = own[1]
        return own
      })
    }
    left.splice(lengths.indexOf(shortest), 1)
  }
  return null
}

/** Whether a cove of this radius goes round the room without two sides of it meeting. */
function fits(room: Room, edges: Edge[], radius: number) {
  const ends = inset(edges, radius)
  if (!ends) return false
  const walls = edges.flatMap((edge, i) => (edge.coved ? [[edge.at, edges[(i + 1) % edges.length]!.at] as const] : []))
  return ends.every(([from, to], i) => {
    if (!edges[i]!.coved || Math.hypot(...minus(to, from)) < 1) return true
    // Not the very ends, which can be on the outline itself.
    const along = [0.01, 0.5, 0.99].map((t) => plus(from, times(minus(to, from), t)))
    return along.every((p) => contains(room.polygon, p) && walls.every(([a, b]) => distanceToEdge(p, a, b) > radius - 2))
  })
}

const largestCache = new WeakMap<Room, number>()

/** The largest cove that fits in a room, to 10 mm. */
export function largestCove(flat: Flat, room: Room) {
  let largest = largestCache.get(room)
  if (largest === undefined) {
    const edges = edgesOf(flat, room)
    largest = Math.min(LARGEST, flat.ceilingHeight / 2)
    while (largest > 0 && !fits(room, edges, largest)) largest -= 10
    largestCache.set(room, largest)
  }
  return largest
}

/** The radius of a room's cove. Bending a wall can leave less room than the design asks for. */
export const coveRadius = (flat: Flat, design: Design, room: Room) =>
  design.coves[room.id] ? Math.min(design.coves[room.id]!, largestCove(flat, room)) : 0

/** The plan shape of each stretch of cove at one height, as far as it comes out from the wall. */
export function coveReach(flat: Flat, design: Design, height: number): Point[][] {
  return flat.rooms.flatMap((room) => {
    const radius = coveRadius(flat, design, room)
    const up = Math.min(height, flat.ceilingHeight) - (flat.ceilingHeight - radius)
    if (radius === 0 || up <= 0) return []
    const out = radius - Math.sqrt(radius ** 2 - up ** 2)
    const edges = edgesOf(flat, room)
    return edges.flatMap(({ at, inward, coved }, i) => {
      if (!coved) return []
      const to = edges[(i + 1) % edges.length]!.at
      return [[at, to, plus(to, times(inward, out)), plus(at, times(inward, out))]]
    })
  })
}

/** What a room's cove gets in the way of. */
export function coveProblems(flat: Flat, design: Design, room: Room): string[] {
  const radius = coveRadius(flat, design, room)
  if (radius === 0) return []
  const found: string[] = []
  if (radius < design.coves[room.id]!) found.push(`Only ${radius} mm fits in this room now`)
  const heads = flat.openings.flatMap((o) => {
    const wall = flat.walls.find((w) => w.id === o.wall)!
    const beside = [1, -1].some((side) => contains(room.polygon, onWall(wall, o.at, side * (wall.thickness / 2 + 40))))
    const head = o.sill + o.height
    return beside && head < flat.ceilingHeight - 1 && head > flat.ceilingHeight - radius
      ? [{ head, name: o.kind === 'window' ? 'window' : 'door' }]
      : []
  })
  const highest = heads.sort((a, b) => b.head - a.head)[0]
  if (highest) {
    const covered = Math.round(highest.head - flat.ceilingHeight + radius)
    const clear = Math.floor(flat.ceilingHeight - highest.head)
    found.push(`Covers the top ${covered} mm of a ${highest.name}. Up to ${clear} mm stays clear of it`)
  }
  return found
}

/** Steps up the curve. Each is under 6 degrees, so with smooth normals it looks round. */
const STEPS = 16
/** Edges that turn less than this belong to one bent wall and are shaded as one. */
const SMOOTH = Math.cos((20 * Math.PI) / 180)

/** The surface of a room's cove as triangles that face into the room, in mm: plan x, height, plan y. `uv` runs along the walls and up the curve. */
export function coveSurface(flat: Flat, room: Room, radius: number) {
  const edges = edgesOf(flat, room)
  const levels = Array.from({ length: STEPS + 1 }, (_, k) => {
    const angle = (k * Math.PI) / 2 / STEPS
    const [out, down] = [Math.cos(angle), Math.sin(angle)]
    return { out, down, up: radius * angle, height: flat.ceilingHeight - radius * (1 - down), ends: inset(edges, radius * (1 - out))! }
  })
  const [position, normal, uv]: [number[], number[], number[]] = [[], [], []]
  /** One flat piece between two levels, given as [plan point, level, plan direction it faces] for each corner. */
  const quad = (corners: [Point, (typeof levels)[number], Point][], facing: Point, along: (p: Point) => number) => {
    const [a, b, c, d] = corners.map(([p, { height }]) => [p[0], height, p[1]] as const)
    const e = [c![0] - a![0], c![1] - a![1], c![2] - a![2]] as const
    const f = [d![0] - b![0], d![1] - b![1], d![2] - b![2]] as const
    const way = (e[1] * f[2] - e[2] * f[1]) * facing[0] + (e[0] * f[1] - e[1] * f[0]) * facing[1]
    for (const i of way > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      const [p, { height, out, down, up }, across] = corners[i]!
      position.push(p[0], height, p[1])
      normal.push(across[0] * out, -down, across[1] * out)
      uv.push(along(p), up)
    }
  }
  const beside = (i: number, j: number): Point => {
    const [a, b] = [edges[i]!, edges.at(j % edges.length)!]
    if (!b.coved || dot(a.inward, b.inward) < SMOOTH) return a.inward
    const sum = plus(a.inward, b.inward)
    return times(sum, 1 / Math.hypot(...sum))
  }
  let done = 0
  edges.forEach((edge, i) => {
    const [from, to] = [beside(i, i - 1), beside(i, i + 1)]
    const start = done
    const along = (p: Point) => start + dot(minus(p, edge.at), edge.along)
    done = along(edges[(i + 1) % edges.length]!.at)
    for (let k = 0; k < STEPS; k++) {
      const [low, high] = [levels[k]!, levels[k + 1]!]
      const [[a, b], [d, c]] = [low.ends[i]!, high.ends[i]!]
      if (edge.coved)
        quad(
          [
            [a, low, from],
            [b, low, to],
            [c, high, to],
            [d, high, from],
          ],
          edge.inward,
          along,
        )
      else {
        // The cut end of a cove. At a corner it is seen from beyond the room, and partway along a wall from inside it.
        const flatEnd = { out: 1, down: 0 }
        const [start, end] = levels[0]!.ends[i]!
        const facing = Math.hypot(...minus(end, start)) > 0.5 ? times(edge.inward, -1) : edge.inward
        for (const [corner, p, q] of [
          [start, a, d],
          [end, b, c],
        ] as const)
          if (Math.hypot(...minus(q, corner)) > 0.5)
            quad(
              [
                [corner, { ...low, ...flatEnd }, facing],
                [p, { ...low, ...flatEnd }, facing],
                [q, { ...high, ...flatEnd }, facing],
                [corner, { ...high, ...flatEnd }, facing],
              ],
              facing,
              along,
            )
      }
    }
  })
  return { position, normal, uv }
}
