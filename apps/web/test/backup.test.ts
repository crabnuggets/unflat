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
  const comment = storage.addComment(sampleDesign.id, {
    text: 'Warmer',
    on: { kind: 'floor' },
    room: 'living',
    point: [1000, 1000, 0],
    from: [3000, 3000, 1600],
    picture: `data:image/webp;base64,${Buffer.from('view').toString('base64')}`,
  })
  const { on, room, point, from } = comment
  const pin = { on, room, point, from }
  const message = { id: 'from-mum', design: sampleDesign.id, guest: 'Mum', at: '2026-01-01', text: 'Cooler', comment: null, pin }
  storage.addMessage(message, Buffer.from("a guest's view"))
  storage.decide(message.id, true)
  mkdirSync(join(dir, 'mood-boards', sampleDesign.id), { recursive: true })
  writeFileSync(join(dir, 'mood-boards', sampleDesign.id, 'a.jpg'), 'picture')
  return { storage, dir, added, comment }
}

it('restores a flat, its designs, comments, added furniture and mood boards on an empty computer', () => {
  const from = filled()
  exportData(from.storage, from.dir, folder)
  // The pipeline can build the others.
  expect(readdirSync(join(folder, 'items'))).toEqual([`${from.added.id}.json`])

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
  expect(storage.comments(sampleDesign.id)).toMatchObject([from.comment, { author: 'guest:Mum', text: 'Cooler' }])
  expect(readFileSync(join(storage.pictures, `${from.comment.id}.webp`), 'utf8')).toBe('view')
  expect(readFileSync(join(storage.pictures, 'from-mum.jpg'), 'utf8')).toBe("a guest's view")
})

it('deletes nothing that is only in the backup', () => {
  const from = filled()
  exportData(from.storage, from.dir, folder)
  from.storage.deleteDesign(sampleDesign.id)
  exportData(from.storage, from.dir, folder)
  expect(readdirSync(join(folder, 'designs'))).toEqual([`${sampleDesign.id}.json`])
})

it('changes nothing when a design is already here, unless told to replace it', () => {
  const { storage, dir } = filled()
  storage.saveDesign({ ...sampleDesign, id: 'a-new-one' }, 0)
  exportData(storage, dir, folder)

  const other = filled()
  other.storage.saveFlat({ ...sampleFlat, name: 'Newer' })
  other.storage.saveDesign({ ...sampleDesign, name: 'Newer' }, 1)
  expect(() => loadData(other.storage, other.dir, folder, false)).toThrow(Conflict)
  expect(other.storage.flats()).toMatchObject([{ name: 'Newer' }])
  expect(other.storage.designs()).toMatchObject([{ id: sampleDesign.id, name: 'Newer' }])

  loadData(other.storage, other.dir, folder, true)
  expect(other.storage.flats()).toEqual([sampleFlat])
  expect(other.storage.designs().map((d) => d.name)).toEqual([sampleDesign.name, sampleDesign.name])
})

it('brings back a design that was deleted in the app', () => {
  const { storage, dir } = filled()
  exportData(storage, dir, folder)
  storage.deleteDesign(sampleDesign.id)
  loadData(storage, dir, folder, true)
  expect(storage.design(sampleDesign.id).design).toEqual(sampleDesign)
})
