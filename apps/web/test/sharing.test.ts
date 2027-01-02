import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { convertV4MiniflareOptions, Miniflare } from 'miniflare'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Me, OwnMessage } from '../cloud/worker.ts'
import { FORMAT, ownersOwn, settingsFile, Sharing } from '../server/sharing.ts'
import type { Storage } from '../server/storage.ts'
import { SharedCopy } from '../src/model/snapshot.ts'
import { threads } from '../src/model/threads.ts'
import { designOf, items, sampleFlat, spot, temporaryStorage } from './fixtures.ts'

// The Worker is a separate program, which is slow when the computer is busy.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 30_000 })

const KEY = 'the-key'
let worker: Miniflare
let address: string

beforeAll(async () => {
  worker = new Miniflare(
    // The newer form of these options is made for tools like Wrangler, and much longer.
    convertV4MiniflareOptions({
      modules: true,
      script: stripTypeScriptTypes(readFileSync(join(import.meta.dirname, '../cloud/worker.ts'), 'utf8')),
      compatibilityDate: '2026-12-17',
      d1Databases: ['DB'],
      kvNamespaces: ['FILES'],
      bindings: { OWNER: 'Alex', OWNER_KEY: KEY, BUILD: 'another', FORMAT: String(FORMAT), CODE_TIME: '0' },
    }),
  )
  address = (await worker.ready).origin
  await fetch(`${address}/api/owner/tables`, { method: 'POST', headers: { authorization: `Bearer ${KEY}` } })
})
afterAll(() => worker.dispose())

let storage: Storage
let sharing: Sharing

const connect = (to = address, format = FORMAT) => {
  const dir = dirname(storage.models)
  writeFileSync(settingsFile(dir), JSON.stringify({ address: to, key: KEY, owner: 'Alex' }))
  return new Sharing(storage, dir, format)
}

async function view() {
  const now = await sharing.view()
  if (!now.ready) throw new Error(now.reason)
  return now
}

beforeEach(() => {
  // As in a test or a worktree, wherever this runs.
  vi.stubEnv('UNFLAT_DATA', 'temporary')
  storage = temporaryStorage()
  storage.saveFlat(sampleFlat)
  for (const id of ['sofa-linen-oak', 'coffee-oak-round']) storage.addItem(items.get(id)!, Buffer.from(`model of ${id}`))
  storage.saveDesign({ ...designOf(spot('sofa', 'sofa-linen-oak', [500, 1900])), id: 'one', name: 'One' }, 0)
  const two = designOf(spot('sofa', 'sofa-linen-oak', [500, 1900]), spot('coffee', 'coffee-oak-round', [1500, 1900]))
  storage.saveDesign({ ...two, id: 'two', name: 'Two' }, 0)
  sharing = connect()
})

// With the storage of the test itself, because this also collects the comments that are left.
afterEach(async () => {
  sharing = connect()
  const { guests, shares } = await view()
  for (const guest of guests) await sharing.changeGuest('DELETE', guest.id)
  for (const share of shares) await sharing.stop(share.design)
})

/** Adds a guest who may see these designs. */
async function invite(name: string, ...designs: string[]) {
  await sharing.addGuest(name)
  const { id, link } = (await view()).guests.at(-1)!
  for (const design of designs) await sharing.changeGuest('PUT', `${id}/designs/${design}`)
  return { id, link }
}

const open = (link: string, origin = address) =>
  fetch(`${address}/api/session`, { method: 'POST', headers: { origin }, body: JSON.stringify(link.split('#')[1]) })

/** What a guest's browser gets after opening their link. */
async function browse(link: string) {
  const cookie = (await open(link)).headers.get('set-cookie')!.split(';')[0]!
  return (path: string, body?: BodyInit, origin = address) =>
    fetch(address + path, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { cookie, origin }, body })
}

/** The designs and models that a guest can get. */
async function seen(get: Awaited<ReturnType<typeof browse>>) {
  const me = (await (await get('/api/me')).json()) as Me
  const copies = await Promise.all((me.designs ?? []).map(async ({ id }) => (await get(`/api/designs/${id}/copy`)).json()))
  return { me, copies, models: copies.flatMap(({ copy }) => copy.items.map((item: any) => `/models/${item.file}.glb`)) }
}

