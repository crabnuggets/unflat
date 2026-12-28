import { metres, onWall, wallAxes } from '../model/geometry.ts'
import { roomAt } from '../model/layout.ts'
import type { Design, Flat, Point, Wall } from '../model/schema.ts'

type Vec = [number, number, number]

/** A rectangle covering a wall's end or the inside edge of an opening. Metres, corners in order. */
export interface Reveal {
  finish: string
  corners: [Vec, Vec, Vec, Vec]
  normal: Vec
}

/** Far enough off the wall not to flicker against it, too little to see. */
const LIFT = 1.5

/**
 * Pascal paints wall ends and opening edges with a plain material that indoor daylight does not
 * reach, so they show black. These rectangles cover them in the paint of the room they face.
 */
export function reveals(flat: Flat, design: Design): Reveal[] {
  const found: Reveal[] = []
  const paint = (room: string | undefined) => design.rooms[room ?? '']?.walls ?? 'wall-white'

  for (const wall of flat.walls) {
    const { length, along } = wallAxes(wall)
    const half = wall.thickness / 2
    const top = wall.height ?? flat.ceilingHeight
    const at = (u: number, v: number, y: number): Vec => {
      const [x, z] = onWall(wall, u, v)
      return [metres(x), metres(y), metres(z)]
    }
    const roomBeside = (u: number, side: number) => roomAt(flat, onWall(wall, u, side * (half + 40)))?.id
    const flatNormal = (way: number): Vec => [along[0] * way, 0, along[1] * way]

    for (const [u, way] of [[-LIFT, -1], [length + LIFT, 1]] as const) {
      const face = [-half * 0.9, 0, half * 0.9].map((v) => onWall(wall, u + way * 5, v))
      if (face.every((p) => insideAnother(flat, wall, p))) continue
      const facing = roomAt(flat, onWall(wall, u + way * 60, 0))?.id
      found.push({
        finish: paint(facing ?? roomBeside(u - way * 60, 1) ?? roomBeside(u - way * 60, -1)),
        corners: [at(u, -half, 0), at(u, half, 0), at(u, half, top), at(u, -half, top)],
        normal: flatNormal(way),
      })
    }

    if (wall.height !== undefined)
      found.push({
        finish: 'wall-white',
        corners: [at(0, -half, top + LIFT), at(length, -half, top + LIFT), at(length, half, top + LIFT), at(0, half, top + LIFT)],
        normal: [0, 1, 0],
      })

    for (const o of flat.openings) {
      if (o.wall !== wall.id) continue
      const [u0, u1] = [o.at - o.width / 2 + LIFT, o.at + o.width / 2 - LIFT]
      const [low, high] = [o.sill === 0 ? 0 : o.sill + LIFT, o.sill + o.height - LIFT]
      for (const side of [1, -1]) {
        // Tiles stop at the opening's edge, so its inside is painted.
        const own = paint(roomBeside(o.at, side) ?? roomBeside(o.at, -side))
        const finish = own.startsWith('wall-tile') ? 'wall-white' : own
        const [near, far] = [0, side * half]
        found.push(
          { finish, corners: [at(u0, near, low), at(u0, far, low), at(u0, far, high), at(u0, near, high)], normal: flatNormal(1) },
          { finish, corners: [at(u1, near, low), at(u1, far, low), at(u1, far, high), at(u1, near, high)], normal: flatNormal(-1) },
          { finish, corners: [at(u0, near, high), at(u1, near, high), at(u1, far, high), at(u0, far, high)], normal: [0, -1, 0] },
        )
        if (o.sill > 0)
          found.push({
            finish,
            corners: [at(u0, near, low), at(u1, near, low), at(u1, far, low), at(u0, far, low)],
            normal: [0, 1, 0],
          })
      }
    }
  }
  return found
}

function insideAnother(flat: Flat, own: Wall, point: Point) {
  return flat.walls.some((wall) => {
    if (wall === own || (wall.height ?? flat.ceilingHeight) < (own.height ?? flat.ceilingHeight)) return false
    const { length, along, toA } = wallAxes(wall)
    const from = [point[0] - wall.start[0], point[1] - wall.start[1]] as const
    const u = from[0] * along[0] + from[1] * along[1]
    const v = from[0] * toA[0] + from[1] * toA[1]
    return u > 0 && u < length && Math.abs(v) < wall.thickness / 2
  })
}

/** Reveals of one finish as triangles, wound so each faces along its normal. */
export function triangles(list: Reveal[]) {
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  for (const { corners, normal: n } of list) {
    const [a, b, c] = corners
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const
    const f = [c[0] - b[0], c[1] - b[1], c[2] - b[2]] as const
    const facing =
      (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2]
    const order = facing > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
    for (const i of order) {
      const p = corners[i]!
      position.push(...p)
      normal.push(...n)
      uv.push(...(Math.abs(n[1]) > 0.5 ? [p[0], p[2]] : [p[0] + p[2], p[1]]))
    }
  }
  return { position: new Float32Array(position), normal: new Float32Array(normal), uv: new Float32Array(uv) }
}
