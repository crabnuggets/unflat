import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { CloudState } from '../cloud/worker.ts'
import { snapshot, type SharedCopy } from '../src/model/snapshot.ts'
import type { SharingView } from '../src/state/api.ts'
import { repo } from './data-dir.ts'
import { Conflict, type Storage } from './storage.ts'

/** Written by `pnpm cloud`. Whoever has the key can change what guests see. */
export const Settings = z.object({ address: z.url(), key: z.string().min(1), owner: z.string().min(1) })
export type Settings = z.infer<typeof Settings>
export const settingsFile = (dir: string) => join(dir, 'cloud.json')

export const bundle = join(repo, 'apps/web/dist/cloud')
export const builtNow = () => (existsSync(join(bundle, 'build.txt')) ? readFileSync(join(bundle, 'build.txt'), 'utf8') : null)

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

/** Uploads copies of designs, and changes who may see them. The cloud keeps the guest list. */
export class Sharing {
  private readonly storage: Storage
  private readonly dir: string
  private readonly build: () => string | null
  /** The build that this process runs. */
  private readonly running: string | null
  private readonly uploading = new Set<string>()

  constructor(storage: Storage, dir: string, build = builtNow) {
    this.storage = storage
    this.dir = dir
    this.build = build
    this.running = build()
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

  private async cloud<T = CloudState>(method: string, path: string, body?: string | Uint8Array<ArrayBuffer>): Promise<T> {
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
      answer = await response.json()
    } catch (error) {
      console.error(error)
      throw new CloudError('Cloudflare did not answer. Check the internet connection and try again.')
    }
    if (!response.ok) throw new CloudError((answer as { error: string }).error)
    return answer as T
  }

  /** What the Share panel shows. */
  private shown({ build, guests, shares }: CloudState): SharingView {
    const { address } = this.settings()
    // Deleting a design asks for this, also when Cloudflare cannot be reached.
    this.storage.setShared([...shares.map((s) => s.design), ...this.uploading])
    return {
      ready: true,
      guests: guests.map(({ token, ...guest }) => ({ ...guest, link: `${address}/#${token}` })),
      shares: shares.map(({ build: from, ...share }) => ({ ...share, outdated: from !== build })),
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

  /** Shares a design, or replaces the copy that guests see. */
  async share(id: string) {
    const { copy, version } = copyOf(this.storage, id)
    this.settings()
    const before = this.storage.shared()
    this.uploading.add(id)
    try {
      this.storage.setShared([...before, id])
      const state = await this.publish(id, copy, version)
      return this.shown(state)
    } catch (error) {
      // Or a design that was never shared could not be deleted.
      if (!before.includes(id)) this.storage.setShared(this.storage.shared().filter((s) => s !== id))
      throw error
    } finally {
      this.uploading.delete(id)
    }
  }

  async publish(id: string, copy: SharedCopy, version: number): Promise<CloudState> {
    const build = this.build()
    if (!build || build !== this.running) throw new Conflict('Unflat was built again after it started. Restart it, then share.')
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
    if ((await this.cloud('GET', 'state')).build !== build)
      throw new Conflict('The guest page on Cloudflare is from another build of Unflat. Run pnpm cloud, then share.')
    const missing = await this.cloud<string[]>('POST', 'missing', JSON.stringify([...files.keys()]))
    const upload = async () => {
      for (let name = missing.pop(); name; name = missing.pop()) await this.cloud('PUT', `files/${name}`, files.get(name))
    }
    await Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, upload))
    const about = { name: copy.design.name, version, build, files: [...files.keys()] }
    return this.cloud('PUT', `shares/${id}`, `${JSON.stringify(about)}\n${text}`)
  }

  /** Deletes the copy. A guest keeps what is already open in their browser. */
  async stop(id: string) {
    return this.shown(await this.cloud('DELETE', `shares/${id}`))
  }

  async addGuest(name: string) {
    return this.shown(await this.cloud('POST', 'guests', name))
  }

  /** Changes a guest: `link` gives them a new link, and `designs/<ID>` says whether they may see a design. */
  async changeGuest(method: string, path: string) {
    return this.shown(await this.cloud(method, `guests/${path}`))
  }
}
