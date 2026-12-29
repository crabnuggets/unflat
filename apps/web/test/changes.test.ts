import { expect, it } from 'vitest'
import { applyChanges, Change } from '../src/model/changes.ts'
import { problems } from '../src/model/layout.ts'
import { designOf, items, sampleFlat, spot } from './fixtures.ts'

const table = spot('table', 'dining-oak-rect', [2700, 4100])
const lamp = spot('lamp', 'lamp-table', [2700, 4100], { on: 'table' })
const design = designOf(table, lamp)
const change = (...changes: unknown[]) => applyChanges(design, sampleFlat, items, changes.map((c) => Change.parse(c)))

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
