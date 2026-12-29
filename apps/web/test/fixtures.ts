import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { sampleDesign, sampleFlat } from '../server/sample.ts'
import { Storage } from '../server/storage.ts'
import { Design, Item, Spot } from '../src/model/schema.ts'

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
