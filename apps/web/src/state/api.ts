import type { Me } from '../../cloud/worker.ts'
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

/** Who can see which designs. */
export type SharingView =
  | { ready: false; reason: string }
  | {
      ready: true
      guests: { id: string; name: string; link: string; openedAt: string | null; designs: string[] }[]
      /** `outdated` means that the guest page has changed since this copy was made. */
      shares: { design: string; name: string; version: number; updatedAt: string; outdated: boolean }[]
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
  /** Every one of these gives the whole view. */
  sharing: () => call<SharingView>('GET', '/api/sharing'),
  share: (design: string) => call<SharingView>('POST', `/api/sharing/designs/${design}`),
  stopSharing: (design: string) => call<SharingView>('DELETE', `/api/sharing/designs/${design}`),
  addGuest: (name: string) => call<SharingView>('POST', '/api/sharing/guests', { name }),
  removeGuest: (guest: string) => call<SharingView>('DELETE', `/api/sharing/guests/${guest}`),
  newLink: (guest: string) => call<SharingView>('POST', `/api/sharing/guests/${guest}/link`),
  allow: (guest: string, design: string, allowed: boolean) =>
    call<SharingView>(allowed ? 'PUT' : 'DELETE', `/api/sharing/guests/${guest}/designs/${design}`),
}

/** What the guest page asks on Cloudflare, besides `api.copy`. */
export const guestApi = {
  signIn: (token: string) => call('POST', '/api/session', token),
  me: () => call<Me>('GET', '/api/me'),
}
