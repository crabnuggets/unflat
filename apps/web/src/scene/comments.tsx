import { sceneRegistry } from '@pascal-app/core'
import { setSurfaceRaycastLayers } from '@pascal-app/viewer'
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { type Mesh, type Object3D, Raycaster, Vector2, Vector3 } from 'three'
import { type Clicked, pinOf, pinTo } from '../model/comments.ts'
import { metres } from '../model/geometry.ts'
import { roomAt } from '../model/layout.ts'
import type { Place } from '../model/schema.ts'
import { shaped } from '../model/shaped.ts'
import { type Draft, select, useStore } from '../state/store.ts'
import { useFlat, useShown } from '../state/use-shown.ts'
import { clickedNode } from './build-scene.ts'
import { captureNow } from './capture.tsx'

const toPlace = ({ x, y, z }: Vector3): Place => [Math.round(x * 1000), Math.round(z * 1000), Math.round(y * 1000)]
const toScene = ([x, y, height]: Place) => new Vector3(metres(x), metres(height), metres(y))

const seen = (object: Object3D | null): boolean => !object || (object.visible && seen(object.parent))

/** The first thing a ray meets that the user can see and comment on. */
function pick(ray: Raycaster, scene: Object3D): { clicked: Clicked; at: Place } | null {
  const ids = new Map([...sceneRegistry.nodes].map(([id, object]) => [object, id]))
  for (const { object, face, point } of ray.intersectObject(scene, true)) {
    const material = [(object as Mesh).material].flat()[face?.materialIndex ?? 0]
    if (!material?.visible || !seen(object)) continue
    let owner: Object3D | null = object
    while (owner && !ids.has(owner)) owner = owner.parent
    const clicked = owner && clickedNode(ids.get(owner)!, object.userData.slotId)
    if (clicked) return { clicked, at: toPlace(point) }
  }
  return null
}

const WIDEST = 1600

/** The picture with a ring where the pin is. A ring, so that it does not hide what it is on. */
function ringed(source: HTMLCanvasElement, at: Vector3) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, WIDEST / source.width)
  canvas.width = source.width * scale
  canvas.height = source.height * scale
  const context = canvas.getContext('2d')!
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  for (const [width, color] of [
    [9, '#fff'],
    [5, '#d3281c'],
  ] as const) {
    context.beginPath()
    context.arc(((at.x + 1) / 2) * canvas.width, ((1 - at.y) / 2) * canvas.height, 20, 0, 2 * Math.PI)
    context.lineWidth = width
    context.strokeStyle = color
    context.stroke()
  }
  return canvas
}

/** The picture as a data URL. It takes up to a second, but the page goes on meanwhile. */
async function encoded(canvas: HTMLCanvasElement) {
  const type = useStore.getState().guest ? 'image/jpeg' : 'image/webp'
  const image = await createImageBitmap(canvas)
  const worker = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' })
  const picture = await new Promise<string>((resolve) => {
    worker.onmessage = ({ data }) => resolve(data)
    // An update of the guest page can take the worker's file away while the page is open, and Safari before 16.4 cannot run it.
    worker.onerror = () => resolve(canvas.toDataURL(type, 0.85))
    worker.postMessage({ image, type }, [image])
  })
  worker.terminate()
  return picture
}

