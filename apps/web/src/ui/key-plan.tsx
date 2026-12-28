import { area, bounds, onWall, wallAxes } from '../model/geometry.ts'
import type { Point } from '../model/schema.ts'
import { youAreHere } from '../scene/marker.ts'
import { frame, select, selectedRoom, useStore, walkIn } from '../state/store.ts'

const path = (points: Point[]) => `M${points.map((p) => p.join(' ')).join('L')}Z`

export function KeyPlan() {
  const flat = useStore((s) => s.flat)!
  const view = useStore((s) => s.view)
  useStore((s) => s.selection)
  useStore((s) => s.design)
  const current = selectedRoom()
  const box = bounds(flat.walls.flatMap((w) => [w.start, w.end]))
  const pad = 420
  const rooms = flat.rooms.filter((r) => r.kind !== 'ledge')

  const go = (id: string) => {
    if (view === 'walk') return walkIn(id)
    select({ kind: 'room', id })
    frame()
  }

  return (
    <nav className="key-plan" aria-label="Rooms">
      <svg
        viewBox={`${box.left - pad} ${box.top - pad} ${box.right - box.left + pad * 2} ${box.bottom - box.top + pad * 2}`}
        role="group"
        aria-label="Plan of the flat"
      >
        {rooms.map((room) => (
          // biome-ignore lint/a11y/useSemanticElements: an SVG shape cannot be a button element.
          <path
            key={room.id}
            d={path(room.polygon)}
            className="key-room"
            role="button"
            tabIndex={0}
            aria-label={room.name}
            aria-pressed={room.id === current}
            onClick={() => go(room.id)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              go(room.id)
            }}
          >
            <title>{`${room.name}, ${(area(room.polygon) / 1e6).toFixed(1)} m²`}</title>
          </path>
        ))}
        {flat.walls.map((wall) => {
          const { length } = wallAxes(wall)
          const half = wall.thickness / 2
          const corners = [onWall(wall, 0, -half), onWall(wall, length, -half), onWall(wall, length, half), onWall(wall, 0, half)]
          return <path key={wall.id} d={path(corners)} className={wall.height === undefined ? 'key-wall' : 'key-parapet'} />
        })}
        {flat.openings.map((o) => {
          const wall = flat.walls.find((w) => w.id === o.wall)!
          const half = wall.thickness / 2 + 10
          const [a, b] = [o.at - o.width / 2, o.at + o.width / 2]
          return (
            <path
              key={o.id}
              d={path([onWall(wall, a, -half), onWall(wall, b, -half), onWall(wall, b, half), onWall(wall, a, half)])}
              className={o.kind === 'window' ? 'key-window' : 'key-door'}
            />
          )
        })}
        {view === 'walk' && (
          <g
            className="you-are-here"
            ref={(el) => {
              youAreHere.current = el
            }}
          >
            <path d="M0 -900L-420 -200L420 -200Z" />
            <circle r="240" />
          </g>
        )}
      </svg>
    </nav>
  )
}
