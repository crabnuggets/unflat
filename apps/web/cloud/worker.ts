import type { D1Database, KVNamespace } from '@cloudflare/workers-types'

// What guests reach on Cloudflare: the shared copies, who may see them, and what guests wrote about them.
// It runs on the free plan, which allows 10 ms of work per request, so it passes copies, models and messages
// on without checking what is in them. The owner's computer does that.

export interface Env {
  DB: D1Database
  FILES: KVNamespace
  OWNER_KEY: string
  /** What guests call the owner. */
  OWNER: string
  /** The fingerprint of the build that this Worker and its page came from. */
  BUILD: string
  /** `FORMAT` in `server/sharing.ts`, as it was for that build. */
  FORMAT: string
  /** When the code of that build was last changed, in seconds. */
  CODE_TIME: string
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
  format: number
  updatedAt: string
}

/** What a guest wrote: a comment, or a reply on one of their own. It is never changed. */
export interface CloudMessage {
  id: string
  design: string
  /** The guest's name. */
  guest: string
  /** The comment that this is a reply on. */
  comment: string | null
  /** As the guest's page sent it. */
  body: string
  at: string
  /** An `Answer` as JSON. Only a comment has one, once the owner has read it and updated the design. */
  answer: string | null
}

/** What the owner lets a guest know about one of their comments. */
export interface Answer {
  state: 'open' | 'done' | 'resolved' | 'rejected'
  replies: { by: 'user' | 'claude'; text: string; at: string }[]
}

/** What a guest gets back of what they wrote. */
export type OwnMessage = Pick<CloudMessage, 'id' | 'comment' | 'body' | 'at' | 'answer'>

/** What the owner's computer gets to see. */
export interface CloudState {
  build: string
  format: number
  codeTime: number
  guests: CloudGuest[]
  shares: CloudShare[]
  messages: CloudMessage[]
}

/** The first line of a new copy. */
export interface About {
  name: string
  version: number
  format: number
  files: string[]
  answers: { id: string; answer: string }[]
}

/** What a guest gets to see about themselves. */
export interface Me {
  name: string
  owner: string
  designs: { id: string; name: string; updatedAt: string }[]
}

/** Only `pnpm cloud` makes these, so GitHub must not deploy a change to them: raise `FORMAT`. */
const TABLES = [
  `CREATE TABLE IF NOT EXISTS guests (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, opened_at TEXT
  )`,
  // Guests know a share by its own ID, because a design's ID can hold an old name of the design.
  // `build` holds the format of the copy. Before there were formats, a copy had to come from the same build.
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
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    guest TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
    design TEXT NOT NULL REFERENCES shares(design) ON DELETE CASCADE,
    comment TEXT REFERENCES messages(id) ON DELETE CASCADE,
    body TEXT NOT NULL, at TEXT NOT NULL, answer TEXT
  )`,
]

const COOKIE = '__Host-guest'
/** The longest that browsers keep a cookie. */
const COOKIE_AGE = 400 * 24 * 60 * 60
/** Limits, so that whoever finds a link cannot fill the free storage. */
const MESSAGES_A_DAY = 50
const MAX_TEXT = 20_000
const MAX_PICTURE = 1_000_000
const TYPES = { glb: 'model/gltf-binary', webp: 'image/webp', jpg: 'image/jpeg' }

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
    'SELECT shares.id, shares.name, updated_at AS updatedAt FROM access JOIN shares USING (design) WHERE guest = ? ORDER BY shares.name',
  )
    .bind(guest.id)
    .all<Me['designs'][number]>()
  return json({ name: guest.name, owner: env.OWNER, designs: results } satisfies Me)
}

const notShared = (env: Env) => new Refused(404, `${env.OWNER} is not sharing this design with you now.`)

async function copy(token: string, id: string, request: Request, env: Env) {
  const share = await env.DB.prepare(
    `SELECT shares.updated_at, shares.copy FROM guests JOIN access ON access.guest = guests.id JOIN shares USING (design)
     WHERE token = ? AND shares.id = ?`,
  )
    .bind(token, id)
    .first<{ updated_at: string; copy: string }>()
  if (!share) throw notShared(env)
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
  return stored(allowed && name, env)
}

async function stored(name: string | null, env: Env) {
  const file = name && (await env.FILES.get(name, 'arrayBuffer'))
  if (!file) throw new Refused(404, 'There is no such file')
  const type = TYPES[name.split('.')[1] as keyof typeof TYPES]
  return new Response(file, { headers: { ...SAFE, 'content-type': type, 'cache-control': 'private, max-age=31536000, immutable' } })
}

/** What this guest wrote about a design, and what the owner let them know about it. Never what others wrote. */
async function written(token: string, id: string, env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT messages.id, comment, body, at, answer FROM guests JOIN access ON access.guest = guests.id JOIN shares USING (design)
     LEFT JOIN messages ON messages.guest = guests.id AND messages.design = shares.design
     WHERE token = ? AND shares.id = ? ORDER BY at`,
  )
    .bind(token, id)
    .all<OwnMessage>()
  // Someone who may look but wrote nothing gets one empty row.
  if (results.length === 0) throw notShared(env)
  return json(results.filter((message) => message.id))
}

