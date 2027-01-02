import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Comment, Design, Message } from '../src/model/schema.ts'
import { snapshot } from '../src/model/snapshot.ts'
import type * as Store from '../src/state/store.ts'
import { items, sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

const browser = vi.hoisted(() => {
  const browser = { page: 0 }
  const later = (act: () => void, ms: number) => {
    const { page } = browser
    return setTimeout(() => page === browser.page && act(), ms)
  }
  vi.stubGlobal('window', { addEventListener() {}, setTimeout: later })
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
    clear: () => kept.clear(),
  })
  vi.stubGlobal('location', { search: '' })
  return browser
})
vi.mock('../src/state/api.ts', async (original) => vi.mockObject(await original<object>()))

const { api, SaveConflict } = await import('../src/state/api.ts')
let store: typeof Store
const get = () => store.useStore.getState()
const describeAs = (summary: string) => store.edit((d) => ({ ...d, summary }))

/** Closes the page, with all that it was doing, and opens a new one. */
async function openPage() {
  browser.page++
  vi.resetModules()
  store = await import('../src/state/store.ts')
  await store.load()
}

let storage: ReturnType<typeof temporaryStorage>
let during = () => {}

/** The real storage behind an API whose every reply takes a moment, and lets the user act meanwhile. */
const reply = async <T>(work: () => T) => {
  const value = work()
  const act = during
  during = () => {}
  act()
  await new Promise((done) => setTimeout(done, 5))
  return value
}

beforeEach(async () => {
  location.search = ''
  localStorage.clear()
  storage = temporaryStorage()
  during = () => {}
  storage.saveFlat(sampleFlat)
  storage.saveDesign({ ...sampleDesign, id: 'one', name: 'One' }, 0)
  storage.saveDesign({ ...sampleDesign, id: 'two', name: 'Two' }, 0)
  vi.mocked(api.home).mockImplementation(() =>
    reply(() => ({ flats: storage.flats(), designs: storage.designs(), items: storage.items() })),
  )
  vi.mocked(api.open).mockResolvedValue({})
  vi.mocked(api.designs).mockImplementation(async () => storage.designs())
  vi.mocked(api.comments).mockImplementation((id) => reply(() => storage.comments(id)))
  vi.mocked(api.messages).mockResolvedValue([])
  vi.mocked(api.addComment).mockImplementation((id, comment) =>
    reply(() => {
      storage.addComment(id, comment)
      return storage.comments(id)
    }),
  )
  vi.mocked(api.design).mockImplementation((id) => reply(() => storage.design(id)))
  vi.mocked(api.remove).mockImplementation((id) => reply(() => storage.deleteDesign(id)))
  vi.mocked(api.restore).mockImplementation((id) => reply(() => storage.restoreDesign(id)))
  vi.mocked(api.save).mockImplementation((design: Design, base) =>
    reply(() => {
      try {
        return { version: storage.saveDesign(design, base) }
      } catch {
        throw new SaveConflict()
      }
    }),
  )
  await openPage()
})

/** Another window saves the open design, and then this one tries to. */
async function conflict() {
  storage.saveDesign({ ...storage.design('one').design, name: 'Theirs' }, 1)
  describeAs('mine')
  await store.flush()
  expect(get().saving).toBe('conflict')
}

it('saves a change made while the design was being saved or another was opening', async () => {
  let last = 'first'
  describeAs(last)
  const change = (times: number) => () => {
    if (times === 0) return
    describeAs((last = `change ${times}`))
    during = change(times - 1)
  }
  during = change(3)
  await store.openDesign('two')
  expect(get().design?.id).toBe('two')
  expect(storage.design('one').design.summary).toBe(last)
})

it('waits for every change, also when something else was already waiting', async () => {
  describeAs('first')
  during = () => describeAs('second')
  const waiting = store.flush()
  await store.flush()
  expect(get().saving).toBe('saved')
  expect(storage.design('one').design.summary).toBe('second')
  await waiting
})

