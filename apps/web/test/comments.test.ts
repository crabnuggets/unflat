import { describe, expect, it } from 'vitest'
import { describeComment } from '../server/describe.ts'
import { type Clicked, pinOf, pinTo } from '../src/model/comments.ts'
import { onWall } from '../src/model/geometry.ts'
import { Comment, type Design, type Flat, type Place } from '../src/model/schema.ts'
import { shaped } from '../src/model/shaped.ts'
import { clickedNode } from '../src/scene/build-scene.ts'
import { curveDesign, curveFlat, designOf, items, sampleDesign, sampleFlat, spot } from './fixtures.ts'

const INSIDE: Place = [3000, 3000, 1600]
const pin = (clicked: Clicked, at: Place, design: Design, flat: Flat = sampleFlat, from = INSIDE) =>
  pinTo(clicked, at, from, shaped(flat, design), design, items)!
const now = (pinned: ReturnType<typeof pin>, design: Design, flat: Flat = sampleFlat) => pinOf(pinned, shaped(flat, design), design, items)

describe('a pin on a piece', () => {
  const sofa = spot('sofa', 'sofa-linen-oak', [1500, 1000])
  // On the right arm, 400 mm up.
  const pinned = pin({ kind: 'spot', spot: 'sofa', part: 'fabric' }, [2500, 1100, 400], designOf(sofa))

  it('moves and turns with it', () => {
    expect(pinned).toMatchObject({ room: 'living', on: { item: 'sofa-linen-oak', part: 'fabric', offset: [1000, 100, 400] } })
    expect(now(pinned, designOf({ ...sofa, position: [3000, 2000], rotation: 90 }))).toEqual({
      point: [2900, 3000, 400],
      room: 'living',
      gone: false,
    })
  })

  it('stays on a smaller item that replaces it', () => {
    const table = spot('sofa', 'coffee-oak-round', [1500, 1000])
    expect(now(pinned, designOf(table)).point).toEqual([1900, 1100, 350])
  })

  it('stays where it was when the piece is removed', () => {
    expect(now(pinned, designOf())).toEqual({ point: [2500, 1100, 400], room: 'living', gone: true })
  })

  it('tells Claude which item it was about, and that a guest wrote it but not who', () => {
    const comment = Comment.parse({
      ...pinned,
      id: 'c',
      design: 'd',
      number: 1,
      text: 'Too bulky',
      from: INSIDE,
      state: 'open',
      replies: [],
      createdAt: '',
    })
    const told = (design: Design) => describeComment(comment, design, sampleFlat, items, 'c.webp')
    expect(told(designOf(sofa))).toMatchObject({
      on: 'spot',
      spot: 'sofa',
      part: 'fabric',
      item: 'sofa-linen-oak',
      itemNow: undefined,
      point: [2500, 1100, 400],
    })
    expect(told(designOf({ ...sofa, candidates: ['sofa-modular-cream'], selected: 'sofa-modular-cream' }))).toMatchObject({
      item: 'sofa-linen-oak',
      itemNow: 'sofa-modular-cream',
    })
    expect(told(designOf())).toMatchObject({ spot: 'sofa', gone: true })

    expect(told(designOf(sofa)).byGuest).toBeUndefined()
    const guests = describeComment({ ...comment, author: 'guest:Mum' }, designOf(sofa), sampleFlat, items, 'c.webp')
    expect(guests.byGuest).toBe(true)
    expect(JSON.stringify(guests)).not.toContain('Mum')
  })
})

describe('a pin on a wall', () => {
  const wall = curveFlat.walls.find((w) => w.id === 'kitchen-west')!
  const straight = { ...curveDesign, bends: {}, corners: [] }

  it.each([
    ['living', 1],
    ['kitchen', -1],
  ] as const)('stays on the side of the %s when the wall bends past it', (room, side) => {
    // Which side is `a` depends on the way the wall was drawn.
    const at = [1, -1].map((s) => onWall(wall, 1450, (s * wall.thickness) / 2)).find(([x]) => x < 6550 === (side === 1))!
    const pinned = pin({ kind: 'wall', wall: wall.id }, [...at, 1200], straight, curveFlat)
    expect(pinned.room).toBe(room)
    const [x, y, height] = now(pinned, { ...curveDesign, corners: [] }, curveFlat).point
    // The middle of the wall moves 400 mm into the living room.
    expect([Math.round(x), Math.round(y), height]).toEqual([at[0] - 400, at[1], 1200])
  })

  it('is about the inside of an outside wall that was clicked from above', () => {
    expect(pin({ kind: 'wall', wall: 'north' }, [2000, -200, 1000], curveDesign, curveFlat).room).toBe('living')
  })

  it('keeps its place when a rounded corner is made square again', () => {
    const corner = shaped(curveFlat, curveDesign).walls.find((w) => w.id.startsWith('rounded-corner'))!
    const at = onWall(corner, 100, corner.thickness / 2).map(Math.round) as [number, number]
    const pinned = pin({ kind: 'wall', wall: corner.id }, [...at, 1000], curveDesign, curveFlat)
    expect(now(pinned, straight, curveFlat).point).toEqual([...at, 1000])
  })
})

it('puts a window in the room that the user looks at it from', () => {
  expect(pin({ kind: 'opening', opening: 'living-window' }, [2800, -75, 1500], sampleDesign)).toMatchObject({
    room: 'living',
    on: { kind: 'opening' },
  })
})

it('knows what was clicked, and leaves out what cannot have a comment', () => {
  expect(clickedNode('item_sofa', 'fabric')).toEqual({ kind: 'spot', spot: 'sofa', part: 'fabric' })
  expect(clickedNode('slab_living')).toEqual({ kind: 'floor' })
  expect(clickedNode('slab_doorway-front-door')).toEqual({ kind: 'opening', opening: 'front-door' })
  expect(clickedNode('level_flat')).toBeNull()
})
