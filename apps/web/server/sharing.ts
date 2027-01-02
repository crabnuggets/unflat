import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { About, Answer, CloudMessage, CloudState, Env } from '../cloud/worker.ts'
import { type Comment, guestOf, Message, type Reply } from '../src/model/schema.ts'
import { snapshot, type SharedCopy } from '../src/model/snapshot.ts'
import type { SharingView } from '../src/state/api.ts'
import { repo } from './data-dir.ts'
import { Conflict, type Storage } from './storage.ts'

/** Written by `pnpm cloud`. Whoever has the key can change what guests see. */
export const Settings = z.object({ address: z.url(), key: z.string().min(1), owner: z.string().min(1) })
export type Settings = z.infer<typeof Settings>
export const settingsFile = (dir: string) => join(dir, 'cloud.json')

/**
 * The version of how the app and the guest page work together. They can come from different builds, but not from
 * different formats. Raise it when one of them cannot work with the other as it was before a change: to the copy, to
 * what guests write, to the Worker's answers or to its tables. A new field that the older one can do without is no
 * reason. GitHub does not deploy a new format, so the owner then has to run `pnpm cloud`.
 */
export const FORMAT = 1

export const bundle = join(repo, 'apps/web/dist/cloud')
export const builtFile = join(bundle, 'built.json')
/** What `pnpm build` wrote down about the guest page. The Worker gets it as it is. */
export type Built = Pick<Env, 'BUILD' | 'FORMAT' | 'CODE_TIME'>
export const builtNow = (): Built | null => (existsSync(builtFile) ? JSON.parse(readFileSync(builtFile, 'utf8')) : null)

/**
 * When the code that a build is made from was last changed, in seconds. Zero without Git. GitHub only has the last
 * commit, so there it is the time of that one.
 */
