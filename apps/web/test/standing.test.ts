import { describe, expect, it } from 'vitest'
import { bounds, contains, overlap } from '../src/model/geometry.ts'
import { footprint, itemOf } from '../src/model/layout.ts'
import { indoors, standingPlace } from '../src/model/standing.ts'
import { items, sampleDesign, sampleFlat } from './fixtures.ts'

describe('standingPlace', () => {
  it.each(sampleFlat.rooms.map((r) => [r.id, r] as const))('is on clear floor in the %s', (id, room) => {
    const { from } = standingPlace(sampleFlat, sampleDesign, items, id)
    expect(contains(room.polygon, from)).toBe(true)
    const body = bounds([
      [from[0] - 200, from[1] - 200],
      [from[0] + 200, from[1] + 200],
    ])
    const square: [number, number][] = [
      [body.left, body.top],
      [body.right, body.top],
      [body.right, body.bottom],
      [body.left, body.bottom],
    ]
    for (const s of sampleDesign.spots) {
      const item = itemOf(s, items)!
      if (item.mount === 'floor' && item.size[2] > 80) expect(overlap(square, footprint(s, item))).toBeLessThanOrEqual(0)
    }
  })

  it('looks at the window from the other side of the room', () => {
    const { from, towards } = standingPlace(sampleFlat, sampleDesign, items, 'living')
    expect(towards).toEqual([2800, -100])
    expect(from[1]).toBeGreaterThan(2000)
  })
})

it('counts doorways as indoors, but not the far side of the front door', () => {
  expect(indoors(sampleFlat, [6050, 2850])).toBe(true)
  expect(indoors(sampleFlat, [5200, 6200])).toBe(false)
})
