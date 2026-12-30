import { useEffect, useState } from 'react'
import {
  collect,
  duplicateSpot,
  moveSpot,
  placeComment,
  redo,
  refresh,
  refreshComments,
  removeSpot,
  rotateSpot,
  select,
  undo,
  useStore,
} from '../state/store.ts'
import { Catalogue } from './catalogue.tsx'
import { CommentList } from './comment-list.tsx'
import { CommentPanel, MessagePanel, NewCommentPanel } from './comment-panel.tsx'
import { Compare } from './compare.tsx'
import { DesignBar } from './design-bar.tsx'
import { KeyPlan } from './key-plan.tsx'
import { Notice } from './notice.tsx'
import { RoomPanel } from './room-panel.tsx'
import { SharePanel } from './share-panel.tsx'
import { SpotList } from './spot-list.tsx'
import { SpotPanel } from './spot-panel.tsx'
import { Scene } from './scene.tsx'
import { ViewBar } from './view-bar.tsx'
import { WalkHud } from './walk-hud.tsx'

export function App() {
  const status = useStore((s) => s.status)
  const failure = useStore((s) => s.failure)
  if (status === 'failed')
    return (
      <main className="blank">
        <h1>Could not open your designs</h1>
        <p>{failure}</p>
        <button type="button" className="button" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    )
  return status === 'ready' ? <Workspace /> : null
}

function Workspace() {
  const design = useStore((s) => s.design)!
  const selection = useStore((s) => s.selection)
  const adding = useStore((s) => s.adding)
  const commenting = useStore((s) => s.commenting)
  const sharing = useStore((s) => s.sharing)
  const draft = typeof commenting === 'string' ? null : commenting
  const comparing = useStore((s) => s.comparison !== null)
  const looking = useStore((s) => s.looking)
  const dragging = useStore((s) => s.dragged !== null)
  // The panel takes its width from the view, which would slide away under a piece being dragged. So it waits for the drop.
  const wanted = (selection !== null || adding !== null || draft !== null || sharing) && !comparing
  const [open, setOpen] = useState(wanted)
  if (open !== wanted && !dragging) setOpen(wanted)
  useShortcuts()
  useRefresh()

  return (
    <div className="workspace" data-looking={looking || undefined} data-comparing={comparing || undefined}>
      <aside className="side" aria-label="Design and rooms">
        <DesignBar />
        <KeyPlan />
        <CommentList />
        <SpotList />
      </aside>
      <Scene>
        <Compare />
        <WalkHud />
        <ViewBar />
        <Notice />
      </Scene>
      {open && (
        <aside className="inspector" aria-label={sharing ? 'Share' : adding ? 'Furniture' : draft ? 'New comment' : 'Selection'}>
          {sharing ? (
            <SharePanel key={design.id} />
          ) : adding ? (
            <Catalogue />
          ) : draft ? (
            <NewCommentPanel draft={draft} />
          ) : selection?.kind === 'spot' ? (
            <SpotPanel key={selection.id} id={selection.id} />
          ) : selection?.kind === 'comment' ? (
            <CommentPanel key={selection.id} id={selection.id} />
          ) : selection?.kind === 'message' ? (
            <MessagePanel key={selection.id} id={selection.id} />
          ) : selection ? (
            <RoomPanel key={selection.id} id={selection.id} />
          ) : null}
        </aside>
      )}
    </div>
  )
}

const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** Shows changes made outside this window soon after they are saved. */
function useRefresh() {
  useEffect(() => {
    let busy = false
    const tick = async () => {
      if (busy || document.hidden) return
      busy = true
      await Promise.all([refresh(), refreshComments()])
      busy = false
    }
    const timer = setInterval(tick, 1000)
    void collect()
    const collecting = setInterval(collect, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      clearInterval(collecting)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input:not([type=radio]), textarea, select')) {
        if (e.key === 'Escape') target.blur()
        return
      }
      const { selection, design, looking, comparison, dragged } = useStore.getState()
      if (looking || comparison || dragged) return
      const command = e.ctrlKey || e.metaKey
      if (command && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return e.shiftKey ? redo() : undo()
      }
      if (command && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        return redo()
      }
      if (e.key === 'Escape') return select(null)
      if (!command && e.key.toLowerCase() === 'c') return placeComment()
      const spot = selection?.kind === 'spot' ? design?.spots.find((s) => s.id === selection.id) : null
      if (!spot) return
      if (command && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        return duplicateSpot(spot.id)
      }
      if (command) return
      const nudge = NUDGE[e.key]
      if (nudge) {
        // Arrows move between the choices in a list.
        if (target.closest('[role=radiogroup]')) return
        e.preventDefault()
        const by = e.shiftKey ? 100 : 10
        const position: [number, number] = [spot.position[0] + nudge[0] * by, spot.position[1] + nudge[1] * by]
        moveSpot(spot.id, { position, rotation: spot.rotation }, `nudge ${spot.id}`)
      } else if (e.key.toLowerCase() === 'r') rotateSpot(spot.id, e.shiftKey ? 15 : 90)
      else if (e.key === 'Delete' || e.key === 'Backspace') removeSpot(spot.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
