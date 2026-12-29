import { plateOf, sideOf, wallOf } from '../model/fittings.ts'
import { metres, onWall, plus, toWall, wallAxes } from '../model/geometry.ts'
import { hollow, roomAt } from '../model/layout.ts'
import type { Design, Fitting, Flat, Opening, Point, Wall } from '../model/schema.ts'
import type { Reveal } from './reveals.ts'

type Vec = [number, number, number]
type Range = readonly [number, number]

const SKIRTING = { height: 80, depth: 15, round: 3 }

/**
 * The small parts every finished room has: skirting boards, and the sashes, seals, handles and sill of a window.
 * They are not in a flat's data and take no room on the plan. Without them walls look like cut card.
 * Sockets and switches are drawn here too, but only the ones that the flat's data has, where it has them.
 */
export function trims(flat: Flat, design: Design): Reveal[] {
  return [
    ...flat.rooms.flatMap((room) => (tiled(design, room.id) || room.kind === 'ledge' ? [] : skirting(flat, room.polygon))),
    ...flat.openings.flatMap((o) => (o.kind === 'window' ? sashes(flat, o) : [])),
    ...flat.fittings.flatMap((f) => plate(flat, f)),
  ]
}

const tiled = (design: Design, room: string) => design.rooms[room]?.walls.startsWith('wall-tile') ?? false

function skirting(flat: Flat, outline: Point[]): Reveal[] {
  const { height, depth, round } = SKIRTING
  const found: Reveal[] = []
  const clockwise =
    outline.reduce((sum, [x, y], i) => sum + x * outline[(i + 1) % outline.length]![1] - outline[(i + 1) % outline.length]![0] * y, 0) > 0
  const edges = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]!
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    const inward: Point = clockwise ? [-along[1], along[0]] : [along[1], -along[0]]
    return { a, length, along, inward, bent: onBend(flat, a, b) }
  })
  edges.forEach(({ a, length, along, inward, bent }, i) => {
    if (length < 30 && !bent) return
    /** Which way the board is cut at an end. It carries on round a bend, and is square elsewhere. */
    const cut = (other: (typeof edges)[number]): Point => {
      const turn = inward[0] * other.inward[0] + inward[1] * other.inward[1]
      if (!(bent || other.bent) || turn < 0.95) return inward
      return [(inward[0] + other.inward[0]) / (1 + turn), (inward[1] + other.inward[1]) / (1 + turn)]
    }
    const [first, last] = [cut(edges.at(i - 1)!), cut(edges[(i + 1) % edges.length]!)]
    const at = (u: number, v: number, y: number): Vec => {
      const out = u === 0 ? first : u === length ? last : inward
      const [x, z] = plus(a, [along[0] * u + out[0] * v, along[1] * u + out[1] * v])
      return [metres(x), metres(y), metres(z)]
    }
    for (const [u0, u1] of bent ? [[0, length] as const] : backed(flat, a, along, inward, length)) {
      const profile: [number, number][] = [
        [depth, 0],
        [depth, height - round],
        [depth - round, height],
        [0, height],
      ]
      for (let k = 0; k < 3; k++) {
        const [[v0, y0], [v1, y1]] = [profile[k]!, profile[k + 1]!]
        const [out, up] = [y1 - y0, v0 - v1]
        const size = Math.hypot(out, up)
        found.push({
          finish: 'lacquer-white',
          corners: [at(u0, v0, y0), at(u1, v0, y0), at(u1, v1, y1), at(u0, v1, y1)],
          normal: [(inward[0] * out) / size, up / size, (inward[1] * out) / size],
        })
      }
      for (const [u, way] of [
        [u0, -1],
        [u1, 1],
      ] as const)
        found.push({
          finish: 'lacquer-white',
          corners: [at(u, 0, 0), at(u, depth, 0), at(u, depth, height), at(u, 0, height)],
          normal: [along[0] * way, 0, along[1] * way],
        })
    }
  })
  return found
}

