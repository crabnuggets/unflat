// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PONG, type Hello, type Tags } from '../src/model/live.ts'
import { api } from '../src/state/api.ts'
import { live } from '../src/state/live.ts'
import * as store from '../src/state/store.ts'
import { items, sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

vi.mock('../src/state/api.ts')

const { getState: get, setState: set } = store.useStore
const SECOND = 1000

/** The server's end of a connection. */
class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  static get last() {
    return FakeSocket.all.at(-1)!
  }
  readyState = 0
  said: string[] = []
  onopen = () => {}
  onmessage = (_: { data: string }) => {}
  onclose = () => {}
  constructor() {
    FakeSocket.all.push(this)
  }
  send(text: string) {
    this.said.push(text)
  }
  /** As on a dead connection, `onclose` does not follow. */
  close() {
    this.readyState = 2
  }
  /** Lets the page in, and answers the first thing it says. */
  async accept(newer: Partial<Tags> = {}) {
    this.readyState = FakeSocket.OPEN
    this.onopen()
    const { design, have } = JSON.parse(this.said[0]!) as Hello
    await this.tell(newer)
    return { design, have }
  }
  async tell(newer: Partial<Tags>, design = get().design!.id) {
    this.onmessage({ data: JSON.stringify({ design, newer }) })
    await vi.advanceTimersByTimeAsync(0)
  }
  async drop() {
    this.readyState = 3
    this.onclose()
    await vi.advanceTimersByTimeAsync(0)
  }
}

let storage: ReturnType<typeof temporaryStorage>
let stop: () => void
const hidden = vi.spyOn(document, 'hidden', 'get')
const show = (visible: boolean) => {
  hidden.mockReturnValue(!visible)
  document.dispatchEvent(new Event('visibilitychange'))
}
/** How often the page asked for the designs by itself. */
const asked = () => vi.mocked(api.designs).mock.calls.length

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  hidden.mockReturnValue(false)
  storage = temporaryStorage()
  storage.saveFlat(sampleFlat)
  storage.saveDesign({ ...sampleDesign, id: 'one', name: 'One' }, 0)
  storage.saveDesign({ ...sampleDesign, id: 'two', name: 'Two' }, 0)
  vi.mocked(api.home).mockImplementation(async () => ({ flats: [], designs: [], items: storage.items() }))
  vi.mocked(api.designs).mockReset()
  vi.mocked(api.designs).mockImplementation(async () => storage.designs())
  vi.mocked(api.design).mockImplementation(async (id) => storage.design(id))
  vi.mocked(api.comments).mockImplementation(async (id) => storage.comments(id))
  vi.mocked(api.messages).mockResolvedValue([])
  vi.mocked(api.open).mockReset()
  vi.mocked(api.open).mockResolvedValue({})
  set({ status: 'ready', flat: sampleFlat, items, past: [], saving: 'saved', dragged: null, comments: [], ...storage.design('one') })
  FakeSocket.all = []
  stop = live()
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

const saveElsewhere = (name: string) => storage.saveDesign({ ...storage.design('one').design, name }, storage.design('one').version)

it('loads what it is told about, and nothing while there is no news', async () => {
  expect(await FakeSocket.last.accept({ designs: 'a', comments: 'a' })).toEqual({ design: 'one', have: {} })
  expect(asked()).toBe(1)
  for (let minute = 0; minute < 10; minute++) {
    await vi.advanceTimersByTimeAsync(30 * SECOND)
    FakeSocket.last.onmessage({ data: PONG })
  }
  expect(FakeSocket.all).toHaveLength(1)
  expect(asked()).toBe(1)
  saveElsewhere('Theirs')
  await FakeSocket.last.tell({ designs: 'b' })
  expect(get()).toMatchObject({ design: { name: 'Theirs' }, version: 2 })
})

it.each([
  ['a piece is being dragged', { dragged: sampleDesign }, { dragged: null }],
  ['a change is being saved', { saving: 'saving' }, { saving: 'saved' }],
] as const)('waits with a change that comes while %s', async (_, during, after) => {
  await FakeSocket.last.accept({ designs: 'a', comments: 'a' })
  set(during)
  saveElsewhere('Theirs')
  await FakeSocket.last.tell({ designs: 'b' })
  expect(get().design!.name).toBe('One')
  set(after)
  await vi.advanceTimersByTimeAsync(0)
  expect(get().design!.name).toBe('Theirs')
})

