import { useInteractive, useLiveNodeOverrides, useScene } from '@pascal-app/core'
import { holdLiveFrame, materialTextureLoadState, useViewer } from '@pascal-app/viewer'
import { type RootState, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { DefaultLoadingManager } from 'three'
import { useStore } from '../state/store.ts'
import { capturing, viewOf } from './capture.tsx'
import { buildInBackground, building } from './programs.ts'
import { sendDecoded } from './surface-maps.ts'

/** Seconds after a change until Pascal's light has faded to its new level, the rooms are lit again and edges are smooth. */
const SETTLED = 3
/** The same without a graphics card. No light fades then, and only merging the furniture takes a moment. */
const SETTLED_WITHOUT_CARD = 0.5
/** Seconds without a new or merged part until Pascal has merged all the furniture. It waits 0.18. */
const MERGED = 0.3
/** Seconds that the first picture waits for textures on a slow connection. */
const PATIENCE = 6
/** The longest that a timer can run, in ms. */
const LONGEST = 2 ** 31 - 1

/** Whether the view is as large as the room it has. */
const fits = ({ gl, size }: RootState) => {
  const { clientWidth, clientHeight } = gl.domElement.parentElement!
  return Math.abs(clientWidth - size.width) <= 1 && Math.abs(clientHeight - size.height) <= 1
}

/**
 * Keeps the last picture on screen while nothing changes. Pascal draws every frame, which keeps the processor and
 * graphics card busy for as long as the page is open.
 *
 * It also waits with a picture until everything for it is there. For the first one that is the furniture with its
 * textures, once Pascal has `built` the flat. For any other it is the programs that the browser is still building.
 */
export function DrawOnChange({ built }: { built: boolean }) {
  const software = useViewer((s) => s.softwareRenderer)
  const { gl, scene, get } = useThree()
  const state = useRef({ changed: true, quiet: 0, view: '', release: null as (() => void) | null, calls: 0 })
  const first = useRef({ arrived: false, since: 0, parts: 0, quiet: 0 })
  /** The last whole picture, for over the view. */
  const last = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const now = state.current
    const change = () => {
      now.changed = true
    }
    const stops = [useStore, useViewer, useInteractive, useScene, useLiveNodeOverrides].map((store) => store.subscribe(change))
    // Textures arrive without a change in any store.
    const { onProgress } = DefaultLoadingManager
    DefaultLoadingManager.onProgress = (...args) => {
      onProgress?.(...args)
      change()
    }
    return () => {
      for (const stop of stops) stop()
      DefaultLoadingManager.onProgress = onProgress
      now.release?.()
      now.release = null
    }
  }, [])

  useLayoutEffect(() => {
    // The processor would have to build them, and it does that slower side by side.
    if (software) return
    const stop = buildInBackground(
      gl,
      () => get().camera,
      () => {
        state.current.changed = true
      },
    )
    if (!stop) return
    const box = gl.domElement.parentElement!
    const cover = document.createElement('div')
    cover.className = 'last-picture'
    cover.hidden = true
    cover.append(document.createElement('canvas'))
    box.append(cover)
    last.current = cover
    // The view follows a moment later, and then it needs new programs.
    const resized = new ResizeObserver(() => {
      if (fits(get())) state.current.changed = true
      else cover.hidden = !useStore.getState().drawn
    })
    resized.observe(box)
    return () => {
      stop()
      resized.disconnect()
      cover.remove()
      last.current = null
    }
  }, [gl, get, software])

  /** Whether everything in the first picture is there. Before that, the browser would build programs that no picture needs. */
  const arrived = (delta: number, decoded: boolean) => {
    const now = first.current
    if (!built) return false
    now.since ||= performance.now()
    let parts = 0
    scene.traverseVisible(() => parts++)
    now.quiet = parts === now.parts && materialTextureLoadState().pending === 0 && decoded ? now.quiet + Math.min(delta, 0.05) : 0
    now.parts = parts
    return now.quiet >= MERGED || performance.now() - now.since > PATIENCE * 1000
  }

  // After the camera has moved for this frame and before Pascal draws.
  useFrame((root, delta) => {
    const now = state.current
    now.calls = gl.info.render.calls
    // Also after the first picture, to drop what came too late for it.
    const decoded = sendDecoded(gl, last.current !== null && useStore.getState().drawn === null)
    if (!first.current.arrived && arrived(delta, decoded)) {
      first.current.arrived = true
      now.changed = true
    }
    if (!first.current.arrived || building()) {
      now.release ??= holdLiveFrame(LONGEST)
      return
    }

    const view = viewOf(root)
    const changed = now.changed || view !== now.view || capturing()
    now.changed = false
    now.view = view

    const before = now.quiet
    const busy = useScene.getState().dirtyNodes.size > 0
    // Pascal's fades also count a slow frame as 0.1 s.
    now.quiet = changed || busy ? 0 : before + Math.min(delta, 0.1)
    // Without a graphics card a frame can take a second, so the ones in between are left out.
    const settled = software ? SETTLED_WITHOUT_CARD : SETTLED
    const settling = !software && now.quiet < settled
    const settles = before < settled && now.quiet >= settled
    if (changed || settling || settles) {
      now.release?.()
      now.release = null
    } else now.release ??= holdLiveFrame(LONGEST)
  }, 0.9)

  // After Pascal has drawn, in the same task. So a picture that lacks something never reaches the screen.
  useFrame((root) => {
    if (gl.info.render.calls === state.current.calls) return
    const [cover, live] = [last.current, gl.domElement]
    if (building() || (cover && !fits(root))) {
      if (cover) cover.hidden = !useStore.getState().drawn
      return
    }
    if (cover) {
      cover.hidden = true
      const canvas = cover.firstChild as HTMLCanvasElement
      if (canvas.width !== live.width || canvas.height !== live.height) {
        canvas.width = live.width
        canvas.height = live.height
        canvas.style.width = `${live.clientWidth}px`
      }
      canvas.getContext('2d')!.drawImage(live, 0, 0)
    }
    const { view, drawn } = useStore.getState()
    if (view !== drawn) useStore.setState({ drawn: view })
  }, 2)
  return null
}
