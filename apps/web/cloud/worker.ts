import type { D1Database, KVNamespace } from '@cloudflare/workers-types'

// What guests reach on Cloudflare: the shared copies, who may see them, and nothing else. It runs on the
// free plan, which allows 10 ms of work per request, so it passes copies and models on without reading them.

export interface Env {
  DB: D1Database
  FILES: KVNamespace
  OWNER_KEY: string
  /** What guests call the owner. */
  OWNER: string
  /** The fingerprint of the build that this Worker and its page came from. */
  BUILD: string
}

export interface CloudGuest {
  id: string
  name: string
  token: string
  openedAt: string | null
  /** The designs they may see. */
  designs: string[]
}

export interface CloudShare {
  design: string
  name: string
  version: number
  build: string
  updatedAt: string
}

/** What the owner's computer gets to see. */
export interface CloudState {
  build: string
  guests: CloudGuest[]
  shares: CloudShare[]
}

/** What a guest gets to see about themselves. */
export interface Me {
  name: string
  owner: string
  designs: { id: string; name: string }[]
}

const TABLES = [
  `CREATE TABLE IF NOT EXISTS guests (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, opened_at TEXT
  )`,
  // Guests know a share by its own ID, because a design's ID can hold an old name of the design.
  `CREATE TABLE IF NOT EXISTS shares (
    design TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, version INTEGER NOT NULL,
    build TEXT NOT NULL, copy TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS access (
    guest TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
    design TEXT NOT NULL REFERENCES shares(design) ON DELETE CASCADE,
    PRIMARY KEY (guest, design)
  )`,
  'CREATE TABLE IF NOT EXISTS files (name TEXT PRIMARY KEY)',
  `CREATE TABLE IF NOT EXISTS uses (
    design TEXT NOT NULL REFERENCES shares(design) ON DELETE CASCADE,
    file TEXT NOT NULL REFERENCES files(name),
    PRIMARY KEY (design, file)
  )`,
]

const COOKIE = '__Host-guest'
/** The longest that browsers keep a cookie. */
const COOKIE_AGE = 400 * 24 * 60 * 60
const TYPES = { glb: 'model/gltf-binary', webp: 'image/webp' }

class Refused extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const SAFE = {
  'content-security-policy': "default-src 'none'",
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
}

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(value, { status, headers: { 'cache-control': 'no-store', ...SAFE, ...headers } })

const now = () => new Date().toISOString()

const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, '0')).join('')

async function digest(text: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).join()
}

/** Compares digests, so the time it takes says nothing about the key. */
const isOwner = async (request: Request, env: Env) =>
  Boolean(env.OWNER_KEY) && (await digest(request.headers.get('authorization') ?? '')) === (await digest(`Bearer ${env.OWNER_KEY}`))

// For guests