it('never replaces work that is not saved', async () => {
  await FakeSocket.last.accept({ designs: 'a', comments: 'a' })
  store.edit((d) => ({ ...d, summary: 'mine' }))
  vi.mocked(api.save).mockRejectedValue(new Error('No connection'))
  saveElsewhere('Theirs')
  await FakeSocket.last.tell({ designs: 'b' })
  await vi.advanceTimersByTimeAsync(SECOND)
  await FakeSocket.last.drop()
  await vi.advanceTimersByTimeAsync(5 * 60 * SECOND)
  expect(get()).toMatchObject({ design: { name: 'One', summary: 'mine' }, version: 1, saving: 'failed' })
})

it('asks by itself without a connection, less and less often, until there is one again', async () => {
  await FakeSocket.last.accept({ designs: 'a', comments: 'a' })
  const times: number[] = []
  const start = Date.now()
  vi.mocked(api.designs).mockImplementation(async () => {
    times.push((Date.now() - start) / SECOND)
    return storage.designs()
  })
  await FakeSocket.last.drop()
  for (let second = 0; second < 200; second++) {
    if (FakeSocket.last.readyState === 0) await FakeSocket.last.drop()
    await vi.advanceTimersByTimeAsync(SECOND)
  }
  expect(times).toEqual([0, 2, 6, 14, 30, 62, 122, 182])

  // The next try is at 242 seconds.
  await vi.advanceTimersByTimeAsync(43 * SECOND)
  saveElsewhere('Theirs')
  expect(await FakeSocket.last.accept({ designs: 'b' })).toEqual({ design: 'one', have: { designs: 'a', comments: 'a' } })
  expect(get().design!.name).toBe('Theirs')
  const before = times.length
  await vi.advanceTimersByTimeAsync(29 * SECOND)
  expect(times).toHaveLength(before)
})

it('notices a connection that died without closing', async () => {
  const first = FakeSocket.last
  await first.accept()
  await vi.advanceTimersByTimeAsync(30 * SECOND)
  expect(first.said.at(-1)).toBe('ping')
  await vi.advanceTimersByTimeAsync(10 * SECOND)
  expect(first.readyState).toBe(2)
  await vi.advanceTimersByTimeAsync(2 * SECOND)
  expect(FakeSocket.all).toHaveLength(2)
  // Or one that never gets an answer in the first place.
  await vi.advanceTimersByTimeAsync(20 * SECOND)
  expect(FakeSocket.all.length).toBeGreaterThan(2)
})

it('catches up with one check when a hidden window is shown again', async () => {
  await FakeSocket.last.accept({ designs: 'a', comments: 'a' })
  show(false)
  expect(FakeSocket.last.readyState).toBe(2)
  saveElsewhere('Theirs')
  await vi.advanceTimersByTimeAsync(60 * 60 * SECOND)
  expect(FakeSocket.all).toHaveLength(1)
  expect(asked()).toBe(1)
  show(true)
  window.dispatchEvent(new Event('focus'))
  expect(FakeSocket.all).toHaveLength(2)
  expect(await FakeSocket.last.accept({ designs: 'b' })).toMatchObject({ have: { designs: 'a', comments: 'a' } })
  expect(asked()).toBe(2)
  expect(get().design!.name).toBe('Theirs')
})

it('follows the design that is opened, and ignores what still comes about the last one', async () => {
  await FakeSocket.last.accept({ designs: 'a', comments: 'a' })
  await store.openDesign('two')
  expect(JSON.parse(FakeSocket.last.said.at(-1)!)).toEqual({ design: 'two', have: { designs: 'a' } })
  vi.mocked(api.comments).mockClear()
  await FakeSocket.last.tell({ comments: 'b' }, 'one')
  expect(api.comments).not.toHaveBeenCalled()
  await FakeSocket.last.tell({ comments: 'c' })
  expect(api.comments).toHaveBeenCalledExactlyOnceWith('two')
})

it('says which design the user means when one is opened and when they come back, not on every change', async () => {
  await FakeSocket.last.accept({ designs: 'a', comments: 'a' })
  saveElsewhere('Theirs')
  await FakeSocket.last.tell({ designs: 'b', comments: 'b' })
  expect(api.open).not.toHaveBeenCalled()
  await store.openDesign('two')
  window.dispatchEvent(new Event('focus'))
  expect(vi.mocked(api.open).mock.calls).toEqual([['two'], ['two']])
})
