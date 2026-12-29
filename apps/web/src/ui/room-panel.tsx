import { X } from 'lucide-react'
import { CEILINGS, DOORS, FLOORS, WALLS } from '../model/finishes.ts'
import { area, bounds } from '../model/geometry.ts'
import { edit, finishRoom, select, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { Curves } from './curves.tsx'
import { Swatches } from './swatches.tsx'

export function RoomPanel({ id }: { id: string }) {
  const flat = useFlat()
  const design = useStore((s) => s.design)!
  const room = flat.rooms.find((r) => r.id === id)
  const finish = design.rooms[id]
  if (!room || !finish) return null
  const box = bounds(room.polygon)
  const [across, down] = [box.right - box.left, box.bottom - box.top]
  const square = Math.abs(area(room.polygon) - across * down) < 1000
  const same = flat.rooms.filter((r) => r.kind === room.kind && r.id !== id && r.kind !== 'ledge')

  return (
    <>
      <header className="panel-head">
        <div>
          <h2>{room.name}</h2>
          <p className="quiet">
            {(area(room.polygon) / 1e6).toFixed(1)} m², {Math.round(across)} × {Math.round(down)} mm{square ? '' : ' at its widest'}
          </p>
        </div>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => select(null)}>
          <X size={18} />
        </button>
      </header>
      <section>
        <h3>Finishes</h3>
        <Swatches label="Floor" value={finish.floor} choices={FLOORS} onChange={(floor) => finishRoom(id, { floor })} />
        <Swatches label="Walls" value={finish.walls} choices={WALLS} onChange={(walls) => finishRoom(id, { walls })} />
        <Swatches label="Ceiling" value={finish.ceiling} choices={CEILINGS} onChange={(ceiling) => finishRoom(id, { ceiling })} />
        {same.length > 0 && (
          <button
            type="button"
            className="button wide"
            onClick={() =>
              edit((d) => ({ ...d, rooms: { ...d.rooms, ...Object.fromEntries(same.map((r) => [r.id, finish])) } }))
            }
          >
            Use these in every {room.kind}
          </button>
        )}
      </section>
      {room.kind !== 'ledge' && <Curves room={id} />}
      <section>
        <h3>Whole flat</h3>
        <Swatches label="Doors" value={design.doors} choices={DOORS} onChange={(doors) => edit((d) => ({ ...d, doors }))} />
      </section>
    </>
  )
}
