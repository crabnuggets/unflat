import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { live } from '../server/live.ts'
import { Storage } from '../server/storage.ts'
import type { News, Tags } from '../src/model/live.ts'
import { Message, type NewComment } from '../src/model/schema.ts'
import { sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

const comment: NewComment = {
  text: 'Warmer',
  on: { kind: 'floor' },
  room: 'living',
  point: [1000, 1000, 0],
  from: [3000, 3000, 1600],
  picture: 'data:image/webp;base64,UklGRg==',
}

let server: Server
let address: string
/** What the server itself uses. */
let storage: Storage
/** Another process with the same data, such as the MCP server. */
let elsewhere: Storage
const windows: WebSocket[] = []

beforeEach(async () => {
  storage = temporaryStorage()
  storage.saveFlat(sampleFlat)
  storage.saveDesign(sampleDesign, 0)
  storage.saveDesign({ ...sampleDesign, id: 'two' }, 0)
  elsewhere = new Storage(dirname(storage.models))
  const connect = live(storage)
  server = createServer().on('upgrade', (req, socket, head) => {
    if (!connect(req, socket, head)) socket.destroy()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  address = `127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterEach(async () => {
  for (const window of windows.splice(0)) {
    window.close()
    if (window.readyState !== WebSocket.CLOSED) await once(window, 'close')
  }
  elsewhere.close()
  server.close()
})

/** A window that shows a design. `heard` has everything it was told since the answer, which is returned too. */
async function open(design: string, have: Partial<Tags> = {}) {
  const window = new WebSocket(`ws://${address}/api/live`, { origin: `http://${address}` })
  windows.push(window)
  await once(window, 'open')
  const heard: string[] = []
  window.on('message', (data) => heard.push(String(data)))
  const say = async (text: string) => {
    window.send(text)
    await vi.waitFor(() => expect(heard).toHaveLength(1))
    return heard.pop()!
  }
  const answer = JSON.parse(await say(JSON.stringify({ design, have }))) as News
  const news = async () => {
    await vi.waitFor(() => expect(heard).not.toHaveLength(0))
    return JSON.parse(heard.shift()!) as News
  }
  return { answer, heard, news, say }
}

it.each([
  ['another site', { origin: 'https://evil.example' }],
  ['a page with no origin', { origin: 'null' }],
  ['another port on this computer', { origin: 'http://127.0.0.1:1' }],
  ['a name pointed at this computer', { origin: 'http://evil.example', headers: { host: 'evil.example' } }],
])('refuses a connection from %s', async (_, options) => {
  const window = new WebSocket(`ws://${address}/api/live`, options)
  const [error] = (await once(window, 'error').catch((e: unknown) => [e])) as [Error]
  expect(error.message).toBe('Unexpected server response: 403')
})

it('tells every window what was saved, by this process or another', async () => {
  const [one, two] = [await open(sampleDesign.id), await open('two')]
  expect(Object.keys(one.answer.newer)).toEqual(['designs', 'comments'])

  for (const by of [storage, elsewhere]) {
    by.saveDesign(sampleDesign, by.design(sampleDesign.id).version)
    const told = await one.news()
    expect(told).toEqual({ design: sampleDesign.id, newer: { designs: expect.any(String) } })
    expect(await two.news()).toEqual({ design: 'two', newer: told.newer })
  }
  elsewhere.deleteDesign('two')
  expect(Object.keys((await one.news()).newer)).toEqual(['designs'])
})

it('tells about a comment on the open design, and about all that guests wrote', async () => {
  const [one, two] = [await open(sampleDesign.id), await open('two')]
  const { id } = elsewhere.addComment(sampleDesign.id, comment)
  expect(Object.keys((await one.news()).newer)).toEqual(['comments'])
  elsewhere.changeComment(id, (c) => ({ ...c, state: 'done' }))
  expect(Object.keys((await one.news()).newer)).toEqual(['comments'])

  const at = '2026-01-01T00:00:00.000Z'
  const message = Message.parse({ id: 'from-mum', design: sampleDesign.id, guest: 'Mum', at, text: 'Nice', comment: id, pin: null })
  storage.addMessage(message, null)
  // Nothing came for the two changes before this one.
  for (const window of [one, two]) expect(Object.keys((await window.news()).newer)).toEqual(['comments'])
  storage.decide('from-mum', true)
  for (const window of [one, two]) expect(Object.keys((await window.news()).newer)).toEqual(['comments'])
})

it('sends a window that comes back only what is newer', async () => {
  const { designs, comments } = (await open(sampleDesign.id)).answer.newer
  expect((await open(sampleDesign.id, { designs, comments })).answer.newer).toEqual({})
  elsewhere.saveDesign(sampleDesign, 1)
  const back = await open(sampleDesign.id, { designs, comments })
  expect(Object.keys(back.answer.newer)).toEqual(['designs'])
  // What is on screen is saved too, but no window shows that.
  elsewhere.setOnScreen('two')
  // Longer than the server takes to look.
  await new Promise((done) => setTimeout(done, 300))
  expect(back.heard).toEqual([])
  expect(await back.say('ping')).toBe('pong')
})

it('drops a window that does not make sense, and keeps the others', async () => {
  const good = await open(sampleDesign.id)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const bad = new WebSocket(`ws://${address}/api/live`)
  await once(bad, 'open')
  bad.send('{')
  await once(bad, 'close')
  expect(error).toHaveBeenCalledOnce()
  error.mockRestore()
  elsewhere.saveDesign(sampleDesign, 1)
  expect(Object.keys((await good.news()).newer)).toEqual(['designs'])
})
