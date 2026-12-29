import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { exportData, loadData } from '../server/backup.ts'
import { addNewItem } from '../server/new-item.ts'
import { Conflict } from '../server/storage.ts'
import { items, sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'unflat-backup-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

function filled() {
  const storage = temporaryStorage()
  const dir = dirname(storage.models)
  storage.saveFlat(sampleFlat)
  storage.saveDesign(sampleDesign, 0)
  storage.addItem(items.get('wc-white')!, new Uint8Array(4))
  const added = addNewItem(storage, {
    name: 'Shop sofa',
    category: 'Sofas',
    size: [2100, 900, 800],
    fits: ['sofa'],
    finish: 'linen-oatmeal',
    link: 'https://example.com/sofa',
    price: 1299,
  })
  mkdirSync(join(dir, 'mood-boards', sampleDesign.id), { recursive: true })
  writeFileSync(join(dir, 'mood-boards', sampleDesign.id, 'a.jpg'), 'picture')
  return { storage, dir, added }
}

it('restores a flat, its designs, added furniture and mood boards on an empty computer', () => {
  const from = filled()
  exportData(from.storage, from.dir, folder)

  const storage = temporaryStorage()
  const dir = dirname(storage.models)
  loadData(storage, dir, folder, false)
  expect(storage.flats()).toEqual(from.storage.flats())
  expect(storage.design(sampleDesign.id).design).toEqual(sampleDesign)
  expect(storage.items()).toEqual([from.added])
  expect(readFileSync(join(storage.models, `${from.added.id}.glb`))).toEqual(
    readFileSync(join(from.storage.models, `${from.added.id}.glb`)),
  )
  expect(readFileSync(join(dir, 'mood-boards', sampleDesign.id, 'a.jpg'), 'utf8')).toBe('picture')
})

it('leaves out models that the pipeline can build', () => {
  const from = filled()
  exportData(from.storage, from.dir, folder)
  expect(readdirSync(join(folder, 'items'))).toEqual([`${from.added.id}.json`])
})

it('deletes nothing that is only in the backup', () => {
  const from = filled()
  exportData(from.storage, from.dir, folder)
  from.storage.deleteDesign(sampleDesign.id)
  exportData(from.storage, from.dir, folder)
  expect(readdirSync(join(folder, 'designs'))).toEqual([`${sampleDesign.id}.json`])
})

it('only replaces a design when told to', () => {
  const from = filled()
  exportData(from.storage, from.dir, folder)
  from.storage.saveDesign({ ...sampleDesign, name: 'Newer' }, 1)
  expect(() => loadData(from.storage, from.dir, folder, false)).toThrow(Conflict)
  expect(from.storage.design(sampleDesign.id).design.name).toBe('Newer')
  loadData(from.storage, from.dir, folder, true)
  expect(from.storage.design(sampleDesign.id).design.name).toBe(sampleDesign.name)
})
