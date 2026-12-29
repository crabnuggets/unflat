import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { boxModel } from '../src/model/box-model.ts'
import { Design, Flat, Item } from '../src/model/schema.ts'
import { Conflict, type Storage } from './storage.ts'

/** In the order they load: a design needs its flat. */
const KINDS = ['flats', 'items', 'designs']
const MOOD_BOARDS = 'mood-boards'

/**
 * Copies what Git cannot rebuild from the data folder `from` to `to`. Models are left out, except
 * for the details of pieces the user added. Nothing in `to` is deleted, because it may be the only
 * copy of something made on another computer.
 */
export function exportData(storage: Storage, from: string, to: string) {
  const found = {
    flats: storage.flats(),
    items: storage.items().filter((item) => item.placeholder || item.link || item.price !== undefined),
    designs: storage.designs().map(({ id }) => storage.design(id).design),
  }
  for (const [kind, things] of Object.entries(found)) {
    if (things.length > 0) mkdirSync(join(to, kind), { recursive: true })
    for (const thing of things) writeFileSync(join(to, kind, `${thing.id}.json`), `${JSON.stringify(thing, null, 2)}\n`)
  }
  if (existsSync(join(from, MOOD_BOARDS))) cpSync(join(from, MOOD_BOARDS), join(to, MOOD_BOARDS), { recursive: true })
  return found
}

/** Loads one file, or a folder made by `exportData`. Returns a line about each thing it loaded. */
export function loadData(storage: Storage, dir: string, path: string, replace: boolean): string[] {
  if (!statSync(path).isDirectory()) return [loadFile(storage, path, replace)]
  const files = KINDS.map((kind) => join(path, kind))
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder).filter((f) => f.endsWith('.json')).map((f) => join(folder, f)))
  if (files.length === 0) throw new Error(`No flats or designs in ${path}`)
  const done = files.map((file) => loadFile(storage, file, replace))
  // Pictures already here are kept.
  if (existsSync(join(path, MOOD_BOARDS)))
    cpSync(join(path, MOOD_BOARDS), join(dir, MOOD_BOARDS), { recursive: true, force: false })
  return done
}

function loadFile(storage: Storage, file: string, replace: boolean) {
  const data = JSON.parse(readFileSync(file, 'utf8'))
  if ('walls' in data) {
    const flat = Flat.parse(data)
    storage.saveFlat(flat)
    return `Saved flat ${flat.id}`
  }
  if ('size' in data) {
    const item = Item.parse(data)
    if (storage.items().some((i) => i.id === item.id)) return `Kept the furniture item ${item.id} that is already here`
    // A plain box until the pipeline builds the piece, which keeps its link and price.
    storage.addItem({ ...item, placeholder: true }, boxModel(item.size))
    return `Saved furniture item ${item.id}`
  }
  const design = Design.parse(data)
  const existing = storage.designs().find((d) => d.id === design.id)
  if (existing && !replace) throw new Conflict(`Design ${design.id} exists. Use --replace to overwrite it.`)
  storage.saveDesign(design, existing?.version ?? 0)
  return `Saved design ${design.id}`
}
