import { describe, expect, it } from 'vitest'
import { Design, Flat, Item } from '../src/model/schema.ts'
import { snapshot } from '../src/model/snapshot.ts'
import { buildScene, spotNodeId } from '../src/scene/build-scene.ts'
import { designOf, items, sampleFlat, spot } from './fixtures.ts'

const flat: Flat = {
  ...sampleFlat,
  id: 'private-street-12',
  owner: 'private',
  name: 'private street 12',
  subtitle: 'private',
  notes: ['private'],
  site: { latitude: 1.3521, longitude: 103.8198, planUpBearing: 187, floorAbove: 36_123 },
}
const priced = new Map(
  [...items].map(([id, item]) => [id, { ...item, owner: 'private', note: 'private', link: 'https://private.example/', price: 4321 }]),
)
const design: Design = {
  ...designOf(
    spot('sofa', 'sofa-linen-oak', [500, 1900], {
      candidates: ['sofa-linen-oak', 'sofa-modular-cream'],
      finishes: { 'sofa-linen-oak': { body: 'oak-white' }, 'sofa-modular-cream': { body: 'ash-pale' } },
    }),
    spot('covered', 'bedside-oak-drawer', [9300, 2350], { name: 'private table', hidden: true }),
    spot('lamp', 'lamp-table', [9300, 2350], { on: 'covered' }),
  ),
  id: 'private-design',
  owner: 'private',
  flat: flat.id,
}
const copy = snapshot(flat, design, priced)

describe('what a guest gets', () => {
  it('leaves out what is private, hidden or not chosen', () => {
    const sent = JSON.stringify(copy)
    for (const kept of ['private', '1.35', '103.8', '36123', '4321', 'covered', 'bedside-oak-drawer', 'sofa-modular-cream', 'ash-pale']) {
      expect(sent).not.toContain(kept)
    }
  })

  it('leaves out a field that only turns up in the data', () => {
    const extra = { ...flat, owners: 'private', walls: flat.walls.map((w) => ({ ...w, hint: 'private' })) }
    expect(JSON.stringify(snapshot(extra, design, priced))).not.toContain('private')
  })

  it('is still a flat, a design and items', () => {
    const { flat, design, items } = JSON.parse(JSON.stringify(copy))
    expect(Flat.parse(flat)).toEqual(flat)
    expect(Design.parse(design)).toEqual(design)
    expect(items.map((i: unknown) => Item.parse(i))).toEqual(items)
  })

  it('draws the same flat, with a lamp still at the height of the hidden table under it', () => {
    const own = buildScene({ ...flat, site: copy.flat.site }, design, priced).nodes
    const { [spotNodeId('covered')]: hidden, ...visible } = own
    expect(hidden).toMatchObject({ visible: false })
    const drawn = buildScene(copy.flat, copy.design, new Map(copy.items.map((i) => [i.id, i]))).nodes
    expect(drawn[spotNodeId('lamp')]).toMatchObject({ position: [9.3, 0.48, 2.35] })
    // The list of what is on the floor names the hidden piece.
    const level = (nodes: object) => ({ ...nodes, level_flat: undefined })
    expect(level(drawn)).toEqual(level(visible))
  })
})
