import { useState } from 'react'
import { guestOf } from '../model/schema.ts'
import { standing } from '../model/threads.ts'
import { frame, select, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { about } from './comment-panel.tsx'

type Shown = ReturnType<typeof useStore.getState>['comments'][number]

/** Every comment on the design, after what guests wrote that the owner has not read. They stay listed while one is open, so that you can go through them. */
export function CommentList() {
  const flat = useFlat()
  const design = useStore((s) => s.design)!
  const items = useStore((s) => s.items)
  const comments = useStore((s) => s.comments)
  const messages = useStore((s) => s.messages).filter((m) => m.design === design.id)
  const guest = useStore((s) => s.guest)
  const selection = useStore((s) => s.selection)
  const [all, setAll] = useState(false)
  // Guests see the ones that were not planned too, or they would think that nobody read them.
  const resolved = guest ? 0 : comments.filter((c) => c.state === 'resolved').length
  if (comments.length + messages.length === 0) return null

  return (
    <section className="comments" aria-label="Comments">
      <h3>Comments</h3>
      <ul>
        {messages.map((message) => (
          <li key={message.id}>
            <button
              type="button"
              className="spot-row"
              aria-current={selection?.kind === 'message' && selection.id === message.id}
              onClick={() => select({ kind: 'message', id: message.id })}
            >
              <span className="pin" data-state="unread">
                ?
              </span>
              <span className="spot-text">
                <span className="spot-name">{message.text}</span>
                <span className="wrong">{message.guest} waits for you to read this</span>
              </span>
            </button>
          </li>
        ))}
        {comments
          .filter((c) => all || guest || c.state !== 'resolved')
          .map((comment) => ({ comment, ...comment }))
          .map(({ comment, id, number, text, state }) => (
            <li key={id}>
              <button
                type="button"
                className="spot-row"
                aria-current={selection?.kind === 'comment' && selection.id === id}
                onClick={() => {
                  select({ kind: 'comment', id })
                  frame()
                }}
              >
                <span className="pin" data-state={state}>
                  {number}
                </span>
                <span className="spot-text">
                  <span className="spot-name">{text}</span>
                  <Status comment={comment} about={about(comment, flat, design, items)} />
                </span>
              </button>
            </li>
          ))}
      </ul>
      {resolved > 0 && (
        <button type="button" className="link" onClick={() => setAll(!all)}>
          {all ? 'Hide resolved' : `Show ${resolved} resolved`}
        </button>
      )}
    </section>
  )
}

/** What waits for the user, or else what the comment is on. */
function Status({ comment, about }: { comment: Shown; about: string }) {
  const host = useStore((s) => s.host)
  const { state, replies } = comment
  if ('status' in comment) return <span className={state === 'done' ? 'fits' : 'quiet'}>{standing(comment, host)}</span>
  if (state === 'done') return <span className="fits">Done, please check</span>
  if (state === 'open' && replies.at(-1)?.by === 'claude') return <span className="wrong">Claude replied</span>
  return <span className="quiet">{[guestOf(comment), about].filter(Boolean).join(', ')}</span>
}
