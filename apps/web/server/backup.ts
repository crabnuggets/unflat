import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { boxModel } from '../src/model/box-model.ts'
import { misplaced } from '../src/model/fittings.ts'
import { Comment, Design, Flat, Item, pictureOf } from '../src/model/schema.ts'
import { Conflict, type Storage } from './storage.ts'

/** In the order they load: a design needs its flat, and a comment its design. */
const KINDS = ['flats', 'items', 'designs', 'comments']
const MOOD_BOARDS = 'mood-boards'

/**
 * Copies what Git cannot rebuild from the data folder `from` to `to`. Models are left out, except
 * for the details of pieces the user added. Nothing in `to` is deleted, because it may be the only
 * copy of something made on another computer.
 */
export function exportData(storage: Storage, from: string, to: string) {
  const designs = storage.designs()
  const found = {
    flats: storage.flats(),
    items: storage.items().filter((item) => item.placeholder || item.link || item.price !== undefined),
    designs: designs.map(({ id }) => storage.design(id).design),
    comments: designs.flatMap(({ id }) => storage.comments(id)),
  }
  for (const [kind, things] of Object.entries(found)) {
    if (things.length > 0) mkdirSync(join(to, kind), { recursive: true })
    for (const thing of things) writeFileSync(join(to, kind, `${thing.id}.json`), `${JSON.stringify(thing, null, 2)}\n`)
  }
  cpSync(storage.pictures, join(to, 'comments'), { recursive: true })
  if (existsSync(join(from, MOOD_BOARDS))) cpSync(join(from, MOOD_BOARDS), join(to, MOOD_BOARDS), { recursive: true })
  return found
}

/** Loads one file, or a folder made by `exportData`. Returns a line about each thing it loaded. */
export function loadData(storage: Storage, dir: string, path: string, replace: boolean): string[] {
  const files = statSync(path).isDirectory()
    ? KINDS.map((kind) => join(path, kind))
        .filter((folder) => existsSync(folder))
        .flatMap((folder) =>
          readdirSync(folder)
            .filter((f) => f.endsWith('.json'))
            .map((f) => join(folder, f)),
        )
    : [path]
  if (files.length === 0) throw new Error(`No flats or designs in ${path}`)
  // Everything is read and checked before anything is written, so a refused load changes nothing.
  const things = files.map(read)
  const taken = replace ? undefined : things.find((thing) => 'spots' in thing && storage.hasDesign(thing.id))
  if (taken) throw new Conflict(`Design ${taken.id} is already here, or was deleted here. Use --replace to overwrite it.`)
  const done = things.map((thing) => save(storage, thing, replace))
  for (const [i, file] of files.entries()) {
    const thing = things[i]!
    if (!('replies' in thing)) continue
    const picture = join(dirname(file), pictureOf(thing))
    if (existsSync(picture)) cpSync(picture, join(storage.pictures, pictureOf(thing)))
  }
  // Pictures already here are kept.
  if (existsSync(join(path, MOOD_BOARDS))) cpSync(join(path, MOOD_BOARDS), join(dir, MOOD_BOARDS), { recursive: true, force: false })
  return done
}

function read(file: string): Flat | Item | Design | Comment {
  const data = JSON.parse(readFileSync(file, 'utf8'))
  if ('walls' in data) {
    const flat = Flat.parse(data)
    const wrong = misplaced(flat)
    if (wrong.length > 0) throw new Error(`Some sockets or switches cannot be where flat ${flat.id} has them:\n${wrong.join('\n')}`)
    return flat
  }
  if ('replies' in data) return Comment.parse(data)
  return 'size' in data ? Item.parse(data) : Design.parse(data)
}

function save(storage: Storage, thing: Flat | Item | Design | Comment, replace: boolean) {
  if ('walls' in thing) {
    storage.saveFlat(thing)
    return `Saved flat ${thing.id}`
  }
  if ('size' in thing) {
    if (storage.items().some((i) => i.id === thing.id)) return `Kept the furniture item ${thing.id} that is already here`
    // A plain box until the pipeline builds the piece, which keeps its link and price.
    storage.addItem({ ...thing, placeholder: true }, boxModel(thing.size))
    return `Saved furniture item ${thing.id}`
  }
  if ('replies' in thing) {
    storage.putComment(thing, replace)
    return `Saved comment ${thing.number} on ${thing.design}`
  }
  storage.saveDesign(thing, storage.hasDesign(thing.id) ? storage.restoreDesign(thing.id).version : 0)
  return `Saved design ${thing.id}`
}
