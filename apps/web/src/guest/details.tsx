import { X } from 'lucide-react'
import { choicesFor, finishOf, partName } from '../model/finishes.ts'
import { itemOf, roomOf } from '../model/layout.ts'
import { standing } from '../model/threads.ts'
import { reply, select, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { Head, Thread, Write } from '../ui/comment-panel.tsx'
import { RoomHead } from '../ui/room-head.tsx'
import { chip } from '../ui/swatches.tsx'
import { size, Thumb } from '../ui/thumb.tsx'

function Finishes({ parts }: { parts: [name: string, finish: string][] }) {
  return (
    <section>
      <h3>Finishes</h3>
      <dl className="finishes">
        {parts.map(([name, id]) => {
          const finish = finishOf(id)
          return (
            <div key={name}>
              {finish && <span style={chip(finish)} />}
              <dt>{name}</dt>
              <dd className="quiet">{finish?.name}</dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}

/** One of the guest's own comments. */
export function CommentDetails({ id }: { id: string }) {
  const comment = useStore((s) => s.comments.find((c) => c.id === id))
  const host = useStore((s) => s.host)
  if (!comment || !('status' in comment)) return null
  const { number, status } = comment
  return (
    <>
      <Head title={`Comment ${number}`} comment={comment} />
      <img className="seen" src={`/comments/${id}.webp`} alt="The view when you wrote this, with a ring around the pin" />
      <Thread comment={comment} author="You" names={{ user: host, claude: `${host}'s AI assistant`, guest: 'You' }} />
      <p className={status === 'done' ? 'fits' : 'quiet'}>{standing(comment, host)}</p>
      {status !== 'sent' && status !== 'rejected' && <Write label="Reply" send="Send" onSend={(text) => reply(id, text)} />}
    </>
  )
}

export function RoomDetails({ id }: { id: string }) {
  const room = useFlat().rooms.find((r) => r.id === id)
  const design = useStore((s) => s.design)!
  const finish = design.rooms[id]
  if (!room) return null
  return (
    <>
      <RoomHead room={room} />
      {finish && (
        <Finishes
          parts={[
            ['Floor', finish.floor],
            ['Walls', finish.walls],
            ['Ceiling', finish.ceiling],
            ['Doors', design.doors],
          ]}
        />
      )}
    </>
  )
}

export function SpotDetails({ id }: { id: string }) {
  const spot = useStore((s) => s.design!.spots.find((x) => x.id === id))
  const items = useStore((s) => s.items)
  const flat = useFlat()
  const item = spot && itemOf(spot, items)
  if (!spot || !item) return null
  const room = roomOf(flat, spot)
  const finishes = { ...item.slots, ...spot.finishes[item.id] }
  const parts = Object.keys(item.slots).filter((part) => choicesFor(item.slots[part]!).length > 0)
  return (
    <>
      <header className="panel-head">
        <div>
          <h2>{spot.name}</h2>
          {room && (
            <button type="button" className="link" onClick={() => select({ kind: 'room', id: room.id })}>
              {room.name}
            </button>
          )}
        </div>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => select(null)}>
          <X size={18} />
        </button>
      </header>
      <section className="shown">
        <Thumb item={item} />
        <p>
          <span className="spot-name">{item.name}</span>
          <span className="quiet">{size(item)}</span>
        </p>
      </section>
      {parts.length > 0 && <Finishes parts={parts.map((part) => [partName(part), finishes[part]!])} />}
    </>
  )
}
