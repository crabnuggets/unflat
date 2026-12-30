import type { Me } from '../../cloud/worker.ts'
import { useStore } from '../state/store.ts'
import { CommentList } from '../ui/comment-list.tsx'
import { NewCommentPanel, when } from '../ui/comment-panel.tsx'
import { KeyPlan } from '../ui/key-plan.tsx'
import { Notice } from '../ui/notice.tsx'
import { Scene } from '../ui/scene.tsx'
import { SpotList } from '../ui/spot-list.tsx'
import { ViewBar } from '../ui/view-bar.tsx'
import { WalkHud } from '../ui/walk-hud.tsx'
import { CommentDetails, RoomDetails, SpotDetails } from './details.tsx'

/** `me` is null in the owner's preview. */
export function GuestPage({ me, id }: { me: Me | null; id: string }) {
  const status = useStore((s) => s.status)
  const failure = useStore((s) => s.failure)
  if (status === 'failed')
    return (
      <main className="blank">
        <h1>{failure}</h1>
      </main>
    )
  if (me && !id)
    return (
      <main className="blank">
        <h1>Hello, {me.name}</h1>
        {me.designs.length > 0 ? <Designs me={me} id={id} /> : <p>{me.owner} is not sharing a design with you now.</p>}
      </main>
    )
  return <Look me={me} id={id} />
}

function Designs({ me, id }: { me: Me; id: string }) {
  return (
    <ul className="shared-designs">
      {me.designs.map((design) => (
        <li key={design.id}>
          <a className="link" href={`?design=${design.id}`} aria-current={design.id === id ? 'page' : undefined}>
            {design.name}
          </a>
        </li>
      ))}
    </ul>
  )
}

function Look({ me, id }: { me: Me | null; id: string }) {
  const design = useStore((s) => s.design)!
  const selection = useStore((s) => s.selection)
  const looking = useStore((s) => s.looking)
  const commenting = useStore((s) => s.commenting)
  const draft = typeof commenting === 'string' ? null : commenting
  const updated = me?.designs.find((d) => d.id === id)?.updatedAt
  return (
    <div className="workspace" data-looking={looking || undefined}>
      <aside className="side" aria-label="Design and rooms">
        <header className="design-bar">
          <h1>{design.name}</h1>
          {design.summary && <p className="quiet">{design.summary}</p>}
        </header>
        <KeyPlan />
        <CommentList />
        <SpotList />
        {me && (
          <footer className="viewing">
            {me.designs.length > 1 && <Designs me={me} id={id} />}
            <p className="quiet">
              Shared by {me.owner}
              {updated && `, updated ${when(updated)}`}. Viewing as {me.name}.
            </p>
          </footer>
        )}
      </aside>
      <Scene>
        <WalkHud />
        <ViewBar />
        <Notice />
      </Scene>
      {(selection || draft) && (
        <aside className="inspector" aria-label={draft ? 'New comment' : 'Selection'}>
          {draft ? (
            <NewCommentPanel draft={draft} />
          ) : selection?.kind === 'comment' ? (
            <CommentDetails key={selection.id} id={selection.id} />
          ) : selection?.kind === 'spot' ? (
            <SpotDetails id={selection.id} />
          ) : (
            <RoomDetails id={selection!.id} />
          )}
        </aside>
      )}
    </div>
  )
}
