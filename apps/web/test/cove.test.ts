import { describe, expect, it } from 'vitest'
import { coveProblems, coveRadius, coveReach, coveSurface, largestCove } from '../src/model/cove.ts'
import { distanceToEdge } from '../src/model/geometry.ts'
import { problems } from '../src/model/layout.ts'
import { Flat, type Point } from '../src/model/schema.ts'
import { shaped } from '../src/model/shaped.ts'
import { curveDesign, curveFlat, items, sampleFlat, spot } from './fixtures.ts'

const flat = shaped(curveFlat, curveDesign)
const roomOf = (f: Flat, id: string) => f.rooms.find((r) => r.id === id)!

/** The corners of a cove's triangles, as [plan x, height, plan y]. */
const cornersOf = (f: Flat, id: string, radius: number) => {
  const { position, normal, uv } = coveSurface(f, roomOf(f, id), radius)
  expect([...position, ...normal, ...uv].every(Number.isFinite)).toBe(true)
  expect(uv.length / 2).toBe(position.length / 3)
  return Array.from({ length: position.length / 3 }, (_, i) => position.slice(i * 3, i * 3 + 3) as [number, number, number])
}

describe('a cove', () => {
  it.each(['living', 'bedroom', 'kitchen'])('curves from the walls of the %s to its ceiling', (id) => {
    const radius = curveDesign.coves[id]!
    const { polygon } = roomOf(flat, id)
    const toWall = (p: Point) => Math.min(...polygon.map((q, i) => distanceToEdge(p, q, polygon[(i + 1) % polygon.length]!)))
    for (const [x, height, y] of cornersOf(flat, id, radius)) {
      const up = height - (2600 - radius)
      const out = radius - Math.sqrt(Math.max(0, radius ** 2 - up ** 2))
      expect(up).toBeGreaterThan(-0.01)
      // Farther from the wall only where the inside of a rounded corner is tighter than the cove.
      expect(toWall([x, y])).toBeGreaterThan(out - 1)
    }
    const top = cornersOf(flat, id, radius).filter(([, height]) => height > 2599.99)
    expect(Math.min(...top.map(([x, , y]) => toWall([x, y])))).toBeCloseTo(radius, -1)
  })

  it('faces into the room', () => {
    const { position, normal } = coveSurface(flat, roomOf(flat, 'living'), 300)
    for (let i = 0; i < position.length; i += 9) {
      const p = (k: number) => position.slice(i + k * 3, i + k * 3 + 3) as [number, number, number]
      const [a, b, c] = [p(0), p(1), p(2)]
      const [e, f] = [b.map((v, k) => v - a[k]!), c.map((v, k) => v - a[k]!)] as [number[], number[]]
      const way = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!]
      if (Math.hypot(...way) < 1) continue
      expect(way[0]! * normal[i]! + way[1]! * normal[i + 1]! + way[2]! * normal[i + 2]!).toBeGreaterThan(0)
    }
  })

  it('stops where a room is open to the next', () => {
    // The living room without the wall to the kitchen.
    const open = Flat.parse({ ...curveFlat, walls: curveFlat.walls.filter((w) => w.id !== 'kitchen-west') })
    const living = cornersOf(open, 'living', 300)
    expect(living.some(([x, , y]) => x > 6250 && x < 6450 && y > 3500 && y < 5600)).toBe(false)
    expect(living.some(([x, , y]) => x > 6450 && y < 3500)).toBe(true)
  })

  it('does not run along a low wall', () => {
    const low = Flat.parse({ ...curveFlat, walls: curveFlat.walls.map((w) => (w.id === 'kitchen-west' ? { ...w, height: 1000 } : w)) })
    expect(cornersOf(low, 'living', 300).some(([x, , y]) => x > 6250 && x < 6450 && y > 3500 && y < 5600)).toBe(false)
  })
})

describe('the size of a cove', () => {
  it('has a limit that leaves the sides of a narrow room apart', () => {
    const narrow = Flat.parse({
      ...sampleFlat,
      rooms: sampleFlat.rooms.map((r) =>
        r.id === 'bath'
          ? {
              ...r,
              polygon: [
                [6100, 3500],
                [9500, 3500],
                [9500, 4300],
                [6100, 4300],
              ],
            }
          : r,
      ),
      walls: [...sampleFlat.walls, { id: 'bath-south', start: [6100, 4350], end: [9500, 4350], thickness: 100 }],
    })
    expect(largestCove(narrow, roomOf(narrow, 'bath'))).toBeLessThanOrEqual(400)
    expect(largestCove(narrow, roomOf(narrow, 'bath'))).toBeGreaterThan(350)
    expect(largestCove(narrow, roomOf(narrow, 'living'))).toBe(600)
  })

  it('shrinks to what still fits, and says so', () => {
    const design = { ...curveDesign, coves: { living: 2000 } }
    expect(coveRadius(flat, design, roomOf(flat, 'living'))).toBe(largestCove(flat, roomOf(flat, 'living')))
    expect(coveProblems(flat, design, roomOf(flat, 'living'))[0]).toMatch(/^Only \d+ mm fits in this room now$/)
  })

  it('says how much of a window it covers', () => {
    expect(coveProblems(flat, curveDesign, roomOf(flat, 'living'))).toEqual([
      'Covers the top 100 mm of a window. Up to 200 mm stays clear of it',
    ])
    expect(coveProblems(flat, curveDesign, roomOf(flat, 'bedroom'))).toEqual([])
  })
})

describe('furniture under a cove', () => {
  const tall = new Map([
    ...items,
    ['tall', { ...items.get('vanity-oak-600')!, id: 'tall', size: [600, 600, 2500] as [number, number, number] }],
  ])
  const cabinet = { ...spot('tall', 'vanity-oak-600', [4000, 300]), candidates: ['tall'], selected: 'tall' }
  const textsAt = (y: number) => problems({ ...cabinet, position: [4000, y] }, flat, { ...curveDesign, spots: [] }, tall).map((p) => p.text)

  it('cannot stand flush when it is too tall', () => {
    // A 300 mm cove is 76 mm deep at 2500 mm.
    expect(coveReach(flat, curveDesign, 2300)).toEqual([])
    expect(textsAt(300)).toEqual(['76 mm into the cove'])
    expect(textsAt(380)).toEqual([])
  })
})
