import { type RootState, useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { building } from './programs.ts'

let wanted: { after: number; take: (canvas: HTMLCanvasElement) => void }[] = []
/** Frames since the view last moved or lacked something. */
let still = 0

/** Pascal smooths edges over several frames, so a picture is better a few frames after the view moved. */
const wait = <T,>(after: number, read: (canvas: HTMLCanvasElement) => T) =>
  new Promise<T>((resolve) => {
    wanted.push({ after, take: (canvas) => resolve(read(canvas)) })
  })

/** A picture of the 3D view, taken once it has settled from what changes on the page now. */
export const capture = () => {
  still = 0
  return wait(16, (canvas) => canvas.toDataURL('image/webp', 0.92))
}

/** Reads the canvas as the user sees it now. That is the next frame, unless the view has only just stopped. */
export const captureNow = <T,>(read: (canvas: HTMLCanvasElement) => T) => wait(4, read)

/** Whether a picture is about to be taken, so Pascal has to be drawing. */
export const capturing = () => wanted.length > 0

/**
 * What the camera sees. Rounded, because after a drag it eases on for 10 seconds by amounts that nobody can see.
 * `toFixed` would not do: values near zero change between 0.0000 and -0.0000.
 */
export const viewOf = ({ camera, size, viewport }: RootState) => {
  const lens = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements].map((e) => Math.round(e * 10_000))
  return [...lens, size.width, size.height, viewport.dpr].join()
}

/** A WebGPU canvas can only be read in the same task that drew it, so this runs after Pascal draws. */
export function Camera() {
  const last = useRef('')
  useFrame((state) => {
    const view = viewOf(state)
    still = view === last.current && !building() ? still + 1 : 0
    last.current = view
    const ready = wanted.filter((w) => still >= w.after)
    wanted = wanted.filter((w) => still < w.after)
    for (const { take } of ready) take(state.gl.domElement)
  }, 1000)
  return null
}