describe('without a connection', () => {
  const lost = () => Promise.reject(new TypeError('Failed to fetch'))
  /** The save arrives, but its answer does not. */
  const arrivesOnly = (design: Design, base: number) => {
    storage.saveDesign(design, base)
    return lost()
  }

  it('tries again by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(api.save).mockImplementationOnce(lost).mockImplementationOnce(lost)
    describeAs('mine')
    await store.flush()
    expect(get().saving).toBe('failed')
    await vi.advanceTimersByTimeAsync(3000)
    expect(get().saving).toBe('failed')
    await vi.advanceTimersByTimeAsync(5000)
    expect(get().saving).toBe('saved')
    expect(storage.design('one').design.summary).toBe('mine')
    vi.useRealTimers()
  })

  it('does not take its own save for one from somewhere else', async () => {
    vi.mocked(api.save).mockImplementationOnce(arrivesOnly)
    describeAs('first')
    await store.flush()
    describeAs('second')
    await store.flush()
    expect(get()).toMatchObject({ saving: 'saved', version: 3 })
    expect(storage.design('one').design.summary).toBe('second')
  })

  it('goes on after the page closes, and can take that back', async () => {
    vi.mocked(api.save).mockImplementationOnce(arrivesOnly)
    describeAs('first')
    await store.flush()
    describeAs('second')
    await openPage()
    expect(get()).toMatchObject({ design: { summary: 'second' }, notice: { text: 'Brought back changes that were not saved' } })
    await store.flush()
    expect(storage.design('one').design.summary).toBe('second')
    store.undo()
    expect(get().design!.summary).toBe('first')
    await store.flush()
    await openPage()
    expect(get()).toMatchObject({ design: { summary: 'first' }, past: [], saving: 'saved' })
  })

  it('lets the user choose after the page closes, if the design was changed somewhere else', async () => {
    vi.mocked(api.save).mockImplementationOnce(lost)
    describeAs('mine')
    await store.flush()
    storage.saveDesign({ ...storage.design('one').design, name: 'Theirs' }, 1)
    await openPage()
    expect(get()).toMatchObject({ design: { name: 'One', summary: 'mine' }, saving: 'conflict' })
    await store.reload()
    await openPage()
    expect(get()).toMatchObject({ design: { name: 'Theirs' }, saving: 'saved' })
  })
})

it('opens the design asked for last', async () => {
  storage.saveDesign({ ...sampleDesign, id: 'three', name: 'Three' }, 0)
  vi.mocked(api.design).mockImplementationOnce(async (id) => {
    await new Promise((done) => setTimeout(done, 40))
    return storage.design(id)
  })
  await Promise.all([store.openDesign('two'), store.openDesign('three')])
  expect(get().design?.id).toBe('three')
})

it('keeps a design that cannot be closed', async () => {
  await conflict()
  await store.deleteDesign('one')
  expect(storage.designs().map((d) => d.id)).toEqual(['one', 'two'])
})

it('can copy a design whose changes cannot be saved', async () => {
  await conflict()
  await store.duplicateDesign('Mine')
  expect(get().design).toMatchObject({ name: 'Mine', summary: 'mine' })
  expect(get().saving).toBe('saved')
  expect(storage.design('one').design.name).toBe('Theirs')
})

it('lists designs under their current names', async () => {
  const names = () => get().designs.map((d) => d.name)
  store.renameDesign('New')
  store.undo()
  expect(names()).toEqual(['One', 'Two'])
  await store.deleteDesign('two')
  const { undo } = get().notice!
  store.renameDesign('Newer')
  // oxlint-disable-next-line typescript/await-thenable -- Its type hides that undoing a deletion takes time.
  await undo!()
  expect(names()).toEqual(['Newer', 'Two'])
})

it('shows a change saved elsewhere, and can take it back', async () => {
  storage.saveDesign({ ...storage.design('one').design, name: 'Theirs', spots: [] }, 1)
  await store.refresh()
  expect(get()).toMatchObject({ design: { name: 'Theirs', spots: [] }, version: 2, saving: 'saved' })
  store.undo()
  await store.flush()
  expect(storage.design('one')).toMatchObject({ version: 3, design: { name: 'One' } })
})

