import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { handle } from '../server/api.ts'
import type { Storage } from '../server/storage.ts'
import { Message } from '../src/model/schema.ts'
import { sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

let server: Server
let port: number
let storage: Storage

beforeEach(async () => {
  storage = temporaryStorage()
  storage.saveFlat(sampleFlat)
  storage.saveDesign(sampleDesign, 0)
  server = createServer((req, res) => {
    if (!handle(storage, req, res)) res.writeHead(418).end()
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  port = (server.address() as AddressInfo).port
})
afterEach(() => new Promise((done) => server.close(done)))

// `fetch` does not let a test choose the Host header.
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; body: any; headers: Record<string, unknown> }>((done, failed) => {
    const req = request({ port, host: '127.0.0.1', method, path, headers: { connection: 'close', ...headers } }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString()
        const json = res.headers['content-type'] === 'application/json'
        done({ status: res.statusCode!, body: json ? JSON.parse(text) : text, headers: res.headers })
      })
    })
    req.on('error', failed)
    req.end(body === undefined ? undefined : JSON.stringify(body))
  })

it.each([
  ['a name pointed at this computer', { host: 'evil.example' }],
  ['another site', { origin: 'https://evil.example' }],
  ['a page with no origin', { origin: 'null' }],
])('keeps the floor plan from %s', async (_, headers) => {
  expect((await call('GET', '/api/home', undefined, headers)).status).toBe(403)
  expect((await call('GET', '/models/sofa.glb', undefined, headers)).status).toBe(403)
  expect((await call('GET', '/comments/one.webp', undefined, headers)).status).toBe(403)
})

it('gives the copy that a guest would get', async () => {
  const { status, body } = await call('GET', `/api/designs/${sampleDesign.id}/copy`)
  expect(status).toBe(200)
  expect(body).toMatchObject({ version: 1, copy: { flat: { id: 'flat', name: 'Flat' }, design: { name: 'Light oak' } } })
  expect((await call('POST', `/api/designs/${sampleDesign.id}/copy`)).status).toBe(404)
})

it('saves a design once per version', async () => {
  const path = `/api/designs/${sampleDesign.id}`
  expect(await call('PUT', path, { design: sampleDesign, base: 1 })).toMatchObject({ status: 200, body: { version: 2 } })
  expect((await call('PUT', path, { design: sampleDesign, base: 1 })).status).toBe(409)
  expect((await call('PUT', path, { design: { ...sampleDesign, spots: 'none' }, base: 2 })).status).toBe(400)
})

it('turns a size into a piece with a model the browser can cache', async () => {
  const shelf = { name: 'Ladder shelf', category: 'Shelves', size: [600, 350, 1800], fits: ['shelf'], finish: 'oak-light' }
  const first = await call('POST', '/api/items', shelf)
  const second = await call('POST', '/api/items', shelf)
  expect([first.body.id, second.body.id]).toEqual(['ladder-shelf', 'ladder-shelf-2'])
  expect(first.body).toMatchObject({ size: [600, 350, 1800], placeholder: true, slots: { body: 'oak-light' } })

  const model = await call('GET', '/models/ladder-shelf.glb')
  expect(model).toMatchObject({ status: 200, headers: { 'content-type': 'model/gltf-binary' } })
  const again = await call('GET', '/models/ladder-shelf.glb', undefined, { 'if-none-match': model.headers.etag as string })
  expect(again.status).toBe(304)
})

it('does not follow a path out of the models folder', async () => {
  expect((await call('GET', '/models/../unflat.db')).status).toBe(418)
  expect((await call('GET', '/models/..%2funflat.db')).status).toBe(418)
})

const picture = `data:image/webp;base64,${Buffer.from('RIFF\0\0\0\0WEBP').toString('base64')}`
const comment = { text: ' Warmer ', on: { kind: 'floor' }, room: 'living', point: [1000, 1000, 0], from: [3000, 3000, 1600], picture }

it('numbers comments, and keeps their pictures', async () => {
  const path = `/api/designs/${sampleDesign.id}/comments`
  await call('POST', path, comment)
  const { body } = await call('POST', path, { ...comment, text: 'Second' })
  expect(body).toMatchObject([
    { number: 1, text: 'Warmer', state: 'open', replies: [] },
    { number: 2, text: 'Second' },
  ])
  expect(await call('GET', `/comments/${body[1].id}.webp`)).toMatchObject({ status: 200, body: 'RIFF\0\0\0\0WEBP' })
  expect((await call('POST', path, { ...comment, text: ' ' })).status).toBe(400)
  expect((await call('POST', path, { ...comment, picture: 'data:image/webp;base64,PHN2Zz4=' })).status).toBe(400)
  expect((await call('POST', '/api/designs/none/comments', comment)).status).toBe(404)
})

it('opens a finished comment again when the user replies, and then no longer lets them edit it', async () => {
  const { body } = await call('POST', `/api/designs/${sampleDesign.id}/comments`, comment)
  const change = (value: unknown) => call('POST', `/api/comments/${body[0].id}`, value)
  expect((await change({ text: 'Cooler' })).body).toMatchObject([{ text: 'Cooler' }])
  expect((await change({ state: 'resolved' })).body).toMatchObject([{ state: 'resolved' }])
  expect((await change({ reply: 'Not yet' })).body).toMatchObject([{ state: 'open', replies: [{ by: 'user', text: 'Not yet' }] }])
  expect((await change({ text: 'Warmer' })).status).toBe(409)
  // Only Claude says that something is done, and nobody can write as someone else.
  expect((await change({ state: 'done' })).status).toBe(400)
  expect((await change({ reply: 'Done', by: 'claude' })).status).toBe(400)
})

it('lets the owner read what a guest wrote and approve it, but not change the words', async () => {
  const { text, picture: _, ...pin } = comment
  const message = { id: 'from-mum', design: sampleDesign.id, guest: 'Mum', at: '2026-01-01T00:00:00.000Z', text, comment: null, pin }
  storage.addMessage(Message.parse(message), Buffer.from('RIFF\0\0\0\0WEBP'))
  expect((await call('GET', '/api/messages')).body).toMatchObject([{ guest: 'Mum', text: 'Warmer' }])
  expect(await call('GET', '/unread/from-mum.webp')).toMatchObject({ status: 200, body: 'RIFF\0\0\0\0WEBP' })
  expect((await call('GET', '/comments/from-mum.webp')).status).toBe(404)

  expect((await call('POST', '/api/messages/from-mum', { approve: true })).body).toEqual([])
  expect((await call('POST', '/api/messages/from-mum', { approve: false })).status).toBe(409)
  expect((await call('GET', '/comments/from-mum.webp')).status).toBe(200)
  expect((await call('POST', '/api/comments/from-mum', { text: 'Buy a new sofa' })).status).toBe(409)
  expect((await call('POST', '/api/comments/from-mum', { reply: 'Yes' })).status).toBe(200)
})