describe('a guest', () => {
  it('sees the designs they may see, with their furniture, and no others', async () => {
    await sharing.share('one')
    await sharing.share('two')
    const mum = await browse((await invite('Mum', 'one')).link)
    const dad = await browse((await invite('Dad', 'one', 'two')).link)

    const { me, copies, models } = await seen(mum)
    expect(me).toMatchObject({ name: 'Mum', owner: 'Alex', designs: [{ name: 'One' }] })
    expect(copies).toMatchObject([{ version: 1, copy: { design: { name: 'One' } } }])
    expect(await (await mum(models[0])).text()).toBe('model of sofa-linen-oak')

    const both = await seen(dad)
    const two = both.me.designs.find((d) => d.name === 'Two')!
    expect((await mum(`/api/designs/${two.id}/copy`)).status).toBe(404)
    const coffee = both.models.find((path) => !models.includes(path))!
    expect((await dad(coffee)).status).toBe(200)
    expect((await mum(coffee)).status).toBe(404)
  })

  it('gets nothing without a link, or from another site', async () => {
    await sharing.share('one')
    const { link } = await invite('Mum', 'one')
    const { me, models } = await seen(await browse(link))
    for (const path of ['/api/me', `/api/designs/${me.designs[0]!.id}/copy`, models[0]!, '/api/owner/state'])
      expect((await fetch(address + path)).status).toBe(401)
    expect((await fetch(`${address}/api/owner/state`, { headers: { authorization: 'Bearer wrong' } })).status).toBe(401)
    expect((await open(`${address}/#${'0'.repeat(64)}`)).status).toBe(401)
    expect((await open(link, 'https://evil.example')).status).toBe(403)
  })

  it('is shut out at once by a new link, by removing them, and when sharing stops', async () => {
    await sharing.share('one')
    const mum = await invite('Mum', 'one')
    const old = await browse(mum.link)
    await sharing.changeGuest('POST', `${mum.id}/link`)
    expect((await old('/api/me')).status).toBe(401)

    const { link } = (await view()).guests[0]!
    const get = await browse(link)
    const { me, models } = await seen(get)
    await sharing.stop('one')
    expect((await seen(get)).me.designs).toEqual([])
    expect((await get(`/api/designs/${me.designs[0]!.id}/copy`)).status).toBe(404)
    expect((await get(models[0])).status).toBe(404)

    await sharing.changeGuest('DELETE', mum.id)
    expect((await get('/api/me')).status).toBe(401)
    expect((await open(link)).status).toBe(401)
  })

  it('never gets a secret back, or the ID of a design', async () => {
    await sharing.share('one')
    const { link } = await invite('Mum', 'one')
    const get = await browse(link)
    const { me } = await seen(get)
    const copy = await get(`/api/designs/${me.designs[0]!.id}/copy`)
    const said = [await (await open(link)).text(), JSON.stringify(me), await copy.text(), JSON.stringify([...copy.headers])].join()
    for (const secret of [link.split('#')[1]!, KEY, '"one"']) expect(said).not.toContain(secret)
  })
})

describe('the owner', () => {
  it('replaces the copy, and keeps only the models that a shared design uses', async () => {
    await sharing.share('one')
    await sharing.share('two')
    const get = await browse((await invite('Dad', 'one', 'two')).link)
    const { models } = await seen(get)
    const files = async () => (await (await worker.getKVNamespace('FILES')).list()).keys.map((key) => key.name)
    expect(await files()).toHaveLength(2)

    storage.saveDesign({ ...storage.design('two').design, spots: [], name: 'Empty' }, 1)
    expect((await sharing.share('two')).ready && (await view()).shares).toMatchObject([{ name: 'Empty', version: 2 }, { name: 'One' }])
    expect(await files()).toEqual([models[0]!.slice('/models/'.length)])
    expect((await seen(get)).copies).toMatchObject([{ version: 2, copy: { items: [] } }, { version: 1 }])
  })

  it('cannot share with a guest page of another format', async () => {
    await expect(connect(address, FORMAT - 1).share('one')).rejects.toThrow('Restart')
    await expect(connect(address, FORMAT + 1).share('one')).rejects.toThrow('pnpm cloud')
    // It was not shared, so it can be deleted.
    storage.deleteDesign('one')
    expect((await view()).shares).toEqual([])
  })

  it('cannot delete a design that guests can see', async () => {
    await sharing.share('one')
    expect(() => storage.deleteDesign('one')).toThrow('Stop sharing')
    await sharing.stop('one')
    storage.deleteDesign('one')
  })
})

