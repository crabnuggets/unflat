import type { Camera, Material, WebGLRenderer } from 'three'
import { useStore } from '../state/store.ts'

/** The passes over the whole picture, which run again on every frame. */
const PASSES = /^(GTAO|RTT|TRAA|Bloom|MergedOutline|RenderPipeline)/

interface Backend {
  isWebGPUBackend?: boolean
  createRenderPipeline?: (drawn: { camera: Camera; material: Material }, promises: Promise<void>[] | null) => void
}

let pending = 0

/** Whether the browser is still building programs. A picture drawn now would lack everything that needs them. */
export const building = () => pending > 0

/** Whether the picture on screen is a whole one of the view that was asked for. */
export const complete = () => !building() && useStore.getState().drawn === useStore.getState().view

/**
 * Has the browser build graphics programs in the background and side by side. three has them built one after another,
 * and each one freezes the whole window until it is done. In a new browser profile that takes about 15 seconds.
 *
 * three leaves out whatever has no program yet, so this is only for what the next frame draws again. Shadows and the
 * light around the flat are drawn once and kept, so their programs have to be there at once.
 */
export function buildInBackground(gl: WebGLRenderer, camera: () => Camera, onBuilt: () => void) {
  const { backend } = gl as unknown as { backend?: Backend }
  const build = backend?.createRenderPipeline
  if (!backend?.isWebGPUBackend || !build) return
  backend.createRenderPipeline = (drawn, promises) => {
    if (promises || (drawn.camera !== camera() && !PASSES.test(drawn.material.name))) return build.call(backend, drawn, promises)
    const built: Promise<void>[] = []
    build.call(backend, drawn, built)
    pending++
    void Promise.all(built).then(() => {
      pending--
      if (pending === 0) onBuilt()
    })
  }
  return () => {
    backend.createRenderPipeline = build
  }
}
