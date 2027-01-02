// @vitest-environment happy-dom
import { Canvas, type RootState, useThree } from '@react-three/fiber'
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Comment } from '../src/model/schema.ts'
import { api } from '../src/state/api.ts'
import { select, useStore, walkIn } from '../src/state/store.ts'
import { App } from '../src/ui/app.tsx'
import { items, sampleDesign, sampleFlat } from './fixtures.ts'

// Only Pascal's walker and what needs a GPU are replaced.

let paused: boolean | undefined
let three: RootState

vi.mock('../src/state/api.ts')
vi.mock('../src/state/live.ts', () => ({ live: () => () => {} }))
vi.mock('@pascal-app/viewer', async () => {
  const { create } = await import('zustand')
  const settings: object = new Proxy({ softwareRenderer: true }, { get: (known, name) => known[name as never] ?? (() => {}) })
  const gl = ({ canvas }: { canvas: HTMLCanvasElement }) => ({
    domElement: canvas,
    render() {},
    setSize() {},
    setPixelRatio() {},
    info: { render: { calls: 0 } },
    shadowMap: {},
    xr: { addEventListener() {}, removeEventListener() {} },
  })
  const Root = () => {
    three = useThree()
    return null
  }
  return {
    useViewer: create(() => settings),
    Viewer: ({ children }: { children: ReactNode }) =>
      createElement(Canvas, { gl: gl as never, frameloop: 'never', resize: { debounce: 0 } }, createElement(Root), children),
    LiveWalkthroughController: (props: { paused?: boolean }) => {
      paused = props.paused
      return null
    },
    SceneEnvironment: () => null,
    holdLiveFrame: () => () => {},
    resolveMaterialRef: () => null,
    setSurfaceRaycastLayers: () => {},
    materialTextureLoadState: () => ({ pending: 0 }),
    useFirstPersonHud: () => null,
  }
})

it('stands still while the user types, and lets go of the key that was held', async () => {
  const comment = Comment.parse({
    id: 'c1',
    number: 1,
    design: sampleDesign.id,
    text: 'Too dark',
    on: { kind: 'floor' },
    room: 'living',
    point: [3000, 2000, 0],
    from: [3000, 3000, 1600],
    state: 'open',
    replies: [],
    createdAt: '2027-01-01T00:00:00.000Z',
  })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(api.comments).mockResolvedValue([comment])
  vi.mocked(api.messages).mockResolvedValue([])
  const measures: (() => void)[] = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(measure: () => void) {
        measures.push(measure)
      }
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 1000, 800))
  let time = 0
  const frame = () =>
    act(async () => {
      for (const measure of measures) measure()
      three?.advance((time += 0.04))
    })

  useStore.setState({ status: 'ready', flat: sampleFlat, design: sampleDesign, items, comments: [comment] })
  walkIn('living')
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(createElement(App)))
  await frame()
  await act(async () => select({ kind: 'comment', id: 'c1' }))
  await frame()
  expect(paused).toBe(false)

  const released: string[] = []
  document.addEventListener('keyup', (e) => released.push(e.code))
  document.querySelector<HTMLTextAreaElement>('.write textarea')!.focus()
  await frame()
  expect(paused).toBe(true)
  expect(released).toContain('KeyW')

  // Closing the panel takes the box away while it still has the focus.
  await act(async () => select(null))
  await frame()
  expect(paused).toBe(false)
  await act(async () => root.unmount())
})
