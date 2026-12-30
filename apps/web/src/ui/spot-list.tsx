import { EyeOff, Plus, TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { area } from '../model/geometry.ts'
import { itemOf, problems, roomOf } from '../model/layout.ts'
import { select, selectedRoom, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { Thumb } from './thumb.tsx'

export function SpotList() {
  const flat = useFlat()
  const design = useStore((s) => s.design)!
  const items = useStore((s) => s.items)
  const selection = useStore((s) => s.selection)
  const guest = useStore((s) => s.guest)
  const current = selectedRoom()
  const room = flat.rooms.find((r) => r.id === current)

  const listed = useMemo(
    () =>
      design.spots
        .map((spot) => ({ spot, room: roomOf(flat, spot)?.id, wrong: guest ? undefined : problems(spot, flat, design, items)[0] }))
        .filter((s) => !current || s.room === current),
    [design, flat, items, current, guest],
  )
  const shown = current ? listed : listed.filter((s) => s.wrong)
  const total = flat.rooms.filter((r) => r.kind !== 'ledge').reduce((sum, r) => sum + area(r.polygon), 0) / 1e6

  return (
    <section className="spots">
      <header>
        <h2>{room ? room.name : flat.name}</h2>
        <p>{room ? `${(area(room.polygon) / 1e6).toFixed(1)} m²` : `${total.toFixed(0)} m² of clear floor`}</p>
      </header>
      {!room && (
        <p className="hint">
          {shown.length > 0 ? 'These pieces do not fit where they stand:' : 'Choose a room on the plan, or click any piece of furniture.'}
        </p>
      )}
      <ul>
        {shown.map(({ spot, wrong }) => (
          <li key={spot.id}>
            <button
              type="button"
              className="spot-row"
              aria-current={selection?.kind === 'spot' && selection.id === spot.id}
              onClick={() => select({ kind: 'spot', id: spot.id })}
            >
              <Thumb item={itemOf(spot, items)} />
              <span className="spot-text">
                <span className="spot-name">{spot.name}</span>
                <span className={wrong ? 'wrong' : 'quiet'}>{wrong ? wrong.text : itemOf(spot, items)?.name}</span>
              </span>
              {spot.hidden && <EyeOff size={15} aria-label="Hidden" />}
              {wrong && <TriangleAlert size={15} aria-label="Does not fit" className="wrong" />}
            </button>
          </li>
        ))}
      </ul>
      {room && !guest && (
        <button type="button" className="button wide" onClick={() => useStore.setState({ adding: { room: room.id } })}>
          <Plus size={16} aria-hidden="true" /> Add furniture
        </button>
      )}
    </section>
  )
}