describe('a comment from a guest', () => {
  const pin = { on: { kind: 'floor' }, room: 'living', point: [1000, 1000, 0], from: [3000, 3000, 1600] }
  const PICTURE = '\xff\xd8\xff and the view'
  const said = (text: string, picture = PICTURE) =>
    Buffer.concat([Buffer.from(`${JSON.stringify({ text, comment: null, pin })}\n`), Buffer.from(picture, 'latin1')])
  const again = (comment: string, text: string) => `${JSON.stringify({ text, comment, pin: null })}\n`

  /** Someone who may see the design "one". */
  async function guest(name: string) {
    const { id, link } = await invite(name, 'one')
    const get = await browse(link)
    const [design] = ((await (await get('/api/me')).json()) as Me).designs
    const path = `/api/designs/${design!.id}/comments`
    const own = async () => threads('one', (await (await get(path)).json()) as OwnMessage[])
    return { id, get, path, own, write: (body: BodyInit, origin?: string) => get(path, body, origin) }
  }
  const update = async (choice: (keys: string[]) => { send: string[]; hold: string[] } = (send) => ({ send, hold: [] })) => {
    const [share] = (await view()).shares
    return sharing.share('one', choice(share!.replies.map((r) => r.key)))
  }
  const reply = (id: string, by: 'user' | 'claude', text: string) =>
    storage.changeComment(id, (c) => ({ ...c, replies: [...c.replies, { by, text, at: new Date().toISOString() }] }))
  const pictures = (folder: string) => readdirSync(folder).map((file) => readFileSync(join(folder, file), 'latin1'))

  beforeEach(() => sharing.share('one'))

  it('waits for the owner, and is then a comment like any other', async () => {
    const mum = await guest('Mum')
    expect((await mum.write(said('A warmer floor?'))).status).toBe(200)
    expect(await mum.own()).toMatchObject([{ number: 1, text: 'A warmer floor?', status: 'sent' }])

    await view()
    await view()
    const [message] = storage.messages()
    expect(storage.messages()).toMatchObject([{ guest: 'Mum', design: 'one', text: 'A warmer floor?' }])
    // This is all that Claude gets to see.
    expect(storage.comments('one')).toEqual([])
    expect(pictures(storage.pictures)).toEqual([])

    storage.decide(message!.id, true)
    expect(storage.messages()).toEqual([])
    expect(storage.comments('one')).toMatchObject([{ id: message!.id, author: 'guest:Mum', number: 1, state: 'open', ...pin }])
    expect(pictures(storage.pictures)).toEqual([PICTURE])
    expect(readdirSync(storage.unread)).toEqual([])

    // It is not collected again.
    await view()
    expect(storage.messages()).toEqual([])
    await update()
    expect(await mum.own()).toMatchObject([{ status: 'open' }])
  })

  it('can be rejected, which the guest sees and Claude does not', async () => {
    const mum = await guest('Mum')
    await mum.write(said('Paint it black'))
    await view()
    storage.decide(storage.messages()[0]!.id, false)
    await update()
    expect(await mum.own()).toMatchObject([{ status: 'rejected' }])
    expect(storage.messages()).toEqual([])
    expect(storage.comments('one')).toEqual([])
    expect([...readdirSync(storage.unread), ...readdirSync(storage.pictures)]).toEqual([])
  })

  it('gets only the replies that the owner saw and let through', async () => {
    const mum = await guest('Mum')
    await mum.write(said('A warmer floor?'))
    await view()
    const { id } = storage.messages()[0]!
    storage.decide(id, true)
    reply(id, 'claude', 'It is oak now')
    reply(id, 'user', 'She says this every year')
    expect((await view()).shares).toMatchObject([{ news: true, replies: [{ guest: 'Mum', by: 'claude' }, { by: 'user' }] }])

    await update((keys) => {
      reply(id, 'claude', 'Written after the owner looked')
      return { send: [keys[0]!], hold: [keys[1]!] }
    })
    const texts = async () => (await mum.own())[0]!.replies.map((r) => r.text)
    expect(await texts()).toEqual(['It is oak now'])
    expect((await view()).shares).toMatchObject([{ replies: [{ text: 'Written after the owner looked' }] }])
    // Nothing takes a reply out again once it is held back.
    await update()
    expect(await texts()).toEqual(['It is oak now', 'Written after the owner looked'])
    expect((await view()).shares).toMatchObject([{ news: false, replies: [] }])
  })

  it('can be replied on by its guest, once the owner has answered', async () => {
    const mum = await guest('Mum')
    await mum.write(said('A warmer floor?'))
    await view()
    const { id } = storage.messages()[0]!
    expect((await mum.write(again(id, 'Hello?'))).status).toBe(409)
    storage.decide(id, true)
    storage.changeComment(id, (c) => ({ ...c, state: 'done' }))
    await update()

    expect((await mum.write(again(id, 'Darker please'))).status).toBe(200)
    await view()
    expect(storage.comments('one')[0]).toMatchObject({ state: 'done', replies: [] })
    storage.decide(storage.messages()[0]!.id, true)
    expect(storage.comments('one')[0]).toMatchObject({ state: 'open', replies: [{ by: 'guest', text: 'Darker please' }] })
    await view()
    expect(storage.messages()).toEqual([])
  })

  it('stays between that guest and the owner', async () => {
    const mum = await guest('Mum')
    const dad = await guest('Dad')
    await mum.write(said('A warmer floor?'))
    await view()
    const { id } = storage.messages()[0]!
    storage.decide(id, true)
    await update()

    const picture = `/comments/${id}.jpg`
    expect(Buffer.from(await (await mum.get(picture)).arrayBuffer()).toString('latin1')).toBe(PICTURE)
    expect((await dad.get(picture)).status).toBe(404)
    expect(await dad.own()).toEqual([])
    expect((await dad.write(again(id, 'I disagree'))).status).toBe(409)
    for (const path of [mum.path, picture]) expect((await fetch(address + path)).status).toBe(401)
    expect((await mum.write(said('Not me'), 'https://evil.example')).status).toBe(403)
    // Seeing another design does not keep this one open.
    await sharing.share('two')
    await sharing.changeGuest('PUT', `${mum.id}/designs/two`)
    await sharing.changeGuest('DELETE', `${mum.id}/designs/one`)
    expect((await mum.write(said('Still here?'))).status).toBe(404)
    for (const path of [mum.path, picture]) expect((await mum.get(path)).status).toBe(404)
  })

  it('has limits', async () => {
    const mum = await guest('Mum')
    expect((await mum.write(said('No picture', ''))).status).toBe(400)
    expect((await mum.write(said('Not a picture', '<script>'))).status).toBe(400)
    expect((await mum.write(said('Huge', PICTURE + 'x'.repeat(1_000_000)))).status).toBe(413)
    for (let i = 0; i < 50; i++) expect((await mum.write(said(`Comment ${i}`))).status).toBe(200)
    expect((await mum.write(said('One more'))).status).toBe(429)
    // What does not look like a comment never gets to the owner.
    const dad = await guest('Dad')
    expect((await dad.write(said(''))).status).toBe(200)
    await view()
    expect(storage.messages()).toHaveLength(50)
  })

  it('is collected before anything deletes it', async () => {
    const files = async () => (await (await worker.getKVNamespace('FILES')).list()).keys.map((key) => key.name)
    const mum = await guest('Mum')
    const dad = await guest('Dad')
    await mum.write(said('From Mum'))
    const picture = (await files()).find((name) => /^.{36}\.jpg$/.test(name))!
    const stored = await (await worker.getKVNamespace('FILES')).get(picture, 'arrayBuffer')
    await (await worker.getKVNamespace('FILES')).delete(picture)
    await expect(sharing.changeGuest('DELETE', mum.id)).rejects.toThrow('nothing is deleted yet')
    await expect(sharing.stop('one')).rejects.toThrow('nothing is deleted yet')
    expect((await dad.write(said('Too late'))).status).toBe(404)
    await (await worker.getKVNamespace('FILES')).put(picture, stored!)

    await sharing.changeGuest('DELETE', mum.id)
    expect(storage.messages()).toMatchObject([{ guest: 'Mum', text: 'From Mum' }])
    expect(await files()).not.toContain(picture)
    await sharing.stop('one')
    expect(await files()).toEqual([])
    storage.decide(storage.messages()[0]!.id, true)
    expect(existsSync(join(storage.pictures, picture))).toBe(true)
  })
})

