import { describe, expect, it } from 'vitest'
import { applyChanges, Change } from '../src/model/changes.ts'
import { problems } from '../src/model/layout.ts'
import type { Design } from '../src/model/schema.ts'
import { shaped } from '../src/model/shaped.ts'
import { curveDesign, curveFlat, designOf, items, sampleFlat, spot } from './fixtures.ts'

const table = spot('table', 'dining-oak-rect', [2700, 4100])
const lamp = spot('lamp', 'lamp-table', [2700, 4100], { on: 'table' })
const design = designOf(table, lamp)
const change = (...changes: unknown[]) =>
  applyChanges(
    design,
    sampleFlat,
    items,
    changes.map((c) => Change.parse(c)),
  )

it('builds on earlier changes in the same list', () => {
  const { spots } = change(
    { do: 'add', item: 'bedside-oak-drawer', id: 'side', position: [1000, 1000] },
    { do: 'set', spot: 'lamp', on: 'side' },
    { do: 'move', spot: 'lamp', position: [1000, 1000] },
    { do: 'move', spot: 'side', position: [2000, 1000], rotation: 90 },
  )
  expect(spots.find((s) => s.id === 'lamp')).toMatchObject({ on: 'side', position: [2000, 1000], rotation: 90 })
})

it('hangs a wall piece on the nearest wall, and puts others exactly where asked', () => {
  const { spots } = change(
    { do: 'add', item: 'shelf-wall', id: 'shelf', position: [300, 2500] },
    { do: 'move', spot: 'table', position: [850, 1950] },
  )
  expect(spots.find((s) => s.id === 'shelf')).toMatchObject({ position: [0, 2500], rotation: 270 })
  // 50 mm from the wall, where dragging in the app would snap it flush.
  expect(spots.find((s) => s.id === 'table')).toMatchObject({ position: [850, 1950] })
})

it('paints a part in a colour of its own', () => {
  const { spots } = change({ do: 'paint', spot: 'table', part: 'body', finish: 'oak-light#7A4E33' })
  expect(spots.find((s) => s.id === 'table')!.finishes).toEqual({ 'dining-oak-rect': { body: 'oak-light#7A4E33' } })
})

it.each([
  ['a piece on itself, by way of another', { do: 'set', spot: 'table', on: 'lamp' }],
  ['furniture of another kind', { do: 'choose', spot: 'table', item: 'wc-white' }],
  ['a finish the app does not offer there', { do: 'paint', spot: 'table', part: 'body', finish: 'linen-white' }],
  ['a finish the app does not offer there, in another colour', { do: 'paint', spot: 'table', part: 'body', finish: 'linen-white#7a4e33' }],
  ['a colour that is not six digits', { do: 'paint', spot: 'table', part: 'body', finish: 'oak-light#7a4' }],
  ['a tiled ceiling', { do: 'room', room: 'living', ceiling: 'wall-tile-white' }],
  ['the last candidate being taken away', { do: 'withdraw', spot: 'table', item: 'dining-oak-rect' }],
])('refuses %s', (_, bad) => {
  expect(() => change({ do: 'remove', spot: 'lamp' }, bad)).toThrow('Nothing was changed. Change 2')
})

it('still places a piece that does not fit', () => {
  const next = change({ do: 'move', spot: 'table', position: [0, 0] })
  expect(problems(next.spots[0]!, sampleFlat, next, items)).not.toEqual([])
})

