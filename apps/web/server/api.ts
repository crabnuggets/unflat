import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { z } from 'zod'
import { boxModel } from '../src/model/box-model.ts'
import { Design, Item, NewItem } from '../src/model/schema.ts'
import { sendFile } from './files.ts'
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

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'item'

async function route(storage: Storage, method: string, path: string, req: IncomingMessage) {
  if (method === 'GET' && path === '/api/home')
    return { flats: storage.flats(), designs: storage.designs(), items: storage.items() }

  if (method === 'POST' && path === '/api/items') {
    const input = NewItem.parse(await body(req))
    const taken = new Set(storage.items().map((item) => item.id))
    let id = slug(input.name)
    for (let n = 2; taken.has(id); n++) id = `${slug(input.name)}-${n}`
    const item = Item.parse({ ...input, id, mount: 'floor', slots: { body: input.finish }, placeholder: true })
    storage.addItem(item, boxModel(item.size))
    return item
  }

  const [, id, action] = path.match(/^\/api\/designs\/([a-z0-9-]+)(\/restore)?$/) ?? []
  if (id && action) {
    if (method === 'POST') return storage.restoreDesign(id)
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
  throw new NotFound(`Nothing at ${path}`)
}

/** Answers `/api` and `/models` requests. Returns false for anything else. */
export function handle(storage: Storage, req: IncomingMessage, res: ServerResponse): boolean {
  const path = (req.url ?? '/').split('?')[0]!
  const model = path.match(/^\/models\/([a-z0-9-]+\.(?:glb|webp))$/)?.[1]
  if (!model && !path.startsWith('/api/')) return false

  // The floor plan is private. Another website could reach this server by pointing its own name at this
  // computer, or could post to it from a page open in the same browser.
  const { host = '', origin } = req.headers
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (origin && origin !== `http://${host}`)) {
    send(res, 403, { error: 'Requests from other sites are not allowed' })
    return true
  }
  if (model) {
    const file = join(storage.models, model)
    if (existsSync(file)) sendFile(req, res, file)
    else send(res, 404, { error: `No model called ${model}` })
    return true
  }
  route(storage, req.method ?? 'GET', path, req).then(
    (value) => send(res, 200, value),
    (error: unknown) => {
      const message = error instanceof z.ZodError ? z.prettifyError(error) : (error as Error).message
      if (error instanceof NotFound) send(res, 404, { error: message })
      else if (error instanceof Conflict) send(res, 409, { error: message })
      else if (error instanceof TooLarge) send(res, 413, { error: message })
      else if (error instanceof z.ZodError || error instanceof SyntaxError) send(res, 400, { error: message })
      else {
        console.error(error)
        send(res, 500, { error: 'The server could not do that. Its log has the details.' })
      }
    },
  )
  return true
}
