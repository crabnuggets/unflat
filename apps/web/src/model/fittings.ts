import { onWall, wallAxes } from './geometry.ts'
import { roomAt } from './layout.ts'
import type { Fitting, Flat, Point } from './schema.ts'

/** 1 on side `a` of a wall and -1 on side `b`, as in `onWall`. */
export const sideOf = (f: Fitting) => (f.side === 'a' ? 1 : -1)

export const wallOf = (flat: Flat, f: Fitting) => flat.walls.find((w) => w.id === f.wall)

/** The size of its plate. Switches share one plate, and each socket after the first makes it wider. */
export const plateOf = (f: Fitting) => ({ width: f.kind === 'socket' ? 26 + 60 * f.gangs : 86, height: 86 })

/** The middle of the back of its plate, on the face of the wall. */
export function pointOf(flat: Flat, f: Fitting): Point {
  const wall = wallOf(flat, f)!
  return onWall(wall, f.at, (sideOf(f) * wall.thickness) / 2)
}

/** The room it is in, or undefined if there is no wall there or no room in front of it. */
export function fittingRoom(flat: Flat, f: Fitting) {
  const wall = wallOf(flat, f)
  if (!wall || f.at < 0 || f.at > wallAxes(wall).length) return undefined
  return roomAt(flat, onWall(wall, f.at, sideOf(f) * (wall.thickness / 2 + 60)))
}

/** Why fittings cannot be where a flat says they are, for whoever measured them or wrote them down. */
export function misplaced(flat: Flat): string[] {
  return flat.fittings.flatMap((f) => {
    const wall = wallOf(flat, f)
    const wrong = (why: string) => [`${f.id}: ${why}`]
    if (flat.fittings.find((g) => g.id === f.id) !== f) return wrong('there is another one with this ID')
    if (!wall) return wrong(`there is no wall called ${f.wall}`)
    const { length } = wallAxes(wall)
    if (f.at < 0 || f.at > length) return wrong(`${f.wall} is ${Math.round(length)} mm long, so it cannot be at ${f.at}`)
    if (f.height > (wall.height ?? flat.ceilingHeight)) return wrong(`it is above the top of ${f.wall}`)
    const hole = flat.openings.find(
      (o) => o.wall === f.wall && Math.abs(f.at - o.at) < o.width / 2 && f.height > o.sill && f.height < o.sill + o.height,
    )
    if (hole) return wrong(`it is in the opening ${hole.id}`)
    return fittingRoom(flat, f) ? [] : wrong(`there is no room on side ${f.side} of ${f.wall} at ${f.at}`)
  })
}

/** The fittings on a wall that is bent, or where a rounded corner takes its place. They have to move, and only the user can say where to. */
export const displaced = (before: Flat, after: Flat) => before.fittings.filter((f) => !after.fittings.some((g) => g.id === f.id))
