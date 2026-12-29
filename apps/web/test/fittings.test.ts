import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadData } from '../server/backup.ts'
import { describeDesign, describeEdit } from '../server/describe.ts'
import { applyChanges, Change } from '../src/model/changes.ts'
import { misplaced, pointOf } from '../src/model/fittings.ts'
import { distanceToEdge, toWall } from '../src/model/geometry.ts'
import { Fitting, type Flat } from '../src/model/schema.ts'
import { shaped } from '../src/model/shaped.ts'
import { trims } from '../src/scene/trim.ts'
import { curveDesign, curveFlat, items, sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

const fitting = (id: string, wall: string, side: 'a' | 'b', at: number, rest: Partial<Fitting> = {}) =>
  Fitting.parse({ id, wall, side, kind: 'socket', at, height: 300, ...rest })
const withFittings = (flat: Flat, ...fittings: Fitting[]) => ({ ...flat, fittings })
const { fittings: _, ...unrecorded } = sampleFlat

/** Loads a flat as `pnpm load` does, and gives back what was stored. */
function loaded(flat: object) {
  const storage = temporaryStorage()
  const folder = mkdtempSync(join(tmpdir(), 'unflat-load-'))
  try {
    writeFileSync(join(folder, 'flat.json'), JSON.stringify(flat))
    loadData(storage, dirname(storage.models), join(folder, 'flat.json'), false)
  } finally {
    rmSync(folder, { recursive: true })
  }
  return storage.flats()[0]!
}

describe('a flat with no sockets or switches recorded', () => {
  it('still loads, draws none, and does not say that there are none', () => {
    const flat = loaded(unrecorded)
    expect(flat.fittings).toEqual([])
    expect(describeDesign(sampleDesign, flat, items)).toHaveProperty('fittings', undefined)
    // Everything else is drawn as it is in a flat that has them.
    const parts = trims(sampleFlat, sampleDesign)
    expect(parts.slice(0, trims(flat, sampleDesign).length)).toEqual(trims(flat, sampleDesign))
  })
})

describe('loading fittings', () => {
  it('keeps the ones that are on a wall', () => {
    expect(loaded(sampleFlat).fittings).toEqual(sampleFlat.fittings)
  })

  it('refuses the flat if one is not, and says which and why', () => {
    const wrong = withFittings(
      sampleFlat,
      fitting('typo', 'nroth', 'a', 500),
      fitting('beyond', 'bath', 'a', 5000),
      fitting('outside', 'west', 'b', 700),
      fitting('in-window', 'north', 'b', 3000, { height: 1200 }),
      fitting('under-window', 'north', 'b', 3000),
      fitting('too-high', 'north', 'b', 500, { height: 2700 }),
    )
    expect(misplaced(wrong)).toEqual([
      'typo: there is no wall called nroth',
      'beyond: bath is 3400 mm long, so it cannot be at 5000',
      'outside: there is no room on side b of west at 700',
      'in-window: it is in the opening living-window',
      'too-high: it is above the top of north',
    ])
    expect(() => loaded(wrong)).toThrow('typo: there is no wall called nroth')
  })
})

describe('a fitting on a wall that a design curves', () => {
  const flat = withFittings(
    curveFlat,
    fitting('on-bend', 'kitchen-west', 'b', 900),
    fitting('by-corner', 'bed-south', 'b', 100, { kind: 'switch' }),
    fitting('past-corner', 'bed-south', 'b', 900),
  )
  const now = shaped(flat, curveDesign)
  const find = (id: string) => now.fittings.find((f) => f.id === id)!

  it('goes straight across with a bent wall, onto its face', () => {
    const [x, y] = pointOf(now, find('on-bend'))
    // The wall bends towards the living room, which is on its side `b`, to the left.
    expect(x).toBeLessThan(6500 - 250)
    expect(y).toBeCloseTo(4000, -2)
    const living = now.rooms.find((r) => r.id === 'living')!.polygon
    expect(Math.min(...living.map((p, i) => distanceToEdge([x, y], p, living[(i + 1) % living.length]!)))).toBeLessThan(2)
  })

  it('has its plate flat against the bend', () => {
    const wall = now.walls.find((w) => w.id === 'kitchen-west')!
    const plate = trims({ ...now, rooms: [], openings: [], fittings: [find('on-bend')] }, curveDesign)
    const off = plate.flatMap((r) => r.corners.map(([x, , z]) => -toWall(wall, [x * 1000, z * 1000])[1] - wall.thickness / 2))
    expect(Math.min(...off)).toBeCloseTo(-1)
    expect(Math.max(...off)).toBeLessThan(12.5)
  })

  it('stays where it is when its wall is cut short at the other side of it', () => {
    const [x, y] = pointOf(now, find('past-corner'))
    expect([x, y]).toEqual([expect.closeTo(6000), expect.closeTo(3100)])
  })

  it('is left out where a rounded corner takes its place, and Claude is told', () => {
    expect(now.fittings.map((f) => f.id)).toEqual(['on-bend', 'past-corner'])
    const read = describeDesign(curveDesign, flat, items, 'living').fittings
    expect(read).toContainEqual(
      expect.objectContaining({ id: 'by-corner', kind: 'switch', room: 'living', position: [5200, 3100], gone: true }),
    )
    const straight = { ...curveDesign, corners: [] }
    const round = applyChanges(straight, flat, items, [Change.parse({ do: 'corner', room: 'living', at: [5000, 3100], radius: 250 })])
    expect(describeEdit(straight, round, flat, items).displacedFittings).toEqual(['by-corner'])
    expect(describeEdit(round, straight, flat, items).displacedFittings).toEqual([])
  })
})
