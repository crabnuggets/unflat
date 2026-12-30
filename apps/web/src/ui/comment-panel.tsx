import { X } from 'lucide-react'
import { useState } from 'react'
import { pinOf } from '../model/comments.ts'
import { doorName, type Items } from '../model/layout.ts'
import type { Comment, Design, Flat } from '../model/schema.ts'
import { addComment, changeComment, type Draft, select, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'

/** What a comment is on, such as "Sofa, fabric" or "Wall". */
function subject({ on }: Pick<Comment, 'on'>, flat: Flat, design: Design) {
  if (on.kind === 'spot') {
    const name = design.spots.find((s) => s.id === on.spot)?.name ?? 'A piece that was removed'
    return on.part ? `${name}, ${on.part.replaceAll('_', ' ')}` : name
  }
  const opening = on.kind === 'opening' && flat.openings.find((o) => o.id === on.opening)
  const name = !opening ? on.kind : opening.kind === 'window' ? 'window' : doorName(flat, opening)
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** What a comment is on and the room that is in now, such as "Sofa, fabric, Living". */
export function about(comment: Pick<Comment, 'on' | 'room' | 'point'>, flat: Flat, design: Design, items: Items) {
  const { room } = pinOf(comment, flat, design, items)
  return [subject(comment, flat, design), flat.rooms.find((r) => r.id === room)?.name].filter(Boolean).join(', ')
}

function Head({ title, comment }: { title: string; comment: Pick<Comment, 'on' | 'room' | 'point'> }) {
  const design = useStore((s) => s.design)!
  const items = useStore((s) => s.items)
  const flat = useFlat()
  return (
    <header className="panel-head">
      <div>
        <h2>{title}</h2>
        <p className="quiet">{about(comment, flat, design, items)}</p>
      </div>
      <button type="button" className="icon-button" aria-label="Close" onClick={() => select(null)}>
        <X size={18} />
      </button>
    </header>
  )
}

/** A box to write in, that keeps the text if it could not be saved. */
function Write(props: { label: string; send: string; start?: string; focus?: boolean; onSend: (text: string) => Promise<string> }) {
  const { label, send, start = '', focus, onSend } = props
  const [text, setText] = useState(start)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState('')
  const submit = async () => {
    if (!text.trim() || sending) return
    setSending(true)
    const failed = await onSend(text)
    setSending(false)
    setFailure(failed)
    if (!failed) setText('')
  }
  return (
    <form
      className="write"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <textarea
        aria-label={label}
        placeholder={label}
        value={text}
        maxLength={4000}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The user has just asked to write.
        autoFocus={focus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
          e.preventDefault()
          void submit()
        }}
      />
      {failure && (
        <p className="problems" role="alert">
          {failure}
        </p>
      )}
      <button type="submit" className="button strong" disabled={!text.trim() || sending}>
        {send}
      </button>
    </form>
  )
}

export function NewCommentPanel({ draft }: { draft: Draft }) {
  return (
    <>
      <Head title="New comment" comment={draft} />
      <img className="seen" src={draft.picture} alt="The view, with a ring around the pin" />
      <Write label="What would you like to change?" send="Add comment" focus onSend={(text) => addComment(draft, text)} />
      <p className="hint">When you have added your comments, ask Claude Code to address them.</p>
    </>
  )
}

const WHO = { user: 'You', claude: 'Claude' }
export const when = (at: string) =>
  new Date(at).toLocaleString('en-SG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export function CommentPanel({ id }: { id: string }) {
  const comment = useStore((s) => s.comments.find((c) => c.id === id))
  const [editing, setEditing] = useState(false)
  const [failure, setFailure] = useState('')
  if (!comment) return null
  const { number, text, state, replies, createdAt } = comment
  const move = async (to: 'open' | 'resolved') => setFailure(await changeComment(id, { state: to }))

  return (
    <>
      <Head title={`Comment ${number}`} comment={comment} />
      <img className="seen" src={`/comments/${id}.webp`} alt="The view when you wrote this, with a ring around the pin" />
      {editing && replies.length === 0 ? (
        <Write
          label="Your comment"
          send="Save"
          start={text}
          focus
          onSend={async (next) => {
            const failed = await changeComment(id, { text: next })
            if (!failed) setEditing(false)
            return failed
          }}
        />
      ) : (
        <ul className="replies">
          <li>
            <span className="quiet">You, {when(createdAt)}</span>
            <p className="said">{text}</p>
            {replies.length === 0 && (
              <button type="button" className="link" onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
          </li>
          {replies.map((r) => (
            <li key={r.at + r.by}>
              <span className="quiet">
                {WHO[r.by]}, {when(r.at)}
              </span>
              <p className="said">{r.text}</p>
            </li>
          ))}
        </ul>
      )}
      <section>
        {state === 'done' && <p className="fits">Claude has done this. Resolve it if you agree, or reply to ask for more.</p>}
        {state === 'resolved' && <p className="quiet">You resolved this.</p>}
        <button type="button" className="button wide" onClick={() => void move(state === 'resolved' ? 'open' : 'resolved')}>
          {state === 'resolved' ? 'Open it again' : 'Resolve'}
        </button>
        {failure && (
          <p className="problems" role="alert">
            {failure}
          </p>
        )}
      </section>
      {!editing && <Write label="Reply" send="Reply" onSend={(reply) => changeComment(id, { reply })} />}
    </>
  )
}
