import { beforeEach, expect, it, vi } from 'vitest'
import type { Design } from '../src/model/schema.ts'
import { sampleDesign, sampleFlat, temporaryStorage } from './fixtures.ts'

vi.hoisted(() => {
  vi.stubGlobal('window', { addEventListener() {}, setTimeout })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} })
  vi.stubGlobal('location', { search: '' })
})
vi.mock('../src/state/api.ts')

const { api, SaveConflict } = await import('../src/state/api.ts')
const store = await import('../src/state/store.ts')
const { getState: get } = store.useStore
const describeAs = (summary: string) => store.edit((d) => ({ ...d, summary }))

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
  storage = temporaryStorage()
  during = () => {}
  storage.saveFlat(sampleFlat)
  storage.saveDesign({ ...sampleDesign, id: 'one', name: 'One' }, 0)
  storage.saveDesign({ ...sampleDesign, id: 'two', name: 'Two' }, 0)
  vi.mocked(api.home).mockImplementation(() => reply(() => ({ flats: storage.flats(), designs: storage.designs(), items: [] })))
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
  store.useStore.setState({ past: [], future: [], saving: 'saved', notice: null })
  await store.load()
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
  await undo!()
  expect(names()).toEqual(['Newer', 'Two'])
})
