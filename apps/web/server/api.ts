import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { z } from 'zod'
import { type Comment, CommentChange, Design, guestOf, NewComment, NewItem } from '../src/model/schema.ts'
import { sendFile } from './files.ts'
import { addNewItem } from './new-item.ts'
import { CloudError, copyOf, Picked, type Sharing } from './sharing.ts'
import { Conflict, NotFound, type Storage } from './storage.ts'

const MAX_BODY = 5_000_000

class TooLarge extends Error {}

async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new TooLarge('That is too large to save')
    chunks.push(chunk as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function send(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

function changed(comment: Comment, change: CommentChange): Comment {
  if ('state' in change) return { ...comment, state: change.state }
  if ('text' in change) {
    if (guestOf(comment)) throw new Conflict('A guest wrote this, so only they can say it another way')
    if (comment.replies.length > 0) throw new Conflict('This comment has a reply now, so add your own instead')
    return { ...comment, text: change.text }
  }
  // Claude only looks at open comments.
  return { ...comment, state: 'open', replies: [...comment.replies, { by: 'user', text: change.reply, at: new Date().toISOString() }] }
}

async function route(storage: Storage, sharing: Sharing | undefined, method: string, path: string, req: IncomingMessage) {
  if (method === 'GET' && path === '/api/home') return { flats: storage.flats(), designs: storage.designs(), items: storage.items() }

  if (method === 'GET' && path === '/api/designs') return storage.designs()

  if (method === 'POST' && path === '/api/items') return addNewItem(storage, NewItem.parse(await body(req)))

  const comment = path.match(/^\/api\/comments\/([a-z0-9-]+)$/)?.[1]
  if (method === 'POST' && comment) {
    const change = CommentChange.parse(await body(req))
    return storage.comments(storage.changeComment(comment, (c) => changed(c, change)).design)
  }

  if (method === 'GET' && path === '/api/messages') return storage.messages()
  const message = path.match(/^\/api\/messages\/([a-z0-9-]+)$/)?.[1]
  if (method === 'POST' && message) {
    storage.decide(message, z.object({ approve: z.boolean() }).parse(await body(req)).approve)
    return storage.messages()
  }

  const [, id, action] = path.match(/^\/api\/designs\/([a-z0-9-]+)(\/restore|\/open|\/comments|\/copy)?$/) ?? []
  if (id && action === '/comments') {
    if (method === 'GET') return storage.comments(id)
    if (method === 'POST') {
      storage.addComment(id, NewComment.parse(await body(req)))
      return storage.comments(id)
    }
  } else if (id && action === '/copy') {
    if (method === 'GET') return copyOf(storage, id)
  } else if (id && action) {
    if (method === 'POST' && action === '/restore') return storage.restoreDesign(id)
    if (method === 'POST') {
      storage.setOnScreen(id)
      return {}
    }
  } else if (id) {
    if (method === 'GET') return storage.design(id)
    if (method === 'DELETE') {
      storage.deleteDesign(id)
      return {}
    }
    if (method === 'PUT') {
      const { design, base } = z.object({ design: Design, base: z.number().int().min(0) }).parse(await body(req))
      if (design.id !== id) throw new NotFound('The design does not match its address')
      return { version: storage.saveDesign(design, base) }
    }
  }

  // The app in development is not the build that guests get.
  if (!sharing && method === 'GET' && path === '/api/sharing')
    return { ready: false, reason: 'Sharing works in the built app: run pnpm build, then pnpm start.' }
  if (sharing) {
    if (method === 'GET' && path === '/api/sharing') return sharing.view()
    const design = path.match(/^\/api\/sharing\/designs\/([a-z0-9-]+)$/)?.[1]
    if (method === 'POST' && design) return sharing.share(design, Picked.parse(await body(req)))
    if (method === 'DELETE' && design) return sharing.stop(design)
    if (method === 'POST' && path === '/api/sharing/guests')
      return sharing.addGuest(z.object({ name: z.string().trim().min(1).max(60) }).parse(await body(req)).name)
    const guest = path.match(/^\/api\/sharing\/guests\/([0-9a-f-]+(?:\/link|\/designs\/[a-z0-9-]+)?)$/)?.[1]
    if (guest) return sharing.changeGuest(method, guest)
  }
  throw new NotFound(`Nothing at ${path}`)
}

/**
 * The floor plan is private. Another website could reach this server by pointing its own name at this computer, or
 * could send to it from a page open in the same browser.
 */
export function fromElsewhere({ headers: { host = '', origin } }: IncomingMessage) {
  return !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || Boolean(origin && origin !== `http://${host}`)
}

/** Answers requests for data, models and pictures of comments. Returns false for anything else. */
export function handle(storage: Storage, req: IncomingMessage, res: ServerResponse, sharing?: Sharing): boolean {
  const path = (req.url ?? '/').split('?')[0]!
  const model = path.match(/^\/models\/([a-z0-9-]+\.(?:glb|webp))$/)?.[1]
  const [, folder, picture] = path.match(/^\/(comments|unread)\/([a-z0-9-]+\.(?:webp|jpg))$/) ?? []
  if (!model && !picture && !path.startsWith('/api/')) return false

  if (fromElsewhere(req)) {
    send(res, 403, { error: 'Requests from other sites are not allowed' })
    return true
  }
  if (model || picture) {
    const file = model ? join(storage.models, model) : join(folder === 'unread' ? storage.unread : storage.pictures, picture!)
    if (existsSync(file)) sendFile(req, res, file)
    else send(res, 404, { error: `Nothing at ${path}` })
    return true
  }
  route(storage, sharing, req.method ?? 'GET', path, req).then(
    (value) => send(res, 200, value),
    (error: unknown) => {
      const message = error instanceof z.ZodError ? z.prettifyError(error) : (error as Error).message
      if (error instanceof NotFound) send(res, 404, { error: message })
      else if (error instanceof Conflict) send(res, 409, { error: message })
      else if (error instanceof TooLarge) send(res, 413, { error: message })
      else if (error instanceof CloudError) send(res, 502, { error: message })
      else if (error instanceof z.ZodError || error instanceof SyntaxError) send(res, 400, { error: message })
      else {
        console.error(error)
        send(res, 500, { error: 'The server could not do that. Its log has the details.' })
      }
    },
  )
  return true
}
