// @vitest-environment happy-dom
import { emitter } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'
import { OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import { Canvas, type RootState, useThree } from '@react-three/fiber'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MeshStandardMaterial, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Point } from '../src/model/schema.ts'
import { spotNodeId } from '../src/scene/build-scene.ts'
import { api } from '../src/state/api.ts'
import { frame as fit, select, useStore, type View } from '../src/state/store.ts'
import { App } from '../src/ui/app.tsx'
import { items, sampleDesign, sampleFlat } from './fixtures.ts'

// Where a piece lands depends on the panel, the size of the view, the camera and the drag together, so this
// runs the real app. Only what needs a GPU or a page layout is replaced.

vi.mock('../src/state/api.ts')
vi.mock('../src/state/live.ts', () => ({ live: () => () => {} }))
vi.mock('@pascal-app/viewer', async () => {
  const { create } = await import('zustand')
  // Its other settings are only about how things look.
  const settings = (cameraMode: string): object =>
    new Proxy({ cameraMode, setCameraMode, softwareRenderer: false }, { get: (known, name) => known[name as never] ?? (() => {}) })
  const setCameraMode = (mode: string) => useViewer.setState(settings(mode), true)
  const useViewer = create(() => settings('perspective'))
  return {
    useViewer,
    Viewer: ({ children }: { children: ReactNode }) =>
      createElement(Canvas, { gl: noGpu as never, frameloop: 'never', resize: { debounce: 0 } }, createElement(PascalCamera), children),
    SceneEnvironment: () => null,
    holdLiveFrame: () => () => {},
    resolveMaterialRef: () => new MeshStandardMaterial(),
    useFirstPersonHud: () => null,
  }
})

const noGpu = ({ canvas }: { canvas: HTMLCanvasElement }) => ({
  domElement: canvas,
  render() {},
  setSize() {},
  setPixelRatio() {},
  info: { render: { calls: 0 } },
  shadowMap: {},
  xr: { addEventListener() {}, removeEventListener() {} },
})

let three: RootState
function PascalCamera() {
  three = useThree()
  return useViewer((s) => s.cameraMode) === 'orthographic'
    ? createElement(OrthographicCamera, { makeDefault: true, near: -1000, far: 1000 })
    : createElement(PerspectiveCamera, { makeDefault: true, fov: 50 })
}

/** A window of 1440 by 900. The side bar takes 284 of the width, and the panel lies over 336 of the view, as in styles.css. */
const LEFT = 284
const HEIGHT = 900
const WIDTH = 1440 - LEFT
const PANEL = 336
const measures = new Set<() => void>()

let root: Root
let time = 0

const FRAME = 40
const frame = () =>
  act(async () => {
    for (const measure of measures) measure()
    // There is no 3D view until it has been measured.
    three?.advance((time += FRAME / 1000))
  })
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += FRAME) await frame()
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // The app asks for these every second, which a slow computer reaches during a test.
  vi.mocked(api.comments).mockResolvedValue([])
  vi.mocked(api.messages).mockResolvedValue([])
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(measure: () => void) {
        measures.add(measure)
      }
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(LEFT, 0, WIDTH, HEIGHT))
  // This browser does not pass a variable on to what is inside, so the canvas gets it itself.
  document.head.innerHTML = `<style>canvas { --covered: 0px } .workspace:has(> .inspector) canvas { --covered: ${PANEL}px }</style>`
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  measures.clear()
  vi.restoreAllMocks()
})

async function open(view: View) {
  useStore.setState({ status: 'ready', flat: sampleFlat, design: sampleDesign, items, view, selection: null })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(createElement(App)))
  await wait(1000)
}

const spotOf = (id: string) => useStore.getState().design!.spots.find((s) => s.id === id)!

/** Where a point of the flat is in the window, as the view is now. */
function inWindow([x, y]: Point, height = 0) {
  three.camera.updateMatrixWorld()
  const seen = new Vector3(x / 1000, height / 1000, y / 1000).project(three.camera)
  return { clientX: LEFT + ((seen.x + 1) / 2) * WIDTH, clientY: ((1 - seen.y) / 2) * HEIGHT }
}

/** Presses on the top of a piece, moves the pointer to where `to` was in the window at that moment, and lets go. */
async function drag(id: string, to: Point, ms: number, held = () => {}) {
  const { position, selected } = spotOf(id)
  const top = items.get(selected)!.size[2]
  const [from, end] = [inWindow(position, top), inWindow(to, top)]
  const press = {
    node: { id: spotNodeId(id) },
    position: [position[0] / 1000, top / 1000, position[1] / 1000],
    nativeEvent: { nativeEvent: from },
    stopPropagation() {},
  }
  await act(async () => emitter.emit('node:pointerdown' as never, press as never))
  for (let t = FRAME; t <= ms; t += FRAME) {
    const along = (a: number, b: number) => a + ((b - a) * t) / ms
    const point = { clientX: along(from.clientX, end.clientX), clientY: along(from.clientY, end.clientY) }
    await act(async () => void window.dispatchEvent(new PointerEvent('pointermove', point)))
    await frame()
  }
  held()
  await act(async () => {
    window.dispatchEvent(new PointerEvent('pointerup', end))
    await new Promise((done) => setTimeout(done))
  })
}

it.each([
  ['slowly', 1200],
  ['quickly', 200],
])('lands a piece where it is dropped when no panel was open: %s', async (_, ms) => {
  await open('plan')
  await drag('chair-2', [4300, 1800], ms, () => {
    // The distances around it show meanwhile. Only the panel waits, as it could cover the piece.
    expect(document.querySelectorAll('.dimension').length).toBeGreaterThan(0)
    expect(document.querySelector('.inspector')).toBeNull()
  })
  expect(spotOf('chair-2').position).toEqual([4300, 1800])
  expect(document.querySelector('.inspector')).not.toBeNull()
})

it.each([
  ['plan', 'chair-2', [4300, 1800]],
  ['overview', 'coffee-table', [3700, 1500]],
] as [View, string, Point][])('lands a piece where it is dropped when the %s was still moving to it', async (view, id, to) => {
  await open(view)
  await act(async () => {
    select({ kind: 'spot', id })
    fit()
  })
  await wait(200)
  await drag(id, to, 1200)
  expect(spotOf(id).position).toEqual(to)
})

it.each(['plan', 'overview'] as View[])('goes on moving the %s to a piece after the drop, beside the panel', async (view) => {
  await open(view)
  const [x, y] = spotOf('chair-2').position
  await act(async () => {
    select({ kind: 'spot', id: 'chair-2' })
    fit()
  })
  await frame()
  await drag('chair-2', [4300, 1800], 1200)
  await wait(1000)
  const corners = [x - 1400, x + 1400].flatMap((x) =>
    [y - 1400, y + 1400].flatMap((y) => [0, 2600].map((z) => inWindow([x, y], z).clientX)),
  )
  const [left, right] = [Math.min(...corners) - LEFT, Math.max(...corners) - LEFT]
  expect(left).toBeGreaterThan(0)
  expect(right).toBeLessThan(WIDTH - PANEL)
  // In the middle of what the panel leaves free.
  expect(Math.abs((left + right) / 2 - (WIDTH - PANEL) / 2)).toBeLessThan(10)
})
