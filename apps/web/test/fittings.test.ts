import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadData } from '../server/backup.ts'
import { describeDesign, describeEdit } from '../server/describe.ts'
import { applyChanges, Change } from '../src/model/changes.ts'
import { misplaced, pointOf } from '../src/model/fittings.ts'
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
      fitting('under-window', 'north', 'b', 3500),
    )
    expect(misplaced(wrong)).toEqual([
      'typo: there is no wall called nroth',
      'beyond: bath is 3400 mm long, so it cannot be at 5000',
      'outside: there is no room on side b of west at 700',
      'in-window: it is in the opening living-window',
      'too-high: it is above the top of north',
      'under-window: there is another one with this ID',
    ])
    expect(() => loaded(wrong)).toThrow('typo: there is no wall called nroth')
  })
})

describe('the plate of a double socket', () => {
  it('shows 1 mm of dark edge where it meets the wall, and has its holes and switches in front', () => {
    const f = sampleFlat.fittings.find((f) => f.id === 'tv-sockets')!
    const mm = (metres: number) => Math.round(metres * 10_000) / 10
    // Its wall runs down the plan, with this face at x = 6000. Each corner is given by how far it is out of the wall, and across and up from the middle.
    const parts = trims({ ...sampleFlat, rooms: [], openings: [], fittings: [f] }, sampleDesign).map(({ finish, corners }) => ({
      finish,
      corners: corners.map(([x, y, z]) => [6000 - mm(x), Math.abs(mm(z) - f.at), Math.abs(mm(y) - f.height)] as const),
    }))
    const of = (finish: string) => parts.filter((p) => p.finish === finish).map((p) => p.corners)
    const fronts = (finish: string) =>
      of(finish).flatMap((c) => (c.every(([out]) => out === c[0]![0]) ? [Number(c[0]![0].toFixed(1))] : []))
    expect(fronts('plastic-dark')).toEqual([1, ...Array(8).fill(9.3)])
    expect(fronts('lacquer-white')).toEqual([9, 12, 12])
    const white = of('lacquer-white').flat()
    expect([1, 2].map((i) => Math.max(...white.map((c) => c[i]!)))).toEqual([73, 43])
    const atWall = of('plastic-dark')
      .flat()
      .filter(([out]) => out === 0)
    expect(new Set(atWall.map(([, across, up]) => `${across} ${up}`))).toEqual(new Set(['74 44']))
  })
})

describe('a fitting on a wall that a design curves', () => {
  const flat = withFittings(
    curveFlat,
    fitting('on-bend', 'kitchen-west', 'b', 900),
    fitting('behind-bend', 'kitchen-west', 'a', 2000),
    fitting('by-corner', 'bed-south', 'b', 100, { kind: 'switch' }),
    fitting('past-corner', 'bed-south', 'b', 900),
  )
  const now = shaped(flat, curveDesign)

  it('stays where it is on the plan if its part of the wall is still straight', () => {
    expect(now.fittings.map((f) => f.id)).toEqual(['past-corner'])
    // The rounded corner cuts its wall short, so it is nearer to the start of it.
    expect(now.fittings[0]!.at).toBeLessThan(900)
    expect(pointOf(now, now.fittings[0]!)).toEqual([expect.closeTo(6000), expect.closeTo(3100)])
  })

  it('has to move if its wall is bent, on either side and however little, or if a rounded corner takes its place', () => {
    const straight = { ...curveDesign, bends: {}, corners: [] }
    const bent = applyChanges(straight, flat, items, [Change.parse({ do: 'bend', wall: 'kitchen-west', into: 'living', by: 40 })])
    const round = applyChanges(straight, flat, items, [Change.parse({ do: 'corner', room: 'living', at: [5000, 3100], radius: 250 })])
    expect(describeEdit(straight, bent, flat, items).displacedFittings).toEqual(['on-bend', 'behind-bend'])
    expect(describeEdit(straight, round, flat, items).displacedFittings).toEqual(['by-corner'])
    expect(describeEdit(bent, straight, flat, items).displacedFittings).toEqual([])
  })

  it('is still given to Claude, with where it was', () => {
    const read = describeDesign(curveDesign, flat, items, 'living').fittings
    expect(read).toEqual([
      expect.objectContaining({ id: 'past-corner', position: [6000, 3100] }),
      expect.objectContaining({ id: 'on-bend', room: 'living', position: [6500, 4000], gone: true }),
      expect.objectContaining({ id: 'by-corner', kind: 'switch', room: 'living', position: [5200, 3100], gone: true }),
    ])
    expect(read![0]).not.toHaveProperty('gone')
  })
})
