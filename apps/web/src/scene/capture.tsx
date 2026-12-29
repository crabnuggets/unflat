import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import { Matrix4 } from 'three'

let wanted: ((picture: string) => void)[] = []

/** A picture of the 3D view, taken once the camera has stopped. */
export const capture = () =>
  new Promise<string>((resolve) => {
    wanted.push(resolve)
  })

/** Whether a picture is about to be taken, so Pascal has to be drawing. */
export const capturing = () => wanted.length > 0

/** Frames without movement before the picture. Pascal smooths edges over several frames. */
const SETTLED = 16

/** A WebGPU canvas can only be read in the same task that drew it, so this runs after Pascal draws. */
export function Camera() {
  const { gl, camera, size } = useThree()
  const last = useRef({ view: new Matrix4(), size, frames: 0 })
  useFrame(() => {
    if (wanted.length === 0) {
      last.current.frames = 0
      return
    }
    const now = last.current
    const same = now.size === size && now.view.equals(camera.matrixWorld)
    now.size = size
    now.view.copy(camera.matrixWorld)
    now.frames = same ? now.frames + 1 : 0
    if (now.frames < SETTLED) return
    const picture = gl.domElement.toDataURL('image/webp', 0.92)
    for (const resolve of wanted) resolve(picture)
    wanted = []
  }, 1000)
  return null
}
