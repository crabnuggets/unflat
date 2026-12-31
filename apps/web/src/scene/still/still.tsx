import { useInteractive } from '@pascal-app/core'
import { holdLiveFrame, useViewer } from '@pascal-app/viewer'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { type PerspectiveCamera, Vector3 } from 'three'
import type { Design, Flat } from '../../model/schema.ts'
import { useStore } from '../../state/store.ts'
import { spotNodeId } from '../build-scene.ts'
import { capturing } from '../capture.tsx'
import { complete } from '../programs.ts'
import { type Seen, shaped, visible } from './geometry.ts'
import { modelOf } from './model.ts'
import { skyAt } from './sky.ts'
import { brightness, type Rgb, Tracer } from './tracer.ts'

/** How long the view must rest before a picture starts, in ms. */
const REST = 250
/** Runs before the picture is good enough to show, and before it is as good as it gets. */
const FIRST = 8
const ENOUGH = 1500
const MOST_PIXELS = 3_000_000

/** Changes whenever a picture of the scene would. */
function signature(pieces: Seen[]) {
  let sum = pieces.length
  pieces.forEach((p, i) => {
    const m = p.matrix.elements
    const at = (i % 97) + 1
    sum += at * (m[0] + m[2] * 3 + m[12] * 5 + m[13] * 7 + m[14] * 11 + p.mesh.geometry.id * 0.013)
    for (const material of p.materials) sum += at * material.id * 0.0171
  })
  return sum
}

/**
 * When you stand still, swaps Pascal's quick view for a picture made by following light: real shade, bounce
 * and glow. Moving goes straight back to the quick view, so walking stays as smooth as before.
 */