/** Whether an edge of a room is one of the strips of a bent wall. Those have no doorways. */
const onBend = (flat: Flat, a: Point, b: Point) =>
  flat.walls.some((wall) => {
    if (!wall.bend) return false
    const [u, v] = toWall(wall, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    return u > 0 && u < wallAxes(wall).length && Math.abs(Math.abs(v) - wall.thickness / 2) < 15
  })

/** The parts of a room's edge that have a wall behind them, leaving out doorways. */
function backed(flat: Flat, a: Point, along: Point, inward: Point, length: number): Range[] {
  let runs: Range[] = []
  const gaps: Range[] = []
  for (const wall of flat.walls) {
    const axes = wallAxes(wall)
    const across = axes.along[0] * inward[0] + axes.along[1] * inward[1]
    // Where this wall starts and ends, measured along the room's edge.
    const u = (p: Point) => (p[0] - a[0]) * along[0] + (p[1] - a[1]) * along[1]
    const [from, to] = [u(wall.start), u(wall.end)]
    const deep = -((wall.start[0] - a[0]) * inward[0] + (wall.start[1] - a[1]) * inward[1])
    if (Math.abs(across) > 0.02 || Math.abs(deep - wall.thickness / 2) > 15) continue
    const run: Range = [Math.max(0, Math.min(from, to)), Math.min(length, Math.max(from, to))]
    if (run[1] - run[0] < 20) continue
    runs.push(run)
    for (const o of flat.openings)
      if (o.wall === wall.id && o.sill < SKIRTING.height)
        gaps.push(range(u(onWall(wall, o.at - o.width / 2, 0)), u(onWall(wall, o.at + o.width / 2, 0))))
  }
  for (const [g0, g1] of gaps)
    runs = runs.flatMap(([r0, r1]): Range[] =>
      g1 <= r0 || g0 >= r1 ? [[r0, r1]] : [[r0, g0] as const, [g1, r1] as const].filter(([p, q]) => q - p > 20),
    )
  return runs
}

const range = (a: number, b: number): Range => (a < b ? [a, b] : [b, a])

function sashes(flat: Flat, o: Opening): Reveal[] {
  const wall = flat.walls.find((w) => w.id === o.wall)
  if (!wall) return []
  const half = wall.thickness / 2
  const side = roomAt(flat, onWall(wall, o.at, half + 60)) ? 1 : -1
  const block = blocks(wall, side)
  const [frame, bar] = [40, 40]
  const depth = Math.min(half, 70) / 2
  const [u0, u1, y0, y1] = [o.at - o.width / 2 + frame, o.at + o.width / 2 - frame, o.sill + frame, o.sill + o.height - frame]
  const panes = Math.max(1, Math.round(o.width / 700))
  const wide = (u1 - u0 - bar * (panes - 1)) / panes
  const found: Reveal[] = []
  const ring = (finish: string, u: Range, y: Range, v: Range, width: number) => {
    found.push(
      ...block(finish, [u[0], u[0] + width], y, v),
      ...block(finish, [u[1] - width, u[1]], y, v),
      ...block(finish, [u[0] + width, u[1] - width], [y[0], y[0] + width], v),
      ...block(finish, [u[0] + width, u[1] - width], [y[1] - width, y[1]], v),
    )
  }
  for (let i = 0; i < panes; i++) {
    const [p0, p1] = [u0 + i * (wide + bar), u0 + i * (wide + bar) + wide]
    // A 5 mm gap and a dark seal show round each sash.
    ring('plastic-dark', [p0, p1], [y0, y1], [2, depth - 12], 7)
    ring('metal-white', [p0 + 5, p1 - 5], [y0 + 5, y1 - 5], [4, depth + 5], 32)
    ring('plastic-dark', [p0 + 37, p1 - 37], [y0 + 37, y1 - 37], [3, depth - 4], 3.5)
    // Neighbouring sashes open away from each other.
    const [stile, way] = i % 2 ? [p0 + 20, 1] : [p1 - 20, -1]
    const middle = o.sill + Math.min(o.height / 2, 500)
    found.push(
      ...block('metal-brushed', [stile - 12, stile + 12], [middle - 32, middle + 32], [depth + 5, depth + 13]),
      ...block('metal-brushed', [stile - 7, stile + 7], [middle - 7, middle + 7], [depth + 13, depth + 34]),
      ...block(
        'metal-brushed',
        way > 0 ? [stile - 7, stile + 9] : [stile - 9, stile + 7],
        [middle - 105, middle + 9],
        [depth + 30, depth + 40],
      ),
    )
  }
  if (o.sill > 0)
    found.push(...block('lacquer-white', [o.at - o.width / 2 + 2, o.at + o.width / 2 - 2], [o.sill + 2, o.sill + 20], [depth, half + 16]))
  return found
}

/** A white plate, with a rocker for each switch, or the three holes and the switch of each socket. */
function plate(flat: Flat, f: Fitting): Reveal[] {
  const wall = wallOf(flat, f)!
  const { width, height } = plateOf(f)
  // A plate is flat, so on a bent wall it is made on a straight one that touches the bend there.
  const { along, length } = wallAxes(wall, f.at)
  const [x, y] = onWall(wall, f.at, 0)
  const ahead = (by: number): Point => [x + along[0] * by, y + along[1] * by]
  const block = blocks({ ...wall, bend: 0, start: ahead(-f.at), end: ahead(length - f.at) }, sideOf(f))
  const back = wall.thickness / 2 + hollow(wall, sideOf(f), width)
  const face = back + 9
  /** A box by its middle from the middle of the plate, its size, and how far it reaches from the wall. */
  const part = (finish: string, [u, y]: Point, [w, h]: Point, v: Range) =>
    block(finish, [f.at + u - w / 2, f.at + u + w / 2], [f.height + y - h / 2, f.height + y + h / 2], v)
  // Thin dark parts are gaps and holes. The one behind the plate is its edge, or it would not show on a white wall.
  const dark = (middle: Point, size: Point) => part('plastic-dark', middle, size, [face - 1, face + 0.3])
  const rocker = (middle: Point, [w, h]: Point) => [
    ...dark(middle, [w, h]),
    ...part('lacquer-white', middle, [w - 2, h - 2], [face - 1, face + 3]),
  ]
  const each = Array.from({ length: f.gangs }, (_, i) => i - (f.gangs - 1) / 2)
  return [
    // They start inside the wall, because the outside of a bend falls away behind their ends.
    // The edge is only cut off from the wall out, so that 1 mm of it shows round the plate.
    ...part('plastic-dark', [0, 0], [width + 2, height + 2], [back - 6, back + 2.5]),
    ...part('lacquer-white', [0, 0], [width, height], [back - 6, face]),
    ...each.flatMap((n) =>
      f.kind === 'switch'
        ? rocker([(n * 66) / f.gangs, 0], [66 / f.gangs, 66])
        : [
            ...dark([n * 60, 6], [4, 8]),
            ...dark([n * 60 - 11, -16], [7, 4]),
            ...dark([n * 60 + 11, -16], [7, 4]),
            ...rocker([n * 60, 28], [12, 18]),
          ],
    ),
  ]
}

/** Makes boxes on a wall: `u` along it, `y` up from the floor and `v` from its middle into the room, in mm. */
function blocks(wall: Wall, side: number) {
  const { along, toA } = wallAxes(wall)
  return (finish: string, u: Range, y: Range, v: Range): Reveal[] => {
    const at = (i: number, j: number, k: number): Vec => {
      const [x, z] = onWall(wall, u[i]!, v[k]! * side)
      return [metres(x), metres(y[j]!), metres(z)]
    }
    const out: Vec = [toA[0] * side, 0, toA[1] * side]
    const face = (corners: Reveal['corners'], normal: Vec): Reveal => ({ finish, corners, normal })
    // Edges facing the room are cut off a little, so that they catch the light.
    const cut = Math.min(2.5, (u[1] - u[0]) / 4, (y[1] - y[0]) / 4, (v[1] - v[0]) / 2)
    const front = (i: number, j: number, inset: number, back: number): Vec => {
      const [x, z] = onWall(wall, u[i]! + (i ? -inset : inset), (v[1] - back) * side)
      return [metres(x), metres(y[j]! + (j ? -inset : inset)), metres(z)]
    }
    const edge = (i: number, j: number, k: number, l: number, way: Vec): Reveal[] => [
      face([at(i, j, 0), front(i, j, 0, cut), front(k, l, 0, cut), at(k, l, 0)], way),
      face(
        [front(i, j, 0, cut), front(i, j, cut, 0), front(k, l, cut, 0), front(k, l, 0, cut)],
        way.map((c, n) => (c + out[n]!) * Math.SQRT1_2) as Vec,
      ),
    ]
    return [
      face([front(0, 0, cut, 0), front(1, 0, cut, 0), front(1, 1, cut, 0), front(0, 1, cut, 0)], out),
      ...edge(0, 0, 0, 1, [-along[0], 0, -along[1]]),
      ...edge(1, 0, 1, 1, [along[0], 0, along[1]]),
      ...edge(0, 1, 1, 1, [0, 1, 0]),
      ...edge(0, 0, 1, 0, [0, -1, 0]),
    ]
  }
}
