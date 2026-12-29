import { describe, expect, it } from 'vitest'
import { area, circleOf, contains, distanceToEdge, onWall, strips, wallAxes } from '../src/model/geometry.ts'
import { Flat, type Point } from '../src/model/schema.ts'
import { bendable, cornerKey, roundable, shapeOf, shaped } from '../src/model/shaped.ts'
import { curveDesign, curveFlat, sampleDesign, sampleFlat } from './fixtures.ts'

const none = { bends: {}, corners: [] }
const wallOf = (flat: Flat, id: string) => flat.walls.find((w) => w.id === id)!
const roomOf = (flat: Flat, id: string) => flat.rooms.find((r) => r.id === id)!
const bend = (by: number, flat = curveFlat, id = 'kitchen-west') => shapeOf(flat, { ...none, bends: { [id]: by } })
const round = (radius: number, flat = curveFlat) => shapeOf(flat, { ...none, corners: [{ room: 'living', at: [5000, 3100], radius }] })
/** The made-up flat with some of its parts changed. */
const changed = (change: (flat: Flat) => void) => {
  const flat = structuredClone(curveFlat)
  change(flat)
  return Flat.parse(flat)
}

it('leaves a flat without curves exactly as imported', () => {
  expect(shaped(sampleFlat, sampleDesign)).toBe(sampleFlat)
})

it('never changes the imported flat, and gives new walls', () => {
  const before = structuredClone(curveFlat)
  const now = shaped(curveFlat, curveDesign)
  expect(curveFlat).toEqual(before)
  expect(now.rooms[0]).not.toBe(curveFlat.rooms[0])
  expect(shaped(curveFlat, { ...curveDesign })).toBe(now)
})

describe('a bent wall', () => {
  const { flat, refused } = shapeOf(curveFlat, curveDesign)
  const wall = wallOf(flat, 'kitchen-west')

  it('is an arc through the middle that was asked for', () => {
    expect(refused.size).toBe(0)
    const { centre, radius } = circleOf(wall)
    // Worked out by hand from a 2900 mm wall and a 400 mm bend.
    expect(centre[0]).toBeCloseTo(8978.125, 3)
    expect(centre[1]).toBeCloseTo(4550, 3)
    expect(radius).toBeCloseTo(2828.125, 3)
    expect(onWall(wall, wallAxes(wall).length / 2, 0)[0]).toBeCloseTo(6150, 3)
  })

  it('takes floor from one room and gives it to the other', () => {
    const areas = Object.fromEntries(flat.rooms.map((r) => [r.id, area(r.polygon) / 1e6]))
    // From a separate Python model that uses true arcs.
    expect(areas.living).toBeCloseTo(33.571, 1)
    expect(areas.bedroom).toBeCloseTo(11.695, 3)
    expect(areas.kitchen).toBeCloseTo(7.738, 1)
    const all = (f: Flat) => f.rooms.reduce((sum, r) => sum + area(r.polygon), 0) / 1e6
    expect(Math.abs(all(flat) - all(curveFlat))).toBeLessThan(0.05)
  })

  it('ends inside the walls it runs into', () => {
    for (const [u, into] of [
      [0, 'bed-south'],
      [wallAxes(wall).length, 'south'],
    ] as const)
      for (const v of [-45, 45]) expect(contains(strips(wallOf(flat, into))[0]!, onWall(wall, u, v)), into).toBe(true)
  })

  it('cuts to fit a wall it makes a corner with', () => {
    // Without the south room, the bedroom is a box in the corner of the living room.
    const box = changed((f) => {
      f.walls = f.walls.filter((w) => w.id !== 'kitchen-west').map((w) => (w.id === 'bed-west' ? { ...w, end: [5050, 3000] as Point } : w))
      f.walls.find((w) => w.id === 'bed-south')!.start = [5000, 3050]
      f.openings = f.openings.filter((o) => o.id !== 'bed-door')
      f.rooms = [
        {
          ...f.rooms[0]!,
          polygon: [
            [0, 0],
            [5000, 0],
            [5000, 3100],
            [9000, 3100],
            [9000, 6000],
            [0, 6000],
          ],
        },
        f.rooms[1]!,
      ]
    })
    for (const by of [300, -300]) {
      const { flat, refused } = bend(by, box, 'bed-west')
      expect([...refused.values()]).toEqual([])
      const [bent, other] = [wallOf(flat, 'bed-west'), wallOf(flat, 'bed-south')]
      expect(bent.mitre?.end).toBeDefined()
      expect(other.mitre?.start).toBeDefined()
      expect(Math.hypot(bent.end[0] - other.start[0], bent.end[1] - other.start[1])).toBeLessThan(0.01)
      const gap = Math.min(...bent.mitre!.end!.flatMap((p) => other.mitre!.start!.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))
      expect(gap).toBeLessThan(0.01)
      // The door on the other wall stays where it is.
      const at = (f: Flat) => onWall(wallOf(f, 'bed-south'), f.openings.find((o) => o.id === 'kitchen-door')!.at, 0)
      expect(at(flat)[0]).toBeCloseTo(at(box)[0], 6)
    }
  })

  it.each([
    [10, 'It can be bent by 40 to 725 mm'],
    [900, 'It can be bent by 40 to 725 mm'],
  ])('cannot bend by %i', (by, reason) => {
    const { flat, refused } = bend(by)
    expect(refused.get('kitchen-west')).toBe(reason)
    expect(flat).toBe(curveFlat)
  })

  it('stays out of the way that a door opens', () => {
    const near = changed((f) => {
      f.openings.find((o) => o.id === 'kitchen-door')!.at = 2050
    })
    expect(bend(-400, near).refused.size).toBe(0)
    expect(bend(600, near).refused.get('kitchen-west')).toBe('The bedroom door would hit it')
  })
})

