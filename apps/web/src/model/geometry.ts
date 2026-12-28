import type { Point, Wall } from './schema.ts'

export const metres = (mm: number) => mm / 1000

export function area(polygon: Point[]) {
  let twice = 0
  polygon.forEach(([x, y], i) => {
    const [nx, ny] = polygon[(i + 1) % polygon.length]!
    twice += x * ny - nx * y
  })
  return Math.abs(twice) / 2
}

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
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]

/** Unit vectors along a wall and to its `a` side, which is left of its direction on the plan. */
export function wallAxes(wall: Wall) {
  const dx = wall.end[0] - wall.start[0]
  const dy = wall.end[1] - wall.start[1]
  const length = Math.hypot(dx, dy)
  const along: Point = [dx / length, dy / length]
  const toA: Point = [along[1], -along[0]]
  return { length, along, toA }
}

/** The plan point at distance `u` along a wall and `v` towards its `a` side. */
export function onWall(wall: Wall, u: number, v: number): Point {
  const { along, toA } = wallAxes(wall)
  return [wall.start[0] + along[0] * u + toA[0] * v, wall.start[1] + along[1] * u + toA[1] * v]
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

function distanceToEdge(p: Point, a: Point, b: Point) {
  const edge = minus(b, a)
  const t = Math.min(1, Math.max(0, dot(minus(p, a), edge) / dot(edge, edge)))
  return Math.hypot(p[0] - a[0] - edge[0] * t, p[1] - a[1] - edge[1] * t)
}
