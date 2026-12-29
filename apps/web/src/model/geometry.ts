import type { Point, Wall } from './schema.ts'

export const metres = (mm: number) => mm / 1000

/** Positive if the outline runs clockwise on the plan. */
export function signedArea(polygon: Point[]) {
  let twice = 0
  polygon.forEach(([x, y], i) => {
    const [nx, ny] = polygon[(i + 1) % polygon.length]!
    twice += x * ny - nx * y
  })
  return twice / 2
}
export const area = (polygon: Point[]) => Math.abs(signedArea(polygon))

export function bounds(points: Point[]) {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

export function contains(polygon: Point[], [x, y]: Point) {
  let inside = false
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  })
  return inside
}

/** Turns a point clockwise on the plan about the origin. */
export function turn([x, y]: Point, degrees: number): Point {
  const a = (degrees * Math.PI) / 180
  const [c, s] = [Math.cos(a), Math.sin(a)]
  return [x * c - y * s, x * s + y * c]
}

export const plus = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
export const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
export const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]

/** The circle that a bent wall follows, and the angle it covers. `towards` is 1 if it bulges to side `a`, or -1. */
export function circleOf(wall: Wall) {
  const [chord, bend] = [minus(wall.end, wall.start), wall.bend ?? 0]
  const length = Math.hypot(...chord)
  const towards = Math.sign(bend)
  const radius = length ** 2 / (8 * Math.abs(bend)) + Math.abs(bend) / 2
  const back = bend - towards * radius
  const centre: Point = [
    (wall.start[0] + wall.end[0]) / 2 + (chord[1] / length) * back,
    (wall.start[1] + wall.end[1]) / 2 - (chord[0] / length) * back,
  ]
  return { centre, radius, towards, sweep: 2 * Math.asin(length / 2 / radius) }
}

/** A wall's length along its middle, and the unit vectors at distance `u`: along it, and to its `a` side, which is left of its direction on the plan. */
export function wallAxes(wall: Wall, u = 0) {
  const [dx, dy] = minus(wall.end, wall.start)
  const chord = Math.hypot(dx, dy)
  const along: Point = [dx / chord, dy / chord]
  if (!wall.bend) return { length: chord, along, toA: [along[1], -along[0]] as Point }
  const { radius, sweep, towards } = circleOf(wall)
  const turned = turn(along, (((u / radius - sweep / 2) * towards * 180) / Math.PI))
  return { length: radius * sweep, along: turned, toA: [turned[1], -turned[0]] as Point }
}

/** The plan point at distance `u` along a wall and `v` towards its `a` side. */
export function onWall(wall: Wall, u: number, v: number): Point {
  const { along, toA } = wallAxes(wall, u)
  if (!wall.bend) return [wall.start[0] + along[0] * u + toA[0] * v, wall.start[1] + along[1] * u + toA[1] * v]
  const { centre, radius, towards } = circleOf(wall)
  const out = towards * radius + v
  return [centre[0] + toA[0] * out, centre[1] + toA[1] * out]
}

/** The opposite of `onWall`: how far along a wall a point is, and how far towards its `a` side. */
export function toWall(wall: Wall, point: Point): [u: number, v: number] {
  const { along, toA } = wallAxes({ ...wall, bend: 0 })
  if (!wall.bend) {
    const from = minus(point, wall.start)
    return [dot(from, along), dot(from, toA)]
  }
  const { centre, radius, sweep, towards } = circleOf(wall)
  const from = minus(point, centre)
  const angle = Math.atan2(dot(from, along), dot(from, toA) * towards)
  return [(angle + sweep / 2) * radius, towards * (Math.hypot(...from) - radius)]
}

/** Pascal draws a bent wall as this many flat strips. What touches the wall turns where the strips do, so no gaps show. */
const STRIPS = 24

/** A stretch of wall as convex shapes, `half` to each side of its middle: one if it is straight, or `count` along a bent wall. */
export function strips(wall: Wall, from = 0, to = wallAxes(wall).length, half = wall.thickness / 2, count = STRIPS): Point[][] {
  const { length } = wallAxes(wall)
  const inner = wall.bend ? Array.from({ length: count - 1 }, (_, i) => ((i + 1) * length) / count).filter((u) => u > from && u < to) : []
  const ends = [from, ...inner, to].map((u): [Point, Point] => {
    const mitre = half === wall.thickness / 2 && (u === 0 ? wall.mitre?.start : u === length ? wall.mitre?.end : undefined)
    return mitre || [onWall(wall, u, half), onWall(wall, u, -half)]
  })
  return ends.slice(1).map(([a, b], i) => [ends[i]![1], b, a, ends[i]![0]])
}

/** The outline of a whole wall on the plan. */
export function wallOutline(wall: Wall, half?: number): Point[] {
  const parts = strips(wall, undefined, undefined, half)
  return [...parts.map((p) => p[0]!), parts.at(-1)![1]!, ...parts.map((p) => p[2]!).reverse(), parts[0]![3]!]
}

/** How far two convex shapes must move apart to stop touching. Zero or less means they are apart. */
export function overlap(a: Point[], b: Point[]) {
  let least = Number.POSITIVE_INFINITY
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const edge = minus(shape[(i + 1) % shape.length]!, shape[i]!)
      const length = Math.hypot(...edge)
      if (length < 1e-6) continue
      const axis: Point = [edge[1] / length, -edge[0] / length]
      const [pa, pb] = [a.map((p) => dot(p, axis)), b.map((p) => dot(p, axis))]
      least = Math.min(least, Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)))
      if (least <= 0) return least
    }
  }
  return least
}

/** Distance from `from` along the unit vector `way` to a shape's outline, or null if it misses. */
export function reach(from: Point, way: Point, shape: Point[]): number | null {
  let nearest: number | null = null
  shape.forEach((p, i) => {
    const edge = minus(shape[(i + 1) % shape.length]!, p)
    const cross = way[0] * edge[1] - way[1] * edge[0]
    if (Math.abs(cross) < 1e-9) return
    const to = minus(p, from)
    const t = (to[0] * edge[1] - to[1] * edge[0]) / cross
    const s = (to[0] * way[1] - to[1] * way[0]) / cross
    if (t >= -0.5 && s >= 0 && s <= 1 && (nearest === null || t < nearest)) nearest = Math.max(0, t)
  })
  return nearest
}

/** The point inside an outline that is farthest from its edges, to the nearest few centimetres. */
export function roomiest(polygon: Point[]): Point {
  const { left, right, top, bottom } = bounds(polygon)
  const steps = 40
  let best: Point = [(left + right) / 2, (top + bottom) / 2]
  let room = -1
  for (let i = 1; i < steps; i++)
    for (let j = 1; j < steps; j++) {
      const p: Point = [left + ((right - left) * i) / steps, top + ((bottom - top) * j) / steps]
      if (!contains(polygon, p)) continue
      const clear = Math.min(...polygon.map((a, k) => distanceToEdge(p, a, polygon[(k + 1) % polygon.length]!)))
      if (clear > room + 1) [best, room] = [p, clear]
    }
  return [Math.round(best[0]), Math.round(best[1])]
}

export function distanceToEdge(p: Point, a: Point, b: Point) {
  const edge = minus(b, a)
  const t = Math.min(1, Math.max(0, dot(minus(p, a), edge) / dot(edge, edge)))
  return Math.hypot(p[0] - a[0] - edge[0] * t, p[1] - a[1] - edge[1] * t)
}