/** Puts a pin on what is clicked while the user is placing a comment, or on what the crosshair is on. */
export function PlaceComment() {
  const { camera, gl, scene, controls, invalidate } = useThree()
  const placing = useStore((s) => typeof s.commenting === 'string')
  const view = useStore((s) => s.view)

  // Runs again when the view changes: the overview and a walk share a camera.
  useEffect(() => {
    if (!placing) return
    const canvas = gl.domElement
    const aimed = document.pointerLockElement === canvas
    let live = true

    const pin = async (on: Vector2) => {
      if (useStore.getState().commenting !== 'placing') return
      const ray = new Raycaster()
      setSurfaceRaycastLayers(ray.layers)
      ray.setFromCamera(on, camera)
      const found = pick(ray, scene)
      const { flat, design, items } = useStore.getState()
      const pinned = found && pinTo(found.clicked, found.at, toPlace(camera.position), shaped(flat!, design!), design!, items)
      if (!pinned) {
        return useStore.setState({ notice: { text: 'There is nothing there to comment on' }, ...(aimed && { commenting: null }) })
      }
      useStore.setState({ commenting: 'taking' })
      // After a drag, the view eases on for 10 seconds. The picture is of what was clicked, so it does not wait for that.
      const orbit = controls as unknown as { enabled: boolean } | null
      if (orbit) orbit.enabled = false
      const taken = captureNow((source) => ringed(source, toScene(pinned.point).project(camera)))
      invalidate()
      const seen = await taken
      if (orbit) orbit.enabled = true
      // The user can cancel while the picture is taken, and place another pin.
      if (!live || useStore.getState().commenting !== 'taking') return
      const draft: Draft = { ...pinned, from: toPlace(camera.position), seen, picture: encoded(seen) }
      useStore.setState({ commenting: draft })
    }

    let down: PointerEvent | null = null
    const onDown = (e: PointerEvent) => {
      // A second finger zooms the view.
      down = e.button === 0 && e.isPrimary ? e : null
    }
    const onUp = (e: PointerEvent) => {
      // A drag turns the view. A finger slips further than a mouse when it only taps.
      const slip = e.pointerType === 'mouse' ? 4 : 10
      if (!down || Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > slip) return
      const box = canvas.getBoundingClientRect()
      void pin(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2))
    }
    // In a walk, Pascal would take the pointer again to look around.
    const onClick = (e: MouseEvent) => e.stopPropagation()
    canvas.style.cursor = 'crosshair'
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('click', onClick)
    if (aimed) {
      void pin(new Vector2(0, 0))
      document.exitPointerLock()
    }
    return () => {
      live = false
      // The view was changed, so the picture would not show what was clicked.
      if (useStore.getState().commenting === 'taking') useStore.setState({ commenting: 'placing' })
      canvas.style.cursor = ''
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('click', onClick)
    }
  }, [placing, view, camera, gl, scene, controls, invalidate])
  return null
}

/** The comments, where they were pinned. In a walk only those in the same room, because pins show through walls. */
export function Pins() {
  const { camera } = useThree()
  const comments = useStore((s) => s.comments)
  const commenting = useStore((s) => s.commenting)
  const selection = useStore((s) => s.selection)
  const items = useStore((s) => s.items)
  const walking = useStore((s) => s.view === 'walk')
  const comparing = useStore((s) => s.comparison !== null)
  const drawn = useStore((s) => s.drawn === s.view)
  const design = useShown()!
  const flat = useFlat()
  const [here, setHere] = useState<string | null>(null)
  useFrame(() => {
    if (!walking) return
    const [x, y] = toPlace(camera.position)
    const room = roomAt(flat, [x, y])?.id
    // A doorway is in no room.
    if (room && room !== here) setHere(room)
  })

  const pins = useMemo(() => comments.map((c) => ({ ...c, now: pinOf(c, flat, design, items) })), [comments, flat, design, items])
  if (comparing || !drawn) return null
  const chosen = selection?.kind === 'comment' ? selection.id : null
  return (
    <>
      {pins
        .filter((c) => c.id === chosen || (c.state !== 'resolved' && (!walking || c.now.room === here)))
        .map((c) => (
          <Html
            key={c.id}
            position={toScene(c.now.point)}
            center
            zIndexRange={[2, 1]}
            // While placing, a click goes through to what the pin is on, so that it can have another comment.
            style={{ pointerEvents: typeof commenting === 'string' ? 'none' : 'auto' }}
          >
            <button
              type="button"
              className="pin"
              data-state={c.state}
              aria-label={`Comment ${c.number}: ${c.text}`}
              aria-pressed={c.id === chosen}
              onClick={() => select({ kind: 'comment', id: c.id })}
            >
              {c.number}
            </button>
          </Html>
        ))}
      {commenting && typeof commenting === 'object' && (
        <Html position={toScene(commenting.point)} center zIndexRange={[2, 1]}>
          <span className="pin" aria-hidden="true" />
        </Html>
      )}
    </>
  )
}
