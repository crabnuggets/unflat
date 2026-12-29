import { useMemo, useState } from 'react'
import { coveProblems } from '../model/cove.ts'
import { displaced, fittingRoom } from '../model/fittings.ts'
import { wallAxes } from '../model/geometry.ts'
import { bendable, cornerKey, roundable, shapeOf } from '../model/shaped.ts'
import { shape, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { NumberField } from './number-field.tsx'

/** The cove, bent walls and rounded corners of a room. */
export function Curves({ room }: { room: string }) {
  const imported = useStore((s) => s.flat)!
  const design = useStore((s) => s.design)!
  const flat = useFlat()
  const { refused } = shapeOf(imported, design)
  const { walls, corners } = useMemo(() => {
    const name = (id: string) => imported.rooms.find((r) => r.id === id)!.name
    const walls = imported.walls.flatMap((wall) => {
      const found = bendable(imported, wall.id)
      if (typeof found === 'string' || !found.rooms.includes(room)) return []
      const beyond = found.rooms.find((r) => r !== room) ?? room
      return [
        {
          id: wall.id,
          beyond,
          name: `Wall to ${name(beyond)}, ${(wallAxes(wall).length / 1000).toFixed(1)} m`,
          side: found.rooms[0] === room ? 1 : -1,
        },
      ]
    })
    return { walls, corners: roundable(imported, room).map(({ at, behind }) => ({ at, behind, name: `Corner of ${name(behind)}` })) }
  }, [imported, room])
  const covered = coveProblems(
    flat,
    design,
    flat.rooms.find((r) => r.id === room)!,
  )
  // A curve that is changed from this room can also take a fitting from the room behind it.
  const touched = new Set([room, ...corners.map((c) => c.behind), ...walls.map((w) => w.beyond)])
  const gone = displaced(imported, flat).flatMap((f) => {
    const own = fittingRoom(imported, f)
    return own && touched.has(own.id)
      ? [{ id: f.id, text: `A ${f.kind} in ${own.name} has to move, because its part of the wall is gone` }]
      : []
  })

  return (
    <section>
      <h3>Curves</h3>
      <div className="curves">
        <Curve label="Cove along the ceiling" value={design.coves[room] ?? 0} min={0} change={(cove) => ({ do: 'room', room, cove })} />
        {covered.length > 0 && (
          <ul className="problems">
            {covered.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}
        {corners.map(({ at, name }) => (
          <Curve
            key={at.join()}
            label={name}
            value={design.corners.find((c) => cornerKey(c) === cornerKey({ room, at }))?.radius ?? 0}
            min={0}
            mark={{ at }}
            left={refused.get(cornerKey({ room, at }))}
            change={(radius) => ({ do: 'corner', room, at, radius })}
          />
        ))}
        {walls.map(({ id, name, beyond, side }) => (
          <Curve
            key={id}
            label={name}
            value={(design.bends[id] ?? 0) * side}
            mark={{ wall: id }}
            left={refused.get(id)}
            change={(by) => ({ do: 'bend', wall: id, into: by < 0 ? beyond : room, by: Math.abs(by) })}
          />
        ))}
        {gone.length > 0 && (
          <ul className="problems">
            {gone.map(({ id, text }) => (
              <li key={id}>{text}</li>
            ))}
          </ul>
        )}
      </div>
      <p className="hint">
        {corners.length > 0 ? 'Coves and corners take a radius. ' : 'A cove takes its radius. '}
        {walls.length > 0 && 'A wall takes how far its middle moves into this room, or out of it if the number is negative. '}
        Structural walls, outside walls and walls with a door or window stay straight.
      </p>
    </section>
  )
}

function Curve(props: {
  label: string
  value: number
  min?: number
  mark?: { wall: string } | { at: [number, number] }
  /** Why the flat is drawn without it, as when a new import has other walls. */
  left?: string
  change: (value: number) => Parameters<typeof shape>[0]
}) {
  const { label, value, min, mark = null, left, change } = props
  const [refused, setRefused] = useState({ text: '', value })
  // Undo can change the value, and then the refusal is about nothing.
  const wrong = (refused.value === value && refused.text) || left
  return (
    <div
      onFocus={() => {
        setRefused({ text: '', value })
        useStore.setState({ marked: mark })
      }}
      onBlur={() => useStore.setState({ marked: null })}
    >
      <NumberField
        label={label}
        unit="mm"
        value={value}
        step={10}
        min={min}
        onChange={(next) => setRefused({ text: shape(change(next), `curve ${label}`), value })}
      />
      {wrong && (
        <p className="wrong" role="status">
          {wrong}
        </p>
      )}
    </div>
  )
}
