import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Vector3 } from 'three'
import { area, metres, roomiest } from '../model/geometry.ts'
import { baseHeight, clearances, heights, itemOf } from '../model/layout.ts'
import { useStore } from '../state/store.ts'
import { useShown } from '../state/use-shown.ts'

/** The SVG over the canvas that dimension lines and room names are drawn in. */
export const layer: { current: SVGSVGElement | null } = { current: null }

const SVG = 'http://www.w3.org/2000/svg'
const TICK = 5

function element(name: string, className: string, parent: Element, text?: string) {
  const el = document.createElementNS(SVG, name)
  el.setAttribute('class', className)
  if (text) el.textContent = text
  parent.append(el)
  return el
}

/** Keeps the free distances around the selected piece, and the room names, drawn over the view. */
export function Annotations() {
  const { camera, size, invalidate } = useThree()
  const view = useStore((s) => s.view)
  const looking = useStore((s) => s.looking)
  const selection = useStore((s) => s.selection)
  const flat = useStore((s) => s.flat)!
  const items = useStore((s) => s.items)
  const design = useShown()!
  const comparing = useStore((s) => s.comparison !== null)

  const lines = useMemo(() => {
    const spot = selection?.kind === 'spot' ? design.spots.find((s) => s.id === selection.id) : undefined
    const item = spot && itemOf(spot, items)
    if (!spot || !item || looking || comparing) return []
    const y = item.mount === 'floor' ? metres(baseHeight(spot, design, items)) + 0.02 : metres(baseHeight(spot, design, items))
    // A side that all but touches something has no room for a line.
    return clearances(spot, flat, design, items)
      .filter((c) => c.distance > 15)
      .map(({ from, to, distance }) => ({
        ends: [from, to].map((p) => new Vector3(metres(p[0]), y, metres(p[1]))) as [Vector3, Vector3],
        text: `${Math.round(distance)}`,
      }))
  }, [selection, design, flat, items, looking, comparing])

  const names = useMemo(
    () =>
      view === 'plan' && !comparing
        ? flat.rooms
            .filter((r) => r.kind !== 'ledge')
            .map((r) => {
              const [x, z] = roomiest(r.polygon)
              return { at: new Vector3(metres(x), 0, metres(z)), text: r.name, size: `${(area(r.polygon) / 1e6).toFixed(1)} m²` }
            })
        : [],
    [view, flat, comparing],
  )

  const pointingAt = useStore((s) => s.pointingAt)
  const dragging = useStore((s) => s.dragged !== null)
  const pointed = useMemo(() => {
    const spot = design.spots.find((s) => s.id === pointingAt)
    const item = spot && itemOf(spot, items)
    const chosen = selection?.kind === 'spot' && selection.id === pointingAt
    if (!spot || !item || chosen || view === 'walk' || dragging) return null
    const top = metres(heights(spot, item, flat, design, items)[1])
    return { at: new Vector3(metres(spot.position[0]), top, metres(spot.position[1])), text: spot.name }
  }, [pointingAt, selection, design, flat, items, view, dragging])

  const drawn = useMemo(() => ({ update: () => {} }), [])
  useEffect(() => {
    const svg = layer.current
    if (!svg) return
    svg.replaceChildren()
    const rooms = names.map(({ at, text, size: m2 }) => {
      const g = element('g', 'room-name', svg)
      element('text', '', g, text)
      element('text', 'room-size', g, m2).setAttribute('dy', '15')
      return { at, g }
    })
    const dims = lines.map(({ ends, text }) => {
      const g = element('g', 'dimension', svg)
      return { ends, g, line: element('path', '', g), label: element('text', '', g, text) }
    })
    if (pointed) {
      const g = element('g', 'pointed', svg)
      const text = element('text', '', g, pointed.text) as SVGTextElement
      text.setAttribute('y', '-14')
      rooms.push({ at: pointed.at, g })
    }
    const p = new Vector3()
    const project = (v: Vector3) => {
      p.copy(v).project(camera)
      return { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height, seen: p.z < 1 }
    }
    drawn.update = () => {
      for (const { at, g } of rooms) {
        const { x, y } = project(at)
        g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
      }
      for (const { ends, g, line, label } of dims) {
        const [a, b] = [project(ends[0]), project(ends[1])]
        const length = Math.hypot(b.x - a.x, b.y - a.y)
        g.setAttribute('visibility', a.seen && b.seen && length > 14 ? 'visible' : 'hidden')
        if (!a.seen || !b.seen) continue
        const tick = (q: { x: number; y: number }) =>
          `M${(q.x - TICK).toFixed(1)} ${(q.y + TICK).toFixed(1)}L${(q.x + TICK).toFixed(1)} ${(q.y - TICK).toFixed(1)}`
        line.setAttribute('d', `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}${tick(a)}${tick(b)}`)
        label.setAttribute('x', ((a.x + b.x) / 2).toFixed(1))
        label.setAttribute('y', ((a.y + b.y) / 2 + 4).toFixed(1))
      }
    }
    invalidate()
    return () => {
      drawn.update = () => {}
      svg.replaceChildren()
    }
  }, [lines, names, pointed, camera, size, drawn, invalidate])

  useFrame(() => {
    camera.updateMatrixWorld()
    drawn.update()
  })
  return null
}