// GitHub gives guests a new page while the copies, the tables and the app on the owner's computer stay as they are.
// If a change breaks one of these, raise `FORMAT` and make them as the new format has them.
describe('a new guest page', () => {
  it('can show a copy that was shared before', () => {
    const copy = {
      flat: {
        id: 'flat',
        owner: 'local',
        name: 'Flat',
        subtitle: '',
        ceilingHeight: 2600,
        site: { latitude: 1, longitude: 104, planUpBearing: 20, floorAbove: 0 },
        walls: [{ id: 'north', start: [0, 0], end: [4000, 0], thickness: 150, structural: true, height: 2600 }],
        openings: [
          { id: 'door', wall: 'north', kind: 'door', at: 900, width: 850, height: 2100, sill: 0, hinge: 'start', swing: 'a', glass: false },
        ],
        fittings: [{ id: 'socket', wall: 'north', side: 'a', kind: 'socket', gangs: 2, at: 2000, height: 300 }],
        rooms: [
          {
            id: 'living',
            name: 'Living',
            kind: 'living',
            polygon: [
              [0, 0],
              [4000, 0],
              [4000, 3000],
            ],
          },
        ],
        notes: [],
      },
      design: {
        id: 'design',
        owner: 'local',
        flat: 'flat',
        name: 'One',
        summary: 'Oak',
        rooms: { living: { floor: 'oak', walls: 'white', ceiling: 'white' } },
        coves: { living: 200 },
        bends: { north: 300 },
        corners: [{ room: 'living', at: [0, 0], radius: 400 }],
        doors: 'white',
        spots: [
          {
            id: 'sofa',
            name: 'Sofa',
            kind: 'sofa',
            position: [500, 1900],
            rotation: 90,
            elevation: 0,
            candidates: ['sofa-oak'],
            selected: 'sofa-oak',
            hidden: false,
            finishes: { 'sofa-oak': { body: 'linen' } },
          },
        ],
      },
      items: [
        {
          id: 'sofa-oak',
          owner: 'local',
          name: 'Sofa',
          category: 'Seating',
          size: [2000, 900, 800],
          fits: ['sofa'],
          mount: 'floor',
          surface: 400,
          light: [0, 0, 700],
          note: '',
          slots: { body: 'linen' },
          placeholder: true,
          file: 'a'.repeat(64),
        },
      ],
    }
    expect(SharedCopy.parse(copy)).toMatchObject(copy)
  })

  it('finds the tables that it needs', async () => {
    const db = await worker.getD1Database('DB')
    const { results } = await db
      .prepare(
        `SELECT t.name, group_concat(c.name, ' ') AS columns FROM sqlite_master AS t, pragma_table_info(t.name) AS c
         WHERE t.type = 'table' AND t.name NOT LIKE '\\_cf%' ESCAPE '\\' GROUP BY t.name`,
      )
      .all<{ name: string; columns: string }>()
    expect(Object.fromEntries(results.map(({ name, columns }) => [name, columns]))).toEqual({
      guests: 'id name token created_at opened_at',
      shares: 'design id name version build copy updated_at',
      access: 'guest design',
      files: 'name',
      uses: 'design file',
      messages: 'id guest design comment body at answer',
    })
  })
})

describe('the real cloud', () => {
  it('is out of reach for a test and a worktree, whatever the settings say', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    for (const real of ['https://unflat.example.workers.dev', 'https://localhost.example', 'https://127.0.0.1.example']) {
      expect(await connect(real).view()).toMatchObject({ ready: false, reason: expect.stringContaining('main checkout') })
      await expect(connect(real).share('one')).rejects.toThrow('main checkout')
      await expect(connect(real).stop('one')).rejects.toThrow('main checkout')
    }
    expect(fetched).not.toHaveBeenCalled()
    fetched.mockRestore()
  })

  it('is only for a checkout whose .git is a folder, with its own data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'unflat-'))
    vi.stubEnv('UNFLAT_DATA', '')
    expect(ownersOwn(dir)).toBe(false)
    writeFileSync(join(dir, '.git'), 'gitdir: elsewhere')
    expect(ownersOwn(dir)).toBe(false)
    rmSync(join(dir, '.git'))
    mkdirSync(join(dir, '.git'))
    expect(ownersOwn(dir)).toBe(true)
    vi.stubEnv('UNFLAT_DATA', 'copy')
    expect(ownersOwn(dir)).toBe(false)
    rmSync(dir, { recursive: true })
  })
})
