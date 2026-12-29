import { expect, it } from 'vitest'
import { describeDesign, describeEdit } from '../server/describe.ts'
import { applyChanges, Change } from '../src/model/changes.ts'
import { curveDesign, curveFlat, items, sampleDesign, sampleFlat, spot } from './fixtures.ts'

const straight = { ...curveDesign, coves: {}, bends: {}, corners: [] }

it('says what can curve, what does, and what a cove covers', () => {
  const { rooms, walls, corners } = describeDesign(curveDesign, curveFlat, items)
  expect(walls.find((w) => w.id === 'kitchen-west')).toMatchObject({
    rooms: ['kitchen', 'living'],
    most: 725,
    bend: { into: 'living', by: 400 },
  })
  expect(walls.find((w) => w.id === 'north')).toMatchObject({ staysStraight: 'It is structural', from: [-200, -100] })
  expect(corners).toEqual([{ room: 'living', at: [5000, 3100], behind: 'bedroom', least: 110, radius: 250 }])
  expect(rooms.find((r) => r.id === 'living')).toMatchObject({ cove: 300, coveProblems: [expect.stringMatching(/^Covers the top 100 mm/)] })
})

it('gives only the walls and corners of the room that was asked for', () => {
  const { walls, corners } = describeDesign(curveDesign, curveFlat, items, 'bedroom')
  expect(walls.map((w) => w.id)).toEqual(['north', 'east', 'bed-west', 'bed-south'])
  expect(corners).toEqual([])
})

it('says when the flat no longer allows a curve', () => {
  const { walls } = describeDesign({ ...curveDesign, bends: { 'kitchen-west': 5000 } }, curveFlat, items)
  expect(walls.find((w) => w.id === 'kitchen-west')).toMatchObject({ problem: 'It can be bent by 40 to 725 mm' })
})

it('reports a piece that a bent wall now runs into, though the edit did not name it', () => {
  const cabinet = spot('cabinet', 'vanity-oak-600', [6200, 4550])
  const table = spot('table', 'coffee-oak-round', [2500, 3000])
  const before = { ...straight, spots: [cabinet, table] }
  const change = (c: unknown) => describeEdit(before, applyChanges(before, curveFlat, items, [Change.parse(c)]), curveFlat, items)
  const { changed, removed } = change({ do: 'bend', wall: 'kitchen-west', into: 'living', by: 400 })
  expect(changed).toMatchObject([{ id: 'cabinet', problems: [expect.stringMatching(/into the wall$/)] }])
  expect(removed).toEqual([])
  expect(change({ do: 'room', room: 'living', cove: 300 }).coveProblems).toMatchObject([{ room: 'living' }])
  expect(change({ do: 'room', room: 'living', cove: 200 }).coveProblems).toEqual([])
})

it('measures a flat without curves as before', () => {
  expect(describeDesign(sampleDesign, sampleFlat, items).spots.flatMap((s) => s.problems)).toEqual([])
})
