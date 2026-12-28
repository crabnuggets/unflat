import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide } from 'three'
import { metres, onWall, wallAxes } from '../model/geometry.ts'
import { doorSweep } from '../model/layout.ts'
import type { Flat, Point, Wall } from '../model/schema.ts'

const LIFT = 0.004

/** Inks the walls in the plan view, with gaps for doors, glass for windows and the arc each door swings through. */
export function PlanWalls({ flat }: { flat: Flat }) {
  const { solid, glass, swings } = useMemo(() => {
    const top = metres(flat.ceilingHeight) + LIFT
    const quads = { solid: [] as number[], glass: [] as number[] }
    const quad = (to: number[], wall: Wall, u0: number, u1: number, half: number, y: number) => {
      const at = (u: number, v: number) => {
        const [x, z] = onWall(wall, u, v)
        return [metres(x), y, metres(z)]
      }
      const [a, b, c, d] = [at(u0, -half), at(u1, -half), at(u1, half), at(u0, half)]
      to.push(...a, ...c, ...b, ...a, ...d, ...c)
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
    return { solid: geometry(quads.solid), glass: geometry(quads.glass), swings: geometry(lines) }
  }, [flat])
  useEffect(() => () => [solid, glass, swings].forEach((g) => g.dispose()), [solid, glass, swings])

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
    </>
  )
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
