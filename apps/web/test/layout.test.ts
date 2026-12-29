import { describe, expect, it } from 'vitest'
import { bounds } from '../src/model/geometry.ts'
import { clearances, footprint, place, problems, settle } from '../src/model/layout.ts'
import type { Design, Spot } from '../src/model/schema.ts'
import { designOf, items, sampleDesign, sampleFlat, spot } from './fixtures.ts'

const textsFor = (s: Spot, design: Design) => problems(s, sampleFlat, design, items).map((p) => p.text)

describe('problems', () => {
  it('finds none in the sample design', () => {
    expect(sampleDesign.spots.flatMap((s) => textsFor(s, sampleDesign))).toEqual([])
  })

  it('says how far a piece goes into the wall', () => {
    const sofa = spot('sofa', 'sofa-linen-oak', [430, 1900], { rotation: 270 })
    expect(textsFor(sofa, designOf(sofa))).toEqual(['30 mm into the wall'])
  })

  it('names the piece it runs into', () => {
    const sofa = spot('sofa', 'sofa-linen-oak', [3000, 1500])
    const table = spot('table', 'coffee-oak-round', [3000, 2300], { name: 'Coffee table' })
    expect(textsFor(sofa, designOf(sofa, table))).toEqual(['60 mm into Coffee table'])
  })

  it('lets chairs tuck under a table, and rugs lie under anything', () => {
    const table = spot('table', 'dining-oak-rect', [3000, 2500])
    const chair = spot('chair', 'chair-papercord', [3000, 2100])
    const rug = spot('rug', 'rug-wool-cream', [3000, 2500])
    const design = designOf(table, chair, rug)
    expect(design.spots.flatMap((s) => textsFor(s, design))).toEqual([])
  })

  it('compares heights, so a shelf can hang over a sofa', () => {
    const sofa = spot('sofa', 'sofa-linen-oak', [3000, 465])
    const shelf = spot('shelf', 'shelf-wall', [3000, 0], { elevation: 1500 })
    expect(textsFor(shelf, designOf(sofa, shelf))).toEqual([])
    const low = { ...shelf, elevation: 600 }
    expect(textsFor(low, designOf(sofa, low))[0]).toMatch(/into sofa/)
  })

  it('keeps the way a door opens clear', () => {
    const table = spot('table', 'coffee-oak-round', [6600, 2500])
    expect(textsFor(table, designOf(table))).toEqual(['Stops the bedroom door opening fully'])
  })
})

describe('settle', () => {
  it('puts a piece flush against a close wall', () => {
    const sofa = spot('sofa', 'sofa-linen-oak', [2000, 1900], { rotation: 270 })
    const { position } = settle(sofa, [502, 1903], sampleFlat, designOf(sofa), items)
    expect(bounds(footprint({ ...sofa, position }, items.get('sofa-linen-oak')!)).left).toBeCloseTo(0)
    expect(position[1]).toBe(1900)
  })

  it('turns a wall piece to face into the room', () => {
    const shelf = spot('shelf', 'shelf-wall', [3000, 0], { elevation: 1500 })
    expect(settle(shelf, [80, 2500], sampleFlat, designOf(shelf), items)).toEqual({ position: [0, 2500], rotation: 270 })
  })
})

describe('place', () => {
  it('carries along what stands on a piece, turning with it', () => {
    const table = spot('table', 'bedside-oak-drawer', [3000, 2000])
    const lamp = spot('lamp', 'lamp-table', [3100, 2000], { on: 'table' })
    const moved = place(designOf(table, lamp), 'table', { position: [1000, 1000], rotation: 90 })
    expect(moved.spots.map((s) => [s.position, s.rotation])).toEqual([
      [[1000, 1000], 90],
      [[1000, 1100], 90],
    ])
  })
})

describe('clearances', () => {
  it('measures to the nearest thing on each side', () => {
    const sofa = spot('sofa', 'sofa-linen-oak', [1500, 465])
    const table = spot('table', 'coffee-oak-round', [1500, 1800])
    const distances = clearances(sofa, sampleFlat, designOf(sofa, table), items).map((c) => Math.round(c.distance))
    expect(distances.sort((a, b) => a - b)).toEqual([5, 400, 475, 3400])
  })
})