it('stops offering to undo an outside change once the user makes their own', async () => {
  storage.saveDesign({ ...storage.design('one').design, name: 'Theirs' }, 1)
  await store.refresh()
  expect(get().notice).not.toBeNull()
  describeAs('mine')
  expect(get().notice).toBeNull()
})

it('keeps a change made while a newer version was loading', async () => {
  storage.saveDesign({ ...storage.design('one').design, name: 'Theirs' }, 1)
  during = () => describeAs('mine')
  await store.refresh()
  expect(get().design).toMatchObject({ name: 'One', summary: 'mine' })
  await store.flush()
  expect(get().saving).toBe('conflict')
})

it('opens a design with furniture added since the page opened', async () => {
  storage.addItem(items.get('shelf-wall')!, new Uint8Array(4))
  const [first] = sampleDesign.spots
  storage.saveDesign({ ...sampleDesign, id: 'two', spots: [{ ...first!, candidates: ['shelf-wall'], selected: 'shelf-wall' }] }, 1)
  await store.openDesign('two')
  expect(get().items.has('shelf-wall')).toBe(true)
  expect(api.open).toHaveBeenLastCalledWith('two')
})

it('frames a room for a picture without marking the design as the one on screen', async () => {
  vi.mocked(api.open).mockClear()
  location.search = '?design=two&picture=living'
  await store.load()
  expect(get()).toMatchObject({ design: { id: 'two' }, selection: { kind: 'room', id: 'living' } })
  expect(api.open).not.toHaveBeenCalled()
})

describe('comments', () => {
  const draft: Store.Draft = {
    on: { kind: 'floor' },
    room: 'living',
    point: [1000, 1000, 0],
    from: [3000, 3000, 1600],
    seen: {} as HTMLCanvasElement,
    picture: Promise.resolve('data:image/webp;base64,UklGRg=='),
  }

  it('shows a new comment, though an older list arrives after it', async () => {
    store.useStore.setState({ commenting: draft })
    let arrive = (_: Comment[]) => {}
    vi.mocked(api.comments).mockImplementationOnce(() => new Promise((done) => (arrive = done)))
    const older = store.refreshComments()
    expect(await store.addComment(draft, 'Warmer')).toBe('')
    arrive([])
    await older
    expect(get()).toMatchObject({ commenting: null, selection: { kind: 'comment' }, comments: [{ text: 'Warmer' }] })
  })

  it('brings a message from a guest that came while the user saved a comment', async () => {
    const message = { id: 'from-mum', design: 'one' } as Message
    vi.mocked(api.messages).mockResolvedValueOnce([message]).mockResolvedValue([message])
    const loading = store.refreshComments()
    await store.addComment(draft, 'Warmer')
    await loading
    expect(get()).toMatchObject({ messages: [message], comments: [{ text: 'Warmer' }] })
    store.useStore.setState({ messages: [] })
  })

  it('stay when a change is undone, and with their own design', async () => {
    await store.addComment(draft, 'Warmer')
    store.select({ kind: 'comment', id: get().comments[0]!.id })
    describeAs('new')
    store.undo()
    expect(get()).toMatchObject({ comments: [{ text: 'Warmer' }], selection: { kind: 'comment' } })
    expect(store.selectedRoom()).toBe('living')
    await store.openDesign('two')
    expect(get()).toMatchObject({ comments: [], selection: null })
  })
})

it('lets a guest look but not change anything', () => {
  store.showCopy(snapshot(sampleFlat, { ...sampleDesign, name: 'One' }, items))
  store.select({ kind: 'spot', id: 'sofa' })
  store.moveSpot('sofa', { position: [0, 0], rotation: 0 })
  store.removeSpot('sofa')
  store.placeComment()
  expect(get().design!.spots.find((s) => s.id === 'sofa')).toMatchObject({ position: [500, 1900] })
  expect(get()).toMatchObject({ saving: 'saved', past: [], commenting: null })
  store.useStore.setState({ guest: false })
})
