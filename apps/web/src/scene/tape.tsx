import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide } from 'three'
import { metres } from '../model/geometry.ts'
import { footprint, itemOf } from '../model/layout.ts'
import type { Item, Point, Spot } from '../model/schema.ts'
import { useStore } from '../state/store.ts'
import { useShown } from '../state/use-shown.ts'

const TAPE = '#1f7fc4'
const WIDTH = 24
/** Strips run past the corners, as tape does when it is torn by hand. */
const OVERRUN = 45

/** Marks a footprint on the floor, the way people tape out furniture in an empty flat. */
export function Tape() {
  const selection = useStore((s) => s.selection)
  const pointingAt = useStore((s) => s.pointingAt)
  const items = useStore((s) => s.items)
  const design = useShown()
  const selected = selection?.kind === 'spot' ? selection.id : null
  const strips = (id: string | null, faint: boolean) => {
    const spot = design?.spots.find((s) => s.id === id)
    const item = spot && itemOf(spot, items)
    return spot && item && <Strips spot={spot} item={item} faint={faint} />
  }
  return (
    <>
      {strips(selected, false)}
      {pointingAt !== selected && strips(pointingAt, true)}
    </>
  )
}

function Strips({ spot, item, faint }: { spot: Spot; item: Item; faint: boolean }) {
  const geometry = useMemo(() => {
    const shape = footprint(spot, item)
    const points: number[] = []
    shape.forEach((a, i) => {
      const b = shape[(i + 1) % shape.length]!
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
      const out: Point = [along[1], -along[0]]
      const corner = (end: Point, past: number, side: number) => [
        metres(end[0] + along[0] * past + out[0] * side),
        // Each strip lies on the last, so where they cross does not flicker.
        0.016 + i * 0.0004,
        metres(end[1] + along[1] * past + out[1] * side),
      ]
      const [p, q] = [corner(a, -OVERRUN, 0), corner(b, OVERRUN, 0)]
      const [r, s] = [corner(b, OVERRUN, WIDTH), corner(a, -OVERRUN, WIDTH)]
      points.push(...p, ...q, ...r, ...p, ...r, ...s)
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
    // The still view leaves out anything without them.
    g.setAttribute('normal', new BufferAttribute(new Float32Array(points.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3))
    return g
  }, [spot, item])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <>
      {!faint && (
        <mesh geometry={geometry} raycast={() => null}>
          <meshBasicMaterial color={TAPE} side={DoubleSide} toneMapped={false} />
        </mesh>
      )}
      {/* The same strips again, showing through the furniture that covers them. */}
      <mesh geometry={geometry} raycast={() => null} renderOrder={10} userData={{ backdrop: true }}>
        <meshBasicMaterial
          color={TAPE}
          side={DoubleSide}
          toneMapped={false}
          transparent
          opacity={0.45}
          depthTest={false}
          depthWrite={false}
        />
      </mesh>
    </>
  )
}