describe('bendable', () => {
  const reason = (id: string, flat = curveFlat) => {
    const found = bendable(flat, id)
    return typeof found === 'string' ? found : found.rooms
  }

  it('says which walls can bend, and why the others cannot', () => {
    expect(reason('kitchen-west')).toEqual(['kitchen', 'living'])
    expect(reason('north')).toBe('It is structural')
    expect(reason('bed-west')).toBe('It has a door or window')
    expect(reason('nowhere')).toBe('There is no wall called nowhere')
  })

  it('leaves alone a wall that another one meets, and a low one', () => {
    const met = changed((f) => {
      f.walls.push({ id: 'nib', start: [6600, 4500], end: [7000, 4500], thickness: 100, structural: false })
      const kitchen = f.rooms.find((r) => r.id === 'kitchen')!
      kitchen.polygon.push([6600, 4550], [7000, 4550], [7000, 4450], [6600, 4450])
    })
    expect(reason('kitchen-west', met)).toBe('Another wall meets it partway along')
    const low = changed((f) => {
      wallOf(f, 'kitchen-west').height = 1000
    })
    expect(reason('kitchen-west', low)).toBe('It does not reach the ceiling')
  })

  it('leaves alone a wall that is only part of a longer one, or partly outside', () => {
    const split = changed((f) => {
      wallOf(f, 'kitchen-west').end = [6550, 5000]
      f.walls.push({ id: 'pier', start: [6550, 5000], end: [6550, 6000], thickness: 100, structural: true })
    })
    expect(reason('kitchen-west', split)).toBe('One end runs on into another wall, or into a rounded corner')
    const ledge = changed((f) => {
      roomOf(f, 'kitchen').polygon = [
        [6600, 3100],
        [9000, 3100],
        [9000, 5000],
        [6600, 5000],
      ]
      f.rooms.push({
        id: 'ledge',
        name: 'Ledge',
        kind: 'ledge',
        polygon: [
          [6600, 5100],
          [9000, 5100],
          [9000, 6000],
          [6600, 6000],
        ],
      })
    })
    expect(reason('kitchen-west', ledge)).toBe('It is not between two rooms')
  })
})

describe('a rounded corner', () => {
  it('is offered where two light walls meet, from the outside', () => {
    expect(roundable(curveFlat, 'living')).toEqual([{ at: [5000, 3100], behind: 'bedroom', least: 110 }])
    expect(roundable(curveFlat, 'bedroom')).toEqual([])
  })

  it('has the radius asked for in the room, and the walls run into it', () => {
    const { flat } = round(250)
    const arc = flat.walls.at(-1)!
    expect(arc).toMatchObject({ start: [5050, 2850], end: [5250, 3050], thickness: 100, structural: false })
    expect(circleOf(arc).radius).toBeCloseTo(200)
    expect(wallOf(flat, 'bed-west').end).toEqual([5050, 2850])
    expect(wallOf(flat, 'bed-south').start).toEqual([5250, 3050])
    const onArc = roomOf(flat, 'living').polygon.filter(([x, y]) => x > 5000 && x < 5250 && y > 2850 && y < 3100)
    expect(onArc.length).toBeGreaterThan(10)
    for (const [x, y] of onArc) expect(Math.hypot(x - 5250, y - 2850)).toBeCloseTo(250, 1)
  })

  it('keeps a door where it is on the plan', () => {
    expect(round(250).flat.openings.find((o) => o.id === 'kitchen-door')!.at).toBe(2750)
  })

  it('goes round walls that are drawn a little different in thickness', () => {
    const uneven = changed((f) => {
      Object.assign(wallOf(f, 'bed-south'), { start: [5100, 3055], end: [9000, 3055], thickness: 90 })
      const bedroom = f.rooms.find((r) => r.id === 'bedroom')!
      bedroom.polygon = [
        [5100, 0],
        [9000, 0],
        [9000, 3010],
        [5100, 3010],
      ]
    })
    const { flat, refused } = round(250, uneven)
    expect([...refused.values()]).toEqual([])
    expect(flat.walls.at(-1)!.thickness).toBe(100)
    const { polygon } = roomOf(flat, 'living')
    for (const p of [
      [5000, 2850],
      [5250, 3100],
    ] as Point[])
      expect(Math.min(...polygon.map((q, i) => distanceToEdge(p, q, polygon[(i + 1) % polygon.length]!)))).toBeLessThan(0.01)
  })

  it('stays clear of the walls and doors of the room behind it', () => {
    const at = (radius: number, change: (flat: Flat) => void) =>
      round(radius, changed(change)).refused.get(cornerKey({ room: 'living', at: [5000, 3100] }))
    const closet = (f: Flat) => f.walls.push({ id: 'closet', start: [5500, 2600], end: [6500, 2600], thickness: 100, structural: false })
    expect(at(1000, closet)).toBeUndefined()
    expect(at(1400, closet)).toBe('It would run into another wall')
  })

  it.each([
    [100, 'Its radius can be 110 mm or more, to go round the wall'],
    [3500, 'That is too large for these walls'],
    [1490, 'A door or window is in the way'],
  ])('cannot have a radius of %i', (radius, reason) => {
    expect(round(radius).refused.get(cornerKey({ room: 'living', at: [5000, 3100] }))).toBe(reason)
  })
})

it('leaves out a curve on a wall that a new import no longer has', () => {
  const { flat, refused } = shapeOf(sampleFlat, curveDesign)
  expect(flat).toBe(sampleFlat)
  expect(refused.size).toBe(2)
})