describe('curves', () => {
  const shelf = spot('shelf', 'shelf-wall', [6600, 4550], { rotation: 270, elevation: 1400 })
  const bulge = spot('bulge', 'shelf-wall', [6500, 3800], { rotation: 90, elevation: 1400 })
  const cabinet = spot('cabinet', 'vanity-oak-600', [5700, 5000])
  const start: Design = { ...curveDesign, coves: {}, bends: {}, corners: [], spots: [shelf, bulge, cabinet] }
  const curve = (design: Design, ...changes: unknown[]) =>
    applyChanges(
      design,
      curveFlat,
      items,
      changes.map((c) => Change.parse(c)),
    )
  const bend = (into: string, by: number) => ({ do: 'bend', wall: 'kitchen-west', into, by })
  const corner = (radius: number) => ({ do: 'corner', room: 'living', at: [5000, 3100], radius })

  it('bend a wall into the room that is named, and back', () => {
    expect(curve(start, bend('living', 400)).bends).toEqual({ 'kitchen-west': -400 })
    expect(curve(start, bend('kitchen', 400)).bends).toEqual({ 'kitchen-west': 400 })
    expect(curve(start, bend('living', 400), bend('living', 0))).toEqual(start)
  })

  it('take what hangs on a wall along, and nothing else', () => {
    const next = curve(start, bend('living', 400))
    const at = (id: string) => next.spots.find((s) => s.id === id)!
    // The wall's hollow face is at 6200 here. A flat shelf of 900 mm rests on its ends, 37 mm in front.
    expect(at('shelf')).toMatchObject({ position: [6237, 4550], rotation: 270 })
    expect(at('bulge').position[0]).toBeLessThan(6250)
    expect(at('bulge').rotation).toBeGreaterThan(100)
    expect(at('cabinet')).toBe(cabinet)
    const flat = shaped(curveFlat, next)
    expect(['shelf', 'bulge'].flatMap((id) => problems(at(id), flat, next, items))).toEqual([])
  })

  it('measure later changes in the bent flat', () => {
    const next = curve(start, bend('living', 400), { do: 'move', spot: 'shelf', position: [6300, 4000] })
    const at = next.spots.find((s) => s.id === 'shelf')!
    expect(problems(at, shaped(curveFlat, next), next, items)).toEqual([])
    expect(at.rotation).not.toBe(270)
  })

  it('round a corner, change its radius, and make it square again', () => {
    const next = curve(start, corner(250), corner(300))
    expect(next.corners).toEqual([{ room: 'living', at: [5000, 3100], radius: 300 }])
    expect(curve(next, corner(0)).corners).toEqual([])
  })

  it('leave what hangs on a rounded corner there when that corner is made square and another is not', () => {
    const flat = structuredClone(curveFlat)
    const wall = { thickness: 100, structural: false }
    flat.walls = [
      ...flat.walls.slice(0, 5),
      { id: 'bed-south', start: [5100, 3050], end: [7900, 3050], ...wall },
      { id: 'bed-east', start: [7950, 0], end: [7950, 3100], ...wall },
    ]
    flat.openings = flat.openings.slice(0, 1)
    flat.rooms = [
      {
        ...flat.rooms[0]!,
        polygon: [
          [0, 0],
          [5000, 0],
          [5000, 3100],
          [8000, 3100],
          [8000, 0],
          [9000, 0],
          [9000, 6000],
          [0, 6000],
        ],
      },
      {
        ...flat.rooms[1]!,
        polygon: [
          [5100, 0],
          [7900, 0],
          [7900, 3000],
          [5100, 3000],
        ],
      },
    ]
    const at = (x: number, radius: number) => Change.parse({ do: 'corner', room: 'living', at: [x, 3100], radius })
    const both = applyChanges({ ...start, spots: [shelf] }, flat, items, [
      at(5000, 1500),
      at(8000, 1000),
      Change.parse({ do: 'move', spot: 'shelf', position: [5440, 2660] }),
    ])
    const next = applyChanges(both, flat, items, [at(5000, 0)])
    expect(next.spots[0]!.position[0]).toBeLessThan(6000)
  })

  it('set a cove in a room without finishes, and take it away', () => {
    const bare = { ...start, rooms: {} }
    const next = curve(bare, { do: 'room', room: 'living', cove: 300 })
    expect(next).toEqual({ ...bare, coves: { living: 300 } })
    expect(curve(next, { do: 'room', room: 'living', cove: 0 })).toEqual(bare)
  })

  it.each([
    ['a structural wall', { do: 'bend', wall: 'north', into: 'living', by: 100 }, 'It is structural'],
    ['a room that is not beside the wall', bend('bedroom', 100), 'It is between kitchen and living'],
    ['too deep a bend', bend('living', 2000), 'It can be bent by 40 to 725 mm'],
    ['a corner that is not there', { do: 'corner', room: 'living', at: [1, 1], radius: 300 }, 'There is no such corner'],
    ['a cove that does not fit', { do: 'room', room: 'living', cove: 700 }, 'A cove in this room can be up to 600 mm'],
  ])('refuse %s, with the reason', (_, bad, reason) => {
    expect(() => curve(start, bad)).toThrow(reason)
  })
})
