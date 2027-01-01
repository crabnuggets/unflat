import { X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { pinOf } from '../model/comments.ts'
import { doorName, type Items } from '../model/layout.ts'
import { type Comment, type Design, type Flat, guestOf, pictureOf, type Reply } from '../model/schema.ts'
import { addComment, changeComment, decide, type Draft, reply, select, useStore } from '../state/store.ts'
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

export function Head({ title, comment }: { title: string; comment: Pick<Comment, 'on' | 'room' | 'point'> }) {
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
export function Write(props: { label: string; send: string; start?: string; focus?: boolean; onSend: (text: string) => Promise<string> }) {
  const { label, send, start = '', focus, onSend } = props
  const [text, setText] = useState(start)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState('')
  // What a guest writes goes over the internet, so it can take a while.
  const guest = useStore((s) => s.guest)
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
        {sending && guest ? 'Sending' : send}
      </button>
    </form>
  )
}

export function NewCommentPanel({ draft }: { draft: Draft }) {
  const host = useStore((s) => s.host)
  return (
    <>
      <Head title="New comment" comment={draft} />
      <canvas
        className="seen"
        role="img"
        aria-label="The view, with a ring around the pin"
        width={draft.seen.width}
        height={draft.seen.height}
        ref={(canvas) => canvas?.getContext('2d')!.drawImage(draft.seen, 0, 0)}
      />
      <Write label="What would you like to change?" send={host ? 'Send' : 'Add comment'} focus onSend={(text) => addComment(draft, text)} />
      <p className="hint">
        {host
          ? `${host} reads this first, and may ask an AI assistant to make the change. Other guests do not see it.`
          : 'When you have added your comments, ask Claude Code to address them.'}
      </p>
    </>
  )
}

export const when = (at: string) =>
  new Date(at).toLocaleString('en-SG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

interface Said {
  comment: Pick<Comment, 'text' | 'createdAt' | 'replies'>
  author: string
  names: Record<Reply['by'], string>
  /** Goes under the comment itself. */
  children?: ReactNode
}

/** A comment and the replies on it. */
export function Thread({ comment, author, names, children }: Said) {
  return (
    <ul className="replies">
      <li>
        <span className="quiet">
          {author}, {when(comment.createdAt)}
        </span>
        <p className="said">{comment.text}</p>
        {children}
      </li>
      {comment.replies.map((r) => (
        <li key={r.at + r.by}>
          <span className="quiet">
            {names[r.by]}, {when(r.at)}
          </span>
          <p className="said">{r.text}</p>
        </li>
      ))}
    </ul>
  )
}

/** Something a guest wrote, for the owner to read before it becomes a comment. */
export function MessagePanel({ id }: { id: string }) {
  const message = useStore((s) => s.messages.find((m) => m.id === id))
  const on = useStore((s) => s.comments.find((c) => c.id === message?.comment))
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  // The comment that a reply is on can take a moment to arrive.
  const where = on ?? message?.pin
  if (!message || !where) return null
  const { guest, text, at, pin } = message
  const choose = async (approve: boolean) => {
    setBusy(true)
    setFailure(await decide(message, approve))
    setBusy(false)
  }
  return (
    <>
      <Head title={on ? `${guest} replied` : `${guest} commented`} comment={where} />
      {pin && (
        <a href={`/unread/${id}.jpg`} target="_blank" rel="noreferrer" title="Open the picture at full size">
          <img className="seen" src={`/unread/${id}.jpg`} alt={`What ${guest} saw, with a ring around the pin`} />
        </a>
      )}
      {on && <Thread comment={on} author={guest} names={{ user: 'You', claude: 'Claude', guest }} />}
      <div className="unread">
        <span className="quiet">
          {guest}, {when(at)}
        </span>
        <p className="said">{text}</p>
      </div>
      <section>
        <button type="button" className="button wide strong" disabled={busy} onClick={() => void choose(true)}>
          Approve
        </button>
        <button type="button" className="button wide" disabled={busy} onClick={() => void choose(false)}>
          {on ? 'Leave it out' : 'Not planned'}
        </button>
        {failure && (
          <p className="problems" role="alert">
            {failure}
          </p>
        )}
      </section>
      <p className="hint">
        Claude cannot see this yet.{' '}
        {on
          ? 'Approving adds it to the comment and opens that again, so that Claude looks at it.'
          : `Approving makes it a comment, which Claude can read, picture and all. After your next Update, ${guest} sees what you chose.`}
      </p>
    </>
  )
}

export function CommentPanel({ id }: { id: string }) {
  const comment = useStore((s) => s.comments.find((c) => c.id === id))
  const [editing, setEditing] = useState(false)
  const [failure, setFailure] = useState('')
  if (!comment) return null
  const { number, text, state, replies } = comment
  const guest = guestOf(comment)
  const move = async (to: 'open' | 'resolved') => setFailure(await changeComment(id, { state: to }))

  return (
    <>
      <Head title={`Comment ${number}`} comment={comment} />
      <img className="seen" src={`/comments/${pictureOf(comment)}`} alt="The view when this was written, with a ring around the pin" />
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
        <Thread comment={comment} author={guest ?? 'You'} names={{ user: 'You', claude: 'Claude', guest: guest ?? '' }}>
          {replies.length === 0 && !guest && (
            <button type="button" className="link" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
        </Thread>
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
      {!editing && <Write label="Reply" send="Reply" onSend={(said) => reply(id, said)} />}
      {guest && (
        <p className="hint">
          {guest} can read your replies and Claude&apos;s, but only after you press Update in Share. You can leave any of them out there.
        </p>
      )}
    </>
  )
}
