import { useState } from 'react'
import type { Comment } from '../model/schema.ts'
import { frame, select, useStore } from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { about } from './comment-panel.tsx'

/** Every comment on the design. They stay listed while one is open, so that you can go through them. */
export function CommentList() {
  const flat = useFlat()
  const design = useStore((s) => s.design)!
  const items = useStore((s) => s.items)
  const comments = useStore((s) => s.comments)
  const selection = useStore((s) => s.selection)
  const [all, setAll] = useState(false)
  const resolved = comments.filter((c) => c.state === 'resolved').length
  if (comments.length === 0) return null

  return (
    <section className="comments" aria-label="Comments">
      <h3>Comments</h3>
      <ul>
        {comments
          .filter((c) => all || c.state !== 'resolved')
          .map((comment) => ({ ...comment, about: about(comment, flat, design, items) }))
          .map(({ id, number, text, state, replies, about }) => (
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
                  <Status state={state} replies={replies} about={about} />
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
function Status({ state, replies, about }: Pick<Comment, 'state' | 'replies'> & { about: string }) {
  if (state === 'done') return <span className="fits">Done, please check</span>
  if (state === 'open' && replies.at(-1)?.by === 'claude') return <span className="wrong">Claude replied</span>
  return <span className="quiet">{about}</span>
}
