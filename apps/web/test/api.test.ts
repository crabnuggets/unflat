import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { handle } from '../server/api.ts'
import { sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

let server: Server
let port: number

beforeEach(async () => {
  const storage = temporaryStorage()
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
