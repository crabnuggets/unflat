import { boxModel } from '../src/model/box-model.ts'
import { freeId } from '../src/model/changes.ts'
import { Item, type NewItem } from '../src/model/schema.ts'
import type { Storage } from './storage.ts'

export const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50)

/** Adds a piece known only by its size, as a plain box. */
export function addNewItem(storage: Storage, input: NewItem): Item {
  const id = freeId(
    slug(input.name) || 'item',
    storage.items().map((item) => item.id),
  )
  const item = Item.parse({ ...input, id, mount: 'floor', slots: { body: input.finish }, placeholder: true })
  storage.addItem(item, boxModel(item.size))
  return item
}