const tokenOf = (request: Request) => request.headers.get('cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{64})(?:;|$)`))?.[1]

const oldLink = (env: Env) => new Refused(401, `This link does not work any more. Ask ${env.OWNER} for a new one.`)

/** Swaps the secret in a guest's link for a cookie. A new link always replaces the old cookie. */
async function signIn(request: Request, env: Env) {
  // Or another site could sign someone in as a guest of its choice.
  if (request.headers.get('origin') !== new URL(request.url).origin) throw new Refused(403, 'Requests from other sites are not allowed')
  const token = String(await request.json().catch(() => ''))
  const guest = await env.DB.prepare('SELECT 1 FROM guests WHERE token = ?').bind(token).first()
  if (!guest) throw oldLink(env)
  const cookie = `${COOKIE}=${token}; Max-Age=${COOKIE_AGE}; Path=/; HttpOnly; Secure; SameSite=Lax`
  return json({}, 200, { 'set-cookie': cookie })
}

/** The page asks this once per visit, which is how the owner sees when each guest last looked. */
async function me(token: string, env: Env) {
  const guest = await env.DB.prepare('UPDATE guests SET opened_at = ? WHERE token = ? RETURNING id, name')
    .bind(now(), token)
    .first<{ id: string; name: string }>()
  if (!guest) throw oldLink(env)
  const { results } = await env.DB.prepare(
    'SELECT shares.id, shares.name FROM access JOIN shares USING (design) WHERE guest = ? ORDER BY shares.name',
  )
    .bind(guest.id)
    .all<{ id: string; name: string }>()
  return json({ name: guest.name, owner: env.OWNER, designs: results } satisfies Me)
}

async function copy(token: string, id: string, request: Request, env: Env) {
  const share = await env.DB.prepare(
    `SELECT shares.updated_at, shares.copy FROM guests JOIN access ON access.guest = guests.id JOIN shares USING (design)
     WHERE token = ? AND shares.id = ?`,
  )
    .bind(token, id)
    .first<{ updated_at: string; copy: string }>()
  if (!share) throw new Refused(404, `${env.OWNER} is not sharing this design with you now.`)
  const etag = `"${share.updated_at}"`
  const headers = { ...SAFE, etag, 'cache-control': 'private, no-cache', 'content-type': 'application/json' }
  // Cloudflare marks the tag as weak when it compresses the answer.
  if (request.headers.get('if-none-match')?.replace(/^W\//, '') === etag) return new Response(null, { status: 304, headers })
  return new Response(share.copy, { headers })
}

/** A model or its picture. Its name comes from its contents, so a browser never has to ask twice. */
async function model(token: string, name: string, env: Env) {
  const allowed = await env.DB.prepare(
    `SELECT 1 FROM guests JOIN access ON access.guest = guests.id JOIN uses USING (design) WHERE token = ? AND file = ? LIMIT 1`,
  )
    .bind(token, name)
    .first()
  const file = allowed && (await env.FILES.get(name, 'arrayBuffer'))
  if (!file) throw new Refused(404, 'There is no such file')
  const type = TYPES[name.split('.')[1] as keyof typeof TYPES]
  return new Response(file, { headers: { ...SAFE, 'content-type': type, 'cache-control': 'private, max-age=31536000, immutable' } })
}

// For the owner's computer

async function state(env: Env) {
  const rows = async <T>(query: string) => (await env.DB.prepare(query).all<T>()).results
  const [guests, access, shares] = await Promise.all([
    rows<Omit<CloudGuest, 'designs'>>('SELECT id, name, token, opened_at AS openedAt FROM guests ORDER BY created_at, id'),
    rows<{ guest: string; design: string }>('SELECT guest, design FROM access'),
    rows<CloudShare>('SELECT design, name, version, build, updated_at AS updatedAt FROM shares ORDER BY name'),
  ])
  return json({
    build: env.BUILD,
    guests: guests.map((g) => ({ ...g, designs: access.filter((a) => a.guest === g.id).map((a) => a.design) })),
    shares,
  } satisfies CloudState)
}

/** Deletes the models that no shared design has any more. */
async function tidy(env: Env) {
  const { results } = await env.DB.prepare('DELETE FROM files WHERE name NOT IN (SELECT file FROM uses) RETURNING name').all<{
    name: string
  }>()
  await Promise.all(results.map(({ name }) => env.FILES.delete(name)))
}

/** Replaces a shared copy. The first line says what it is, and the rest is the text that guests get. */
async function share(design: string, request: Request, env: Env) {
  const body = await request.text()
  const line = body.indexOf('\n')
  const { name, version, build, files } = JSON.parse(body.slice(0, line)) as {
    name: string
    version: number
    build: string
    files: string[]
  }
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO shares (design, id, name, version, build, copy, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (design) DO UPDATE SET name = excluded.name, version = excluded.version, build = excluded.build,
           copy = excluded.copy, updated_at = excluded.updated_at`,
      ).bind(design, crypto.randomUUID(), name, version, build, body.slice(line + 1), now()),
      env.DB.prepare('DELETE FROM uses WHERE design = ?').bind(design),
      env.DB.prepare('INSERT INTO uses (design, file) SELECT ?, value FROM json_each(?)').bind(design, JSON.stringify(files)),
    ])
  } catch (error) {
    if (!String(error).includes('FOREIGN KEY')) throw error
    throw new Refused(409, 'Some models did not reach Cloudflare. Try again.')
  }
  await tidy(env)
}

async function own(method: string, path: string, request: Request, env: Env): Promise<Response> {
  const { DB } = env
  const [kind, id = '', more, design] = path.split('/')
  const at = `${method} ${kind}${more ? `/${more}` : ''}`
  if (at === 'POST tables') await DB.batch(TABLES.map((table) => DB.prepare(table)))
  else if (at === 'POST missing') {
    const { results } = await DB.prepare('SELECT value FROM json_each(?) WHERE value NOT IN (SELECT name FROM files)')
      .bind(await request.text())
      .all<{ value: string }>()
    return json(results.map((row) => row.value))
  } else if (at === 'PUT files') {
    await env.FILES.put(id, await request.arrayBuffer())
    await DB.prepare('INSERT OR IGNORE INTO files (name) VALUES (?)').bind(id).run()
    return json({})
  } else if (at === 'PUT shares') await share(id, request, env)
  else if (at === 'DELETE shares') {
    await DB.prepare('DELETE FROM shares WHERE design = ?').bind(id).run()
    await tidy(env)
  } else if (at === 'POST guests')
    await DB.prepare('INSERT INTO guests (id, name, token, created_at) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), await request.text(), newToken(), now())
      .run()
  else if (at === 'POST guests/link') await DB.prepare('UPDATE guests SET token = ? WHERE id = ?').bind(newToken(), id).run()
  else if (at === 'DELETE guests') await DB.prepare('DELETE FROM guests WHERE id = ?').bind(id).run()
  else if (at === 'PUT guests/designs')
    await DB.prepare('INSERT OR IGNORE INTO access (guest, design) VALUES (?, ?)').bind(id, design).run()
  else if (at === 'DELETE guests/designs') await DB.prepare('DELETE FROM access WHERE guest = ? AND design = ?').bind(id, design).run()
  else if (at !== 'GET state') throw new Refused(404, 'There is nothing here')
  return state(env)
}

async function answer(request: Request, env: Env): Promise<Response> {
  const { method } = request
  const { pathname } = new URL(request.url)
  if (pathname.startsWith('/api/owner/')) {
    if (!(await isOwner(request, env))) throw new Refused(401, 'Only the owner can do that')
    return own(method, pathname.slice('/api/owner/'.length), request, env)
  }
  if (method === 'POST' && pathname === '/api/session') return signIn(request, env)
  if (method !== 'GET' || !/^\/(api|models)\//.test(pathname)) throw new Refused(404, 'There is nothing here')

  const token = tokenOf(request)
  if (!token) throw new Refused(401, `Open the link that ${env.OWNER} sent you.`)
  if (pathname === '/api/me') return me(token, env)
  const id = pathname.match(/^\/api\/designs\/([0-9a-f-]+)\/copy$/)?.[1]
  if (id) return copy(token, id, request, env)
  const name = pathname.match(/^\/models\/([0-9a-f]{64}\.(?:glb|webp))$/)?.[1]
  if (name) return model(token, name, env)
  throw new Refused(404, 'There is nothing here')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await answer(request, env)
    } catch (error) {
      if (error instanceof Refused) return json({ error: error.message }, error.status)
      console.error(error)
      return json({ error: 'That did not work. Try again later.' }, 500)
    }
  },
}
