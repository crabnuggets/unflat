import type { Comment, CommentChange, Design, DesignSummary, Flat, Item, NewComment, NewItem } from '../model/schema.ts'
import type { SharedCopy } from '../model/snapshot.ts'

export class SaveConflict extends Error {}

async function call<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  const response = await fetch(path, {
    method,
    keepalive,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const value = await response.json()
  if (response.status === 409) throw new SaveConflict(value.error)
  if (!response.ok) throw new Error(value.error)
  return value
}

export interface Home {
  flats: Flat[]
  designs: DesignSummary[]
  items: Item[]
}

export const api = {
  home: () => call<Home>('GET', '/api/home'),
  design: (id: string) => call<{ design: Design; version: number }>('GET', `/api/designs/${id}`),
  /** What a guest would get of it. */
  copy: (id: string) => call<{ copy: SharedCopy; version: number }>('GET', `/api/designs/${id}/copy`),
  /** Says that this design is on screen, and lists what is saved. */
  open: (id: string) => call<DesignSummary[]>('POST', `/api/designs/${id}/open`),
  save: (design: Design, base: number, leaving = false) =>
    call<{ version: number }>('PUT', `/api/designs/${design.id}`, { design, base }, leaving),
  remove: (id: string) => call('DELETE', `/api/designs/${id}`),
  restore: (id: string) => call<{ design: Design; version: number }>('POST', `/api/designs/${id}/restore`),
  /** Every one of these gives all the comments of the design. */
  comments: (design: string) => call<Comment[]>('GET', `/api/designs/${design}/comments`),
  addComment: (design: string, comment: NewComment) => call<Comment[]>('POST', `/api/designs/${design}/comments`, comment),
  changeComment: (id: string, change: CommentChange) => call<Comment[]>('POST', `/api/comments/${id}`, change),
  addItem: (item: NewItem) => call<Item>('POST', '/api/items', item),
}
