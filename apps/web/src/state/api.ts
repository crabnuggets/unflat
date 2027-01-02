import type { Me, OwnMessage } from '../../cloud/worker.ts'
import type { Comment, CommentChange, Design, DesignSummary, Flat, Item, Message, NewComment, NewItem } from '../model/schema.ts'
import type { SharedCopy } from '../model/snapshot.ts'

export class SaveConflict extends Error {}

async function call<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  const response = await fetch(path, {
    method,
    keepalive,
    headers: body === undefined || body instanceof Blob ? undefined : { 'content-type': 'application/json' },
    body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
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
      /** The guest page is older than the code on this computer. */
      behind: boolean
      guests: { id: string; name: string; link: string; openedAt: string | null; designs: string[] }[]
      shares: {
        design: string
        name: string
        version: number
        updatedAt: string
        /** The guest page has changed since this copy was made. */
        outdated: boolean
        /** An update would tell guests something about their comments. */
        news: boolean
        /** Replies on guests' comments that the owner has not sent or held back. */
        replies: { key: string; guest: string; number: number; by: 'user' | 'claude'; text: string }[]
      }[]
    }

export const api = {
  home: () => call<Home>('GET', '/api/home'),
  design: (id: string) => call<{ design: Design; version: number }>('GET', `/api/designs/${id}`),
  /** What a guest would get of it. */
  copy: (id: string) => call<{ copy: SharedCopy; version: number }>('GET', `/api/designs/${id}/copy`),
  designs: () => call<DesignSummary[]>('GET', '/api/designs'),
  /** Says that this is the design the user is looking at. */
  open: (id: string) => call('POST', `/api/designs/${id}/open`),
  save: (design: Design, base: number, leaving = false) =>
    call<{ version: number }>('PUT', `/api/designs/${design.id}`, { design, base }, leaving),
  remove: (id: string) => call('DELETE', `/api/designs/${id}`),
  restore: (id: string) => call<{ design: Design; version: number }>('POST', `/api/designs/${id}/restore`),
  /** Every one of these gives all the comments of the design. */
  comments: (design: string) => call<Comment[]>('GET', `/api/designs/${design}/comments`),
  addComment: (design: string, comment: NewComment) => call<Comment[]>('POST', `/api/designs/${design}/comments`, comment),
  changeComment: (id: string, change: CommentChange) => call<Comment[]>('POST', `/api/comments/${id}`, change),
  /** Both give everything from guests, on any design, that the owner still has to read. */
  messages: () => call<Message[]>('GET', '/api/messages'),
  decide: (message: string, approve: boolean) => call<Message[]>('POST', `/api/messages/${message}`, { approve }),
  addItem: (item: NewItem) => call<Item>('POST', '/api/items', item),
  /** Every one of these gives the whole view, and collects what guests wrote. */
  sharing: () => call<SharingView>('GET', '/api/sharing'),
  /** Replies are named by their keys. */
  share: (design: string, replies: { send: string[]; hold: string[] }) =>
    call<SharingView>('POST', `/api/sharing/designs/${design}`, replies),
  stopSharing: (design: string) => call<SharingView>('DELETE', `/api/sharing/designs/${design}`),
  addGuest: (name: string) => call<SharingView>('POST', '/api/sharing/guests', { name }),
  removeGuest: (guest: string) => call<SharingView>('DELETE', `/api/sharing/guests/${guest}`),
  newLink: (guest: string) => call<SharingView>('POST', `/api/sharing/guests/${guest}/link`),
  allow: (guest: string, design: string, allowed: boolean) =>
    call<SharingView>(allowed ? 'PUT' : 'DELETE', `/api/sharing/guests/${guest}/designs/${design}`),
}

/** What a guest writes, as `Message` has it. */
const written = (message: Pick<Message, 'text' | 'comment' | 'pin'>) => JSON.stringify(message)

/** What the guest page asks on Cloudflare, besides `api.copy`. */
export const guestApi = {
  signIn: (token: string) => call('POST', '/api/session', token),
  me: () => call<Me>('GET', '/api/me'),
  /** Every one of these gives all that this guest wrote about the design. */
  comments: (design: string) => call<OwnMessage[]>('GET', `/api/designs/${design}/comments`),
  addComment: async (design: string, { picture, text, ...pin }: NewComment) => {
    const file = await (await fetch(picture)).blob()
    return call<OwnMessage[]>('POST', `/api/designs/${design}/comments`, new Blob([written({ text, comment: null, pin }), '\n', file]))
  },
  reply: (design: string, comment: string, text: string) =>
    call<OwnMessage[]>('POST', `/api/designs/${design}/comments`, new Blob([written({ text, comment, pin: null }), '\n'])),
}