/** Keeps a comment, or a reply on one of the guest's own. The first line has the text, and the rest is the picture of a comment. */
async function write(token: string, id: string, request: Request, env: Env) {
  const sent = new Uint8Array(await request.arrayBuffer())
  const end = sent.indexOf(10)
  const picture = sent.subarray(end + 1)
  if (end > MAX_TEXT || picture.length > MAX_PICTURE) throw new Refused(413, 'That is too large to send.')
  const body = new TextDecoder().decode(sent.subarray(0, end))
  const { comment } = JSON.parse(body) as { comment: string | null }
  const jpeg = [0xff, 0xd8, 0xff].every((byte, i) => picture[i] === byte)
  if (comment ? picture.length > 0 : !jpeg) throw new Refused(400, 'A comment comes with a picture, and a reply without')

  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const guest = await env.DB.prepare(
    `SELECT design, (SELECT COUNT(*) FROM messages WHERE guest = guests.id AND at > ?) AS lately,
       EXISTS (SELECT 1 FROM messages WHERE id = ? AND guest = guests.id AND design = access.design AND answer IS NOT NULL) AS answered
     FROM guests JOIN access ON access.guest = guests.id JOIN shares USING (design) WHERE token = ? AND shares.id = ?`,
  )
    .bind(yesterday, comment, token, id)
    .first<{ design: string; lately: number; answered: number }>()
  if (!guest) throw notShared(env)
  if (comment && !guest.answered) throw new Refused(409, `${env.OWNER} has not answered this comment yet.`)
  if (guest.lately >= MESSAGES_A_DAY) throw new Refused(429, `That is a lot for one day. ${env.OWNER} can read these first.`)

  const message = crypto.randomUUID()
  const file = `${message}.jpg`
  if (!comment) await env.FILES.put(file, picture)
  const kept = await env.DB.batch([
    // Asks again who may write here, because the owner can shut them out while the picture is stored.
    env.DB.prepare(
      `INSERT INTO messages (id, guest, design, comment, body, at)
       SELECT ?, guest, design, ?, ?, ? FROM guests JOIN access ON access.guest = guests.id WHERE token = ? AND design = ?`,
    ).bind(message, comment, body, now(), token, guest.design),
    ...(comment ? [] : [env.DB.prepare('INSERT INTO files (name) VALUES (?)').bind(file)]),
  ])
  if (kept[0]!.meta.changes === 0) throw notShared(env)
  return written(token, id, env)
}

/** The picture of a guest's own comment. */
async function view(token: string, id: string, env: Env) {
  const own = await env.DB.prepare(
    `SELECT 1 FROM guests JOIN access ON access.guest = guests.id
     JOIN messages ON messages.guest = guests.id AND messages.design = access.design WHERE token = ? AND messages.id = ?`,
  )
    .bind(token, id)
    .first()
  return stored(own && `${id}.jpg`, env)
}

// For the owner's computer

async function state(env: Env) {
  const rows = async <T>(query: string) => (await env.DB.prepare(query).all<T>()).results
  const [guests, access, shares, messages] = await Promise.all([
    rows<Omit<CloudGuest, 'designs'>>('SELECT id, name, token, opened_at AS openedAt FROM guests ORDER BY created_at, id'),
    rows<{ guest: string; design: string }>('SELECT guest, design FROM access'),
    rows<CloudShare>('SELECT design, name, version, CAST(build AS INTEGER) AS format, updated_at AS updatedAt FROM shares ORDER BY name'),
    rows<CloudMessage>(
      'SELECT messages.id, design, name AS guest, comment, body, at, answer FROM messages JOIN guests ON guests.id = guest ORDER BY at',
    ),
  ])
  return json({
    build: env.BUILD,
    format: Number(env.FORMAT),
    codeTime: Number(env.CODE_TIME),
    guests: guests.map((g) => ({ ...g, designs: access.filter((a) => a.guest === g.id).map((a) => a.design) })),
    shares,
    messages,
  } satisfies CloudState)
}

