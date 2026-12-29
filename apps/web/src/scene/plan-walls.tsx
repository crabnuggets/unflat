import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide } from 'three'
import { sideOf, wallOf } from '../model/fittings.ts'
import { metres, onWall, strips, wallAxes } from '../model/geometry.ts'
import { doorSweep } from '../model/layout.ts'
import type { Fitting, Flat, Point, Wall } from '../model/schema.ts'

const LIFT = 0.004

/**
 * Inks the walls in the plan view, with gaps for doors, glass for windows and the arc each door swings through.
 * Sockets and switches are marked over the furniture, because what matters is which piece is in front of one.
 */
export function PlanWalls({ flat }: { flat: Flat }) {
  const { solid, glass, swings, marks } = useMemo(() => {
    const top = metres(flat.ceilingHeight) + LIFT
    const quads = { solid: [] as number[], glass: [] as number[] }
    const quad = (to: number[], wall: Wall, u0: number, u1: number, half: number, y: number) => {
      for (const shape of strips(wall, u0, u1, half)) {
        const [a, b, c, d] = shape.map(([x, z]) => [metres(x), y, metres(z)]) as [number[], number[], number[], number[]]
        to.push(...a, ...c, ...b, ...a, ...d, ...c)
      }
    }
    for (const wall of flat.walls) {
      const half = wall.thickness / 2
      const y = wall.height === undefined ? top : metres(wall.height) + LIFT
      let from = 0
      const openings = flat.openings.filter((o) => o.wall === wall.id).sort((a, b) => a.at - b.at)
      for (const o of openings) {
        const [a, b] = [o.at - o.width / 2, o.at + o.width / 2]
        quad(quads.solid, wall, from, a, half, y)
        if (o.kind === 'window') {
          for (const v of [-1, 1]) {
            // Two thin lines for the faces of the window, and one for the glass.
            const edge = wallLine(wall, v * (half - 8))
            quad(quads.solid, edge, a, b, 8, y)
          }
          quad(quads.glass, wall, a, b, 14, y)
        }
        from = b
      }
      quad(quads.solid, wall, from, wallAxes(wall).length, half, y)
    }
    const lines: number[] = []
    for (const o of flat.openings) {
      const sweep = doorSweep(flat, o)
      sweep?.forEach((p, i) => {
        const q = sweep[(i + 1) % sweep.length]!
        lines.push(metres(p[0]), top, metres(p[1]), metres(q[0]), top, metres(q[1]))
      })
    }
    const marks = flat.fittings.flatMap((f) => mark(flat, f)).flatMap(([x, z]) => [metres(x), top + LIFT, metres(z)])
    return { solid: geometry(quads.solid), glass: geometry(quads.glass), swings: geometry(lines), marks: geometry(marks) }
  }, [flat])
  useEffect(() => () => [solid, glass, swings, marks].forEach((g) => g.dispose()), [solid, glass, swings, marks])

  return (
    <>
      <mesh geometry={solid} raycast={() => null}>
        <meshBasicMaterial color="#56646a" side={DoubleSide} toneMapped={false} />
      </mesh>
      <mesh geometry={glass} raycast={() => null}>
        <meshBasicMaterial color="#6f9db3" side={DoubleSide} toneMapped={false} />
      </mesh>
      <lineSegments geometry={swings} raycast={() => null}>
        <lineBasicMaterial color="#7c898d" toneMapped={false} />
      </lineSegments>
      {flat.fittings.length > 0 && (
        <mesh geometry={marks} raycast={() => null}>
          <meshBasicMaterial color="#b4551f" side={DoubleSide} toneMapped={false} />
        </mesh>
      )}
    </>
  )
}

/**
 * The mark of a fitting, as triangles on the plan. As on an electrician's drawing, a socket is a half disc against
 * the wall and a switch is a dot on a stem, one for each on the plate. Real plates would be too small to see.
 */
function mark(flat: Flat, f: Fitting): Point[] {
  const wall = wallOf(flat, f)!
  const face = wall.thickness / 2
  const at = (u: number, v: number) => onWall(wall, f.at + u, sideOf(f) * (face + v))
  const fan = (u: number, v: number, radius: number, turn: number) =>
    Array.from({ length: 16 }, (_, i) => [i, i + 1].map((n) => (n / 16) * turn)).flatMap(([a, b]) => [
      at(u, v),
      at(u + radius * Math.cos(a!), v + radius * Math.sin(a!)),
      at(u + radius * Math.cos(b!), v + radius * Math.sin(b!)),
    ])
  return Array.from({ length: f.gangs }, (_, i) => i - (f.gangs - 1) / 2).flatMap((n) => {
    if (f.kind === 'socket') return fan(n * 150, 0, 70, Math.PI)
    const u = n * 90
    return [at(u - 8, 0), at(u + 8, 0), at(u + 8, 130), at(u - 8, 0), at(u + 8, 130), at(u - 8, 130), ...fan(u, 130, 38, Math.PI * 2)]
  })
}

/** The same wall moved sideways. */
function wallLine(wall: Wall, by: number): Wall {
  const { length } = wallAxes(wall)
  const [start, end]: Point[] = [onWall(wall, 0, by), onWall(wall, length, by)]
  return { ...wall, start: start!, end: end! }
}

function geometry(points: number[]) {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  return g
}
