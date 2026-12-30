import { useInteractive, useLiveNodeOverrides, useScene } from '@pascal-app/core'
import { holdLiveFrame, useViewer } from '@pascal-app/viewer'
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { DefaultLoadingManager } from 'three'
import { useStore } from '../state/store.ts'
import { capturing } from './capture.tsx'

/** Seconds after a change until Pascal's light has faded to its new level, the rooms are lit again and edges are smooth. */
const SETTLED = 3
/** The same without a graphics card. No light fades then, and only merging the furniture takes a moment. */
const SETTLED_WITHOUT_CARD = 0.5
/** The longest that a timer can run, in ms. */
const LONGEST = 2 ** 31 - 1

/**
 * Keeps the last picture on screen while nothing changes. Pascal draws every frame, which keeps the processor and
 * graphics card busy for as long as the page is open.
 */
export function DrawOnChange() {
  const software = useViewer((s) => s.softwareRenderer)
  const state = useRef({ changed: true, quiet: 0, view: '', release: null as (() => void) | null })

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

  // After the camera has moved for this frame and before Pascal draws.
  useFrame(({ camera, size, viewport }, delta) => {
    const now = state.current
    const lens = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements].map((e) => e.toFixed(4))
    const view = [...lens, size.width, size.height, viewport.dpr].join()
    const changed = now.changed || view !== now.view || capturing()
    now.changed = false
    now.view = view

    const before = now.quiet
    const building = useScene.getState().dirtyNodes.size > 0
    // Pascal's fades also count a slow frame as 0.1 s.
    now.quiet = changed || building ? 0 : before + Math.min(delta, 0.1)
    // Without a graphics card a frame can take a second, so the ones in between are left out.
    const settled = software ? SETTLED_WITHOUT_CARD : SETTLED
    const settling = !software && now.quiet < settled
    const last = before < settled && now.quiet >= settled
    if (changed || settling || last) {
      now.release?.()
      now.release = null
    } else now.release ??= holdLiveFrame(LONGEST)
  }, 0.9)
  return null
}