/** Deletes the models that no shared design has any more, and the pictures of comments that are gone. */
async function tidy(env: Env) {
  const { results } = await env.DB.prepare(
    `DELETE FROM files WHERE name NOT IN (SELECT file FROM uses UNION ALL SELECT id || '.jpg' FROM messages) RETURNING name`,
  ).all<{ name: string }>()
  await Promise.all(results.map(({ name }) => env.FILES.delete(name)))
}

/** Replaces a shared copy, and what guests know about their comments. After the first line comes the text that guests get. */
async function share(design: string, request: Request, env: Env) {
  const body = await request.text()
  const line = body.indexOf('\n')
  const { name, version, format, files, answers } = JSON.parse(body.slice(0, line)) as About
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO shares (design, id, name, version, build, copy, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (design) DO UPDATE SET name = excluded.name, version = excluded.version, build = excluded.build,
           copy = excluded.copy, updated_at = excluded.updated_at`,
      ).bind(design, crypto.randomUUID(), name, version, String(format), body.slice(line + 1), now()),
      env.DB.prepare('DELETE FROM uses WHERE design = ?').bind(design),
      env.DB.prepare('INSERT INTO uses (design, file) SELECT ?, value FROM json_each(?)').bind(design, JSON.stringify(files)),
      env.DB.prepare(
        `UPDATE messages SET answer = given.value ->> 'answer' FROM json_each(?) AS given
         WHERE messages.id = given.value ->> 'id' AND design = ?`,
      ).bind(JSON.stringify(answers), design),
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
  } else if (at === 'GET pictures') return stored(`${id}.jpg`, env)
  else if (at === 'PUT shares') await share(id, request, env)
  // Shuts everyone out, so that nothing more comes in while the last messages are collected.
  else if (at === 'DELETE shares/access') await DB.prepare('DELETE FROM access WHERE design = ?').bind(id).run()
  else if (at === 'DELETE shares') {
    await DB.prepare('DELETE FROM shares WHERE design = ?').bind(id).run()
    await tidy(env)
  } else if (at === 'POST guests')
    await DB.prepare('INSERT INTO guests (id, name, token, created_at) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), await request.text(), newToken(), now())
      .run()
  else if (at === 'POST guests/link') await DB.prepare('UPDATE guests SET token = ? WHERE id = ?').bind(newToken(), id).run()
  else if (at === 'DELETE guests') {
    await DB.prepare('DELETE FROM guests WHERE id = ?').bind(id).run()
    await tidy(env)
  } else if (at === 'PUT guests/designs')
    await DB.prepare('INSERT OR IGNORE INTO access (guest, design) VALUES (?, ?)').bind(id, design).run()
  else if (at === 'DELETE guests/designs') await DB.prepare('DELETE FROM access WHERE guest = ? AND design = ?').bind(id, design).run()
  else if (at !== 'GET state') throw new Refused(404, 'There is nothing here')
  return state(env)
}

async function answer(request: Request, env: Env): Promise<Response> {
  const { method } = request
  const { pathname, origin } = new URL(request.url)
  if (pathname.startsWith('/api/owner/')) {
    if (!(await isOwner(request, env))) throw new Refused(401, 'Only the owner can do that')
    return own(method, pathname.slice('/api/owner/'.length), request, env)
  }
  // Or another site could sign someone in as a guest of its choice, or write in their name.
  if (method !== 'GET' && request.headers.get('origin') !== origin) throw new Refused(403, 'Requests from other sites are not allowed')
  if (method === 'POST' && pathname === '/api/session') return signIn(request, env)

  const token = tokenOf(request)
  if (!token) throw new Refused(401, `Open the link that ${env.OWNER} sent you.`)
  const [, id, what] = pathname.match(/^\/api\/designs\/([0-9a-f-]+)\/(copy|comments)$/) ?? []
  if (method === 'POST' && id && what === 'comments') return write(token, id, request, env)
  if (method !== 'GET') throw new Refused(404, 'There is nothing here')
  if (pathname === '/api/me') return me(token, env)
  if (id) return what === 'copy' ? copy(token, id, request, env) : written(token, id, env)
  const comment = pathname.match(/^\/comments\/([0-9a-f-]+)\.jpg$/)?.[1]
  if (comment) return view(token, comment, env)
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