export function codeTime() {
  try {
    const args = ['log', '-1', '--format=%ct', '--', 'apps/web', 'pnpm-lock.yaml']
    return Number(execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  } catch {
    return 0
  }
}

/** Cloudflare refused, or could not be reached. */
export class CloudError extends Error {}

/** D1 stores at most 2 MB in one place. */
const MAX_COPY = 1_500_000
const UPLOADS_AT_ONCE = 4

/**
 * Whether this is the Unflat that the owner uses. A Git worktree, where `.git` is a file, or a test with its
 * own data folder must never change what guests see.
 */
export const ownersOwn = (checkout = repo) =>
  !process.env.UNFLAT_DATA && Boolean(statSync(join(checkout, '.git'), { throwIfNoEntry: false })?.isDirectory())

/** The copy of a saved design that a guest would get. */
export function copyOf(storage: Storage, id: string): { copy: SharedCopy; version: number } {
  const { design, version } = storage.design(id)
  const flat = storage.flats().find((f) => f.id === design.flat)!
  return { copy: snapshot(flat, design, new Map(storage.items().map((i) => [i.id, i]))), version }
}

/** Replies that go to guests, and ones that never do. A reply in neither list stays here until the owner has seen it. */
export const Picked = z.object({ send: z.array(z.string()), hold: z.array(z.string()) })
export type Picked = z.infer<typeof Picked>

/** Names a reply by all that is in it, so that one the owner has not seen cannot take its place. */
const keyOf = (comment: string, { by, text, at }: Reply) =>
  createHash('sha256')
    .update(JSON.stringify([comment, by, text, at]))
    .digest('hex')

/** Uploads copies of designs, changes who may see them, and collects what guests wrote. The cloud keeps the guest list. */
export class Sharing {
  private readonly storage: Storage
  private readonly dir: string
  private readonly format: number
  private readonly uploading = new Set<string>()

  constructor(storage: Storage, dir: string, format = FORMAT) {
    this.storage = storage
    this.dir = dir
    this.format = format
  }

  private settings(): Settings {
    const file = settingsFile(this.dir)
    if (!existsSync(file)) throw new Conflict('Sharing is not set up yet. The README has the steps.')
    const settings = Settings.parse(JSON.parse(readFileSync(file, 'utf8')))
    // Whatever the file says, because a copied data folder brings it along.
    if (!['localhost', '127.0.0.1'].includes(new URL(settings.address).hostname) && !ownersOwn())
      throw new Conflict('Sharing only works in the main checkout with its own data folder, so that a test cannot change what guests see.')
    return settings
  }

  private async cloud<T = CloudState>(
    method: string,
    path: string,
    body?: string | Uint8Array<ArrayBuffer>,
    read = (response: Response): Promise<unknown> => response.json(),
  ): Promise<T> {
    const { address, key } = this.settings()
    let response: Response
    let answer: unknown
    try {
      response = await fetch(new URL(`/api/owner/${path}`, address), {
        method,
        body,
        headers: { authorization: `Bearer ${key}` },
        // The key must not go anywhere else.
        redirect: 'error',
        signal: AbortSignal.timeout(60_000),
      })
      answer = await (response.ok ? read(response) : response.json())
    } catch (error) {
      console.error(error)
      throw new CloudError('Cloudflare did not answer. Check the internet connection and try again.')
    }
    if (!response.ok) throw new CloudError((answer as { error: string }).error)
    return answer as T
  }

  /** Takes in what guests wrote. Returns whether that is everything. */
  private async collect({ messages }: CloudState) {
    let all = true
    for (const { body, ...message } of messages) {
      if (!this.storage.lacksMessage(message)) continue
      const read = Message.safeParse({ ...JSON.parse(body), ...message })
      if (!read.success) {
        console.error(`Left out a message from a guest that is not valid: ${message.id}`)
        continue
      }
      try {
        const picture = message.comment
          ? null
          : await this.cloud<Uint8Array>('GET', `pictures/${message.id}`, undefined, (response) => response.bytes())
        this.storage.addMessage(read.data, picture)
      } catch (error) {
        if (!(error instanceof CloudError)) throw error
        // A picture can take a minute to get around on Cloudflare.
        all = false
      }
    }
    return all
  }

  /** Takes in the last messages, before something is deleted that they would go with. */
  private async collectLast(state: CloudState) {
    if (!(await this.collect(state)))
      throw new CloudError('The last comments could not be collected, so nothing is deleted yet. Try again in a minute.')
  }

  /** What a guest gets to know about their comment, or null while the owner has not read it. */
  private answerTo(message: string, cleared: Map<string, boolean>): Answer | null {
    const comment = this.storage.comment(message)
    if (!comment) return this.storage.isRejected(message) ? { state: 'rejected', replies: [] } : null
    const sent = (reply: Reply): reply is Answer['replies'][number] => reply.by !== 'guest' && cleared.get(keyOf(message, reply)) === true
    return { state: comment.state, replies: comment.replies.filter(sent) }
  }

  private answers(messages: CloudMessage[], design: string, cleared: Map<string, boolean>) {
    return messages
      .filter((m) => m.design === design && !m.comment)
      .flatMap(({ id, answer: before }) => {
        const answer = this.answerTo(id, cleared)
        return answer ? [{ id, answer: JSON.stringify(answer), before }] : []
      })
  }

  /** What the Share panel shows. */
  private async shown(state: CloudState): Promise<SharingView> {
    await this.collect(state)
    const { format, guests, shares, messages } = state
    const { address } = this.settings()
    const cleared = this.storage.cleared()
    const unseen = (comment: Comment) =>
      comment.replies.flatMap((reply) => {
        const key = keyOf(comment.id, reply)
        const { by, text } = reply
        return by === 'guest' || cleared.has(key) ? [] : [{ key, guest: guestOf(comment)!, number: comment.number, by, text }]
      })
    // Deleting a design asks for this, also when Cloudflare cannot be reached.
    this.storage.setShared([...shares.map((s) => s.design), ...this.uploading])
    return {
      ready: true,
      behind: state.codeTime < codeTime(),
      guests: guests.map(({ token, ...guest }) => ({ ...guest, link: `${address}/#${token}` })),
      shares: shares.map(({ format: from, ...share }) => ({
        ...share,
        outdated: from !== format,
        news: this.answers(messages, share.design, cleared).some(({ answer, before }) => answer !== before),
        replies: messages.flatMap((m) => (m.design === share.design && this.storage.comment(m.id)) || []).flatMap(unseen),
      })),
    }
  }

  async view(): Promise<SharingView> {
    try {
      this.settings()
    } catch (error) {
      if (error instanceof Conflict) return { ready: false, reason: error.message }
      throw error
    }
    return this.shown(await this.cloud('GET', 'state'))
  }

  /** Shares a design, or replaces the copy that guests see and tells them what became of their comments. */
  async share(id: string, { send, hold }: Picked = { send: [], hold: [] }) {
    const { copy, version } = copyOf(this.storage, id)
    this.settings()
    const before = this.storage.shared()
    this.uploading.add(id)
    try {
      this.storage.setShared([...before, id])
      const state = await this.publish(id, copy, version, send)
      this.storage.clear(send, true)
      this.storage.clear(hold, false)
      return await this.shown(state)
    } catch (error) {
      // Or a design that was never shared could not be deleted.
      if (!before.includes(id)) this.storage.setShared(this.storage.shared().filter((s) => s !== id))
      throw error
    } finally {
      this.uploading.delete(id)
    }
  }

  async publish(id: string, copy: SharedCopy, version: number, send: string[] = []): Promise<CloudState> {
    const files = new Map<string, Buffer<ArrayBuffer>>()
    const items = copy.items.map((item) => {
      const [model, picture] = ['glb', 'webp'].map((type) => {
        const path = join(this.storage.models, `${item.id}.${type}`)
        return existsSync(path) ? readFileSync(path) : null
      })
      const file = createHash('sha256')
        .update(model!)
        .update(picture ?? '')
        .digest('hex')
      files.set(`${file}.glb`, model!)
      if (picture) files.set(`${file}.webp`, picture)
      return { ...item, file }
    })
    const text = JSON.stringify({ copy: { ...copy, items }, version })
    if (Buffer.byteLength(text) > MAX_COPY) throw new Conflict('This design is too large to share.')

    // Before the upload, which can take minutes.
    const now = await this.cloud('GET', 'state')
    if (now.format > this.format) throw new Conflict('The guest page is too new for the Unflat that is running. Restart it, then share.')
    if (now.format !== this.format)
      throw new Conflict('The guest page is too old for this Unflat. Run pnpm build, then pnpm cloud, and share again.')
    const missing = await this.cloud<string[]>('POST', 'missing', JSON.stringify([...files.keys()]))
    const upload = async () => {
      for (let name = missing.pop(); name; name = missing.pop()) await this.cloud('PUT', `files/${name}`, files.get(name))
    }
    await Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, upload))
    const cleared = new Map([...send.map((key) => [key, true] as const), ...this.storage.cleared()])
    const answers = this.answers(now.messages, id, cleared).map(({ id, answer }) => ({ id, answer }))
    const about: About = { name: copy.design.name, version, format: this.format, files: [...files.keys()], answers }
    return this.cloud('PUT', `shares/${id}`, `${JSON.stringify(about)}\n${text}`)
  }

  /** Deletes the copy and its comments on Cloudflare. A guest keeps what is already open in their browser. */
  async stop(id: string) {
    await this.collectLast(await this.cloud('DELETE', `shares/${id}/access`))
    return this.shown(await this.cloud('DELETE', `shares/${id}`))
  }

  async addGuest(name: string) {
    return this.shown(await this.cloud('POST', 'guests', name))
  }

  /** Changes a guest: `link` gives them a new link, and `designs/<ID>` says whether they may see a design. */
  async changeGuest(method: string, path: string) {
    // What they wrote goes with them. A new link keeps them from writing more.
    if (method === 'DELETE' && !path.includes('/')) await this.collectLast(await this.cloud('POST', `guests/${path}/link`))
    return this.shown(await this.cloud(method, `guests/${path}`))
  }
}
