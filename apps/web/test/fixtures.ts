import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { sampleDesign, sampleFlat } from '../server/sample.ts'
import { Storage } from '../server/storage.ts'
import { Design, Flat, Item, Spot } from '../src/model/schema.ts'

type Size = [number, number, number]

const item = (id: string, kind: string, size: Size, rest: Partial<Item> = {}): [string, Item] => [
  id,
  Item.parse({ id, name: id, category: kind, size, fits: [kind], mount: 'floor', slots: { body: 'oak-light' }, ...rest }),
]

/** Real sizes from the furniture pipeline, for the pieces the sample design starts with. */
export const items = new Map([
  item('sofa-linen-oak', 'sofa', [2200, 920, 760]),
  item('sofa-modular-cream', 'sofa', [2400, 980, 700]),
  item('coffee-oak-round', 'coffee-table', [800, 800, 350]),
  item('rug-wool-cream', 'rug', [2300, 1600, 14]),
  item('dining-oak-rect', 'dining-table', [1600, 850, 740], { surface: 740 }),
  item('chair-papercord', 'dining-chair', [550, 520, 760]),
  item('pendant-paper-globe', 'pendant', [600, 600, 900], { mount: 'ceiling', light: [0, 0, -600] }),
  item('bed-queen-oak', 'bed-queen', [1640, 2100, 900]),
  item('bedside-oak-drawer', 'bedside-table', [450, 400, 480], { surface: 480 }),
  item('vanity-oak-600', 'vanity', [600, 460, 860]),
  item('wc-white', 'wc', [370, 680, 780]),
  item('shelf-wall', 'wall-shelf', [900, 220, 240], { mount: 'wall' }),
  item('floor-lamp-paper', 'floor-lamp', [450, 450, 1500], { light: [0, 0, 930] }),
  item('lamp-table', 'table-lamp', [260, 260, 320]),
])

export { sampleDesign, sampleFlat }

export const spot = (id: string, selected: string, position: [number, number], rest: Partial<Spot> = {}) =>
  Spot.parse({ id, name: id, kind: items.get(selected)!.fits[0], position, rotation: 0, candidates: [selected], selected, ...rest })

/** The sample flat with only these pieces in it. */
export const designOf = (...spots: Spot[]) => Design.parse({ ...sampleDesign, spots })

/** A made-up flat with a wall that can bend, `kitchen-west`, and an outside corner to round, at [5000, 3100]. */
export const curveFlat = Flat.parse({
  ...sampleFlat,
  id: 'curve-flat',
  fittings: [],
  walls: [
    { id: 'north', start: [-200, -100], end: [9200, -100], thickness: 200, structural: true },
    { id: 'west', start: [-100, 0], end: [-100, 6000], thickness: 200, structural: true },
    { id: 'south', start: [-200, 6100], end: [9200, 6100], thickness: 200, structural: true },
    { id: 'east', start: [9100, 0], end: [9100, 6000], thickness: 200, structural: true },
    { id: 'bed-west', start: [5050, 0], end: [5050, 3100], thickness: 100 },
    { id: 'bed-south', start: [5100, 3050], end: [9000, 3050], thickness: 100 },
    { id: 'kitchen-west', start: [6550, 3100], end: [6550, 6000], thickness: 100 },
  ],
  openings: [
    { id: 'front-door', wall: 'south', kind: 'entrance-door', at: 1200, width: 950, height: 2100, sill: 0, hinge: 'end', swing: 'a' },
    { id: 'living-window', wall: 'north', kind: 'window', at: 2600, width: 2400, height: 1800, sill: 600 },
    { id: 'bedroom-window', wall: 'north', kind: 'window', at: 7200, width: 1800, height: 1800, sill: 600 },
    { id: 'kitchen-window', wall: 'south', kind: 'window', at: 8000, width: 1500, height: 1200, sill: 1200 },
    { id: 'bed-door', wall: 'bed-west', kind: 'door', at: 1200, width: 850, height: 2100, sill: 0, hinge: 'start', swing: 'a' },
    { id: 'kitchen-door', wall: 'bed-south', kind: 'door', at: 2900, width: 850, height: 2100, sill: 0, hinge: 'start', swing: 'b' },
  ],
  // oxfmt-ignore
  rooms: [
    { id: 'living', name: 'Living', kind: 'living', polygon: [[0, 0], [5000, 0], [5000, 3100], [6500, 3100], [6500, 6000], [0, 6000]] },
    { id: 'bedroom', name: 'Bedroom', kind: 'bedroom', polygon: [[5100, 0], [9000, 0], [9000, 3000], [5100, 3000]] },
    { id: 'kitchen', name: 'Kitchen', kind: 'kitchen', polygon: [[6600, 3100], [9000, 3100], [9000, 6000], [6600, 6000]] },
  ],
})

/** The curve flat with its bent wall, its rounded corner and a cove in every room. */
export const curveDesign = Design.parse({
  ...sampleDesign,
  id: 'curve-design',
  flat: 'curve-flat',
  rooms: { living: sampleDesign.rooms.living, bedroom: sampleDesign.rooms.bedroom, kitchen: sampleDesign.rooms.bath },
  spots: [],
  coves: { living: 300, bedroom: 200, kitchen: 150 },
  bends: { 'kitchen-west': -400 },
  corners: [{ room: 'living', at: [5000, 3100], radius: 250 }],
})

const cleanUps: (() => void)[] = []
afterEach(() => {
  for (const cleanUp of cleanUps.splice(0)) cleanUp()
})

export function temporaryStorage() {
  const dir = mkdtempSync(join(tmpdir(), 'unflat-'))
  const storage = new Storage(dir)
  cleanUps.push(() => {
    storage.close()
    rmSync(dir, { recursive: true })
  })
  return storage
}