export function Still({ flat, design, minutes }: { flat: Flat; design: Design; minutes: number }) {
  const { gl, scene, camera, size } = useThree()
  const quality = useViewer((s) => s.renderQuality)
  const now = useRef({ flat, design, minutes })
  now.current = { flat, design, minutes }
  const state = useRef<{
    tracer: Tracer
    canvas: HTMLCanvasElement
    since: number
    view: string
    model: string | null
    /** Whether the tracer could not take the model it was last given. */
    failed: boolean
    turn: number
    checked: number
    loading: boolean
    exposure: number
    balance: [number, number, number]
    release: (() => void) | null
  } | null>(null)

  useEffect(() => {
    if (quality === 'low') return
    const canvas = document.createElement('canvas')
    canvas.className = 'still'
    gl.domElement.parentElement!.append(canvas)
    let gone = false
    void Tracer.create(canvas).then((tracer) => {
      if (gone) return tracer?.dispose()
      if (tracer)
        state.current = {
          tracer,
          canvas,
          since: performance.now(),
          view: '',
          model: null,
          failed: false,
          turn: 0,
          checked: 0,
          loading: false,
          exposure: 0,
          balance: [1, 1, 1],
          release: null,
        }
    })
    return () => {
      gone = true
      state.current?.release?.()
      state.current?.tracer.dispose()
      state.current = null
      canvas.remove()
    }
  }, [gl, quality])

  // After the camera has moved for this frame and before Pascal draws.
  useFrame(() => {
    const s = state.current
    if (!s) return
    const lit = useInteractive.getState().items
    const lamps = now.current.design.spots.map((x) => (lit[spotNodeId(x.id)]?.controlValues[0] ? 1 : 0)).join('')
    const view = [...camera.matrixWorld.elements.map((e) => e.toFixed(4)), size.width, size.height, minutes, lamps].join()
    const time = performance.now()
    const hide = () => {
      s.canvas.dataset.shown = 'false'
      s.release?.()
      s.release = null
    }
    // A comparison is a photo of Pascal's canvas, which must be drawing, held against the same kind of picture.
    // Until Pascal's own picture is complete, it must be drawing too.
    if (view !== s.view || useStore.getState().comparison || capturing() || !complete()) {
      s.view = view
      s.since = time
      s.tracer.runs = 0
      s.exposure = 0
      hide()
      return
    }
    if (s.tracer.lost) {
      hide()
      state.current = null
      return
    }
    if (time - s.since < REST || s.loading) return

    if (time - s.checked > 400) {
      s.checked = time
      const pieces = visible(scene)
      const next = `${signature(pieces)} ${lamps}`
      if (next !== s.model) {
        hide()
        s.loading = true
        const { flat, design } = now.current
        const load = async () => {
          const ready = await shaped(pieces)
          if (state.current === s) await s.tracer.setModel(modelOf(ready, flat, design), quality === 'high' ? 2048 : 1024)
        }
        void load().then(
          () => {
            s.model = next
            s.failed = false
            s.view = ''
            s.loading = false
          },
          // Leaves the quick view in place until something changes. Trying again would fail the same way.
          (error) => {
            s.model = next
            s.failed = true
            s.loading = false
            if (state.current === s) console.error('Could not make a picture of this view', error)
          },
        )
        return
      }
    }
    if (!s.failed && s.tracer.runs === 0 && s.exposure === 0) {
      begin(s)
      // Leaving the walk throws away the graphics device, along with whatever it was still doing.
      settle(s, view).catch((error) => state.current === s && console.error('Could not make a picture of this view', error))
    }
  }, 0.95)

  function begin(s: NonNullable<typeof state.current>) {
    const { flat, design, minutes } = now.current
    const sky = skyAt(flat, minutes)
    const lit = useInteractive.getState().items
    const lamps = design.spots.some((x) => lit[spotNodeId(x.id)]?.controlValues[0])
    s.tracer.setSky(sky, lamps)
    const lens = camera as PerspectiveCamera
    const tall = Math.tan((lens.fov * Math.PI) / 360)
    const [right, up, back] = [new Vector3(), new Vector3(), new Vector3()]
    lens.matrixWorld.extractBasis(right, up, back)
    let [width, height] = [gl.domElement.width, gl.domElement.height]
    const shrink = Math.min(1, Math.sqrt(MOST_PIXELS / (width * height)))
    ;[width, height] = [Math.round(width * shrink), Math.round(height * shrink)]
    s.tracer.setEye(
      {
        at: lens.getWorldPosition(new Vector3()),
        ahead: back.negate(),
        right: right.multiplyScalar((tall * width) / height),
        up: up.multiplyScalar(tall),
      },
      width,
      height,
    )
    s.exposure = -1
  }

  /** Adds runs until the picture is as good as it gets or the view changes. */
  async function settle(s: NonNullable<typeof state.current>, view: string) {
    const turn = ++s.turn
    const current = () => state.current === s && s.turn === turn && s.view === view && !s.loading
    let shown = 0
    while (current() && s.tracer.runs < ENOUGH) {
      if (!(await s.tracer.step())) {
        // The last slice for the view before this one may still be going.
        await new Promise((done) => setTimeout(done, 0))
        continue
      }
      if (!current()) return
      const { runs } = s.tracer
      s.canvas.dataset.runs = `${runs}`
      if (s.exposure <= 0 && runs === 4) {
        const seen = await s.tracer.meter()
        // Without any light, as in a closed store room, the quick view is of more use than a black picture.
        if (!seen || !current()) return
        const evening = skyAt(now.current.flat, now.current.minutes).height < 0
        s.exposure = (evening ? 0.6 : 0.76) / seen.middle
        // Like eyes, a camera gets used to the colour of the light, but lamplight should still look warm. After dark
        // it corrects blue more than red and green. With one power for all, the warmth left is yellow, not amber.
        const powers: Rgb = evening ? [0.55, 0.55, 0.7] : [0.86, 0.86, 0.86]
        const grey = brightness(seen.color)
        s.balance = seen.color.map((c, i) => (grey / c) ** powers[i]!) as Rgb
        s.tracer.expect(3 / s.exposure, (evening ? 0.9 : 0.8) / s.exposure)
        continue
      }
      const time = performance.now()
      if (runs < FIRST || s.exposure <= 0 || (time - shown < 200 && runs < ENOUGH)) continue
      shown = time
      s.tracer.show(s.exposure, s.balance)
      if (s.canvas.dataset.shown === 'true') continue
      s.canvas.dataset.shown = 'true'
      setTimeout(() => {
        if (current() && !s.release) s.release = holdLiveFrame(10 * 60_000)
      }, 700)
    }
  }
  return null
}
