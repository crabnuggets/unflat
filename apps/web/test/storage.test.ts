import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Conflict, NotFound } from '../server/storage.ts'
import { items, sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

function withSample() {
  const storage = temporaryStorage()
  storage.saveFlat(sampleFlat)
  storage.saveDesign(sampleDesign, 0)
  return storage
}

describe('designs', () => {
  it('refuses to save over a version it has not seen', () => {
    const storage = withSample()
    expect(storage.saveDesign({ ...sampleDesign, name: 'First' }, 1)).toBe(2)
    expect(() => storage.saveDesign({ ...sampleDesign, name: 'Second' }, 1)).toThrow(Conflict)
    expect(storage.design(sampleDesign.id)).toMatchObject({ version: 2, design: { name: 'First' } })
  })

  it('takes the same save again, in case its answer was lost', () => {
    const storage = withSample()
    const first = { ...sampleDesign, name: 'First' }
    expect(storage.saveDesign(sampleDesign, 0)).toBe(1)
    expect([storage.saveDesign(first, 1), storage.saveDesign(first, 1)]).toEqual([2, 2])
    storage.saveDesign({ ...sampleDesign, name: 'Second' }, 2)
    expect(() => storage.saveDesign(first, 1)).toThrow(Conflict)
  })

  it('refuses a design that would keep the others from loading', () => {
    const storage = withSample()
    expect(() => storage.saveDesign({ ...sampleDesign, name: '' }, 1)).toThrow()
    expect(storage.designs()).toMatchObject([{ version: 1 }])
  })

  it('opens a design from before there were curves', () => {
    const storage = temporaryStorage()
    const { coves: _, bends: __, corners: ___, ...old } = sampleDesign
    storage.saveFlat(sampleFlat)
    storage.saveDesign(old as typeof sampleDesign, 0)
    expect(storage.design(old.id).design).toMatchObject({ coves: {}, bends: {}, corners: [] })
  })

  it('brings back a deleted design', () => {
    const storage = withSample()
    storage.deleteDesign(sampleDesign.id)
    expect(storage.designs()).toEqual([])
    expect(() => storage.design(sampleDesign.id)).toThrow(NotFound)
    expect(() => storage.saveDesign(sampleDesign, 0)).toThrow(Conflict)
    expect(storage.restoreDesign(sampleDesign.id).design).toEqual(sampleDesign)
  })
})

describe('items', () => {
  it('lists the rest when one file cannot be read', () => {
    const storage = temporaryStorage()
    storage.addItem(items.get('wc-white')!, new Uint8Array(4))
    for (const [name, text] of [
      ['broken', '{'],
      ['wrong', '{}'],
    ] as const) {
      writeFileSync(join(storage.models, `${name}.json`), text)
      writeFileSync(join(storage.models, `${name}.glb`), '')
    }
    expect(storage.items().map((i) => i.id)).toEqual(['wc-white'])
  })

  it('never replaces an item', () => {
    const storage = temporaryStorage()
    storage.addItem(items.get('wc-white')!, new Uint8Array(4))
    expect(() => storage.addItem(items.get('wc-white')!, new Uint8Array(8))).toThrow(Conflict)
  })
})
