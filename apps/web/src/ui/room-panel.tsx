import { CEILINGS, DOORS, FLOORS, WALLS } from '../model/finishes.ts'
import { edit, finishRoom, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { Curves } from './curves.tsx'
import { RoomHead } from './room-head.tsx'
import { Swatches } from './swatches.tsx'

export function RoomPanel({ id }: { id: string }) {
  const flat = useFlat()
  const design = useStore((s) => s.design)!
  const room = flat.rooms.find((r) => r.id === id)
  const finish = design.rooms[id]
  if (!room || !finish) return null
  const same = flat.rooms.filter((r) => r.kind === room.kind && r.id !== id && r.kind !== 'ledge')

  return (
    <>
      <RoomHead room={room} />
      <section>
        <h3>Finishes</h3>
        <Swatches label="Floor" value={finish.floor} choices={FLOORS} onChange={(floor) => finishRoom(id, { floor })} />
        <Swatches label="Walls" value={finish.walls} choices={WALLS} onChange={(walls) => finishRoom(id, { walls })} />
        <Swatches label="Ceiling" value={finish.ceiling} choices={CEILINGS} onChange={(ceiling) => finishRoom(id, { ceiling })} />
        {same.length > 0 && (
          <button
            type="button"
            className="button wide"
            onClick={() => edit((d) => ({ ...d, rooms: { ...d.rooms, ...Object.fromEntries(same.map((r) => [r.id, finish])) } }))}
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
