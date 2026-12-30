import { useViewer } from '@pascal-app/viewer'
import { Box, Footprints, Maximize, MessageSquarePlus, Square } from 'lucide-react'
import { frame, mayComment, placeComment, selectedRoom, setView, useStore, type View, walkIn } from '../state/store.ts'

const VIEWS: { id: View; name: string; icon: typeof Box }[] = [
  { id: 'overview', name: 'Overview', icon: Box },
  { id: 'plan', name: 'Plan', icon: Square },
  { id: 'walk', name: 'Walk', icon: Footprints },
]

const clock = (minutes: number) => new Date(2000, 0, 1, 0, minutes).toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' })

export function ViewBar() {
  const view = useStore((s) => s.view)
  const minutes = useStore((s) => s.minutes)
  const comparing = useStore((s) => s.comparison !== null)
  const commenting = useStore((s) => s.commenting)
  const guest = useStore((s) => s.guest)
  const canComment = useStore(mayComment)
  // Daylight is left out when the processor has to do the drawing, so the time would change nothing.
  const daylight = useViewer((s) => !s.softwareRenderer)
  if (comparing) return null
  // Walking takes a mouse to look around and keys to move.
  const canWalk = matchMedia('(any-pointer: fine)').matches

  const show = (next: View) => (next === 'walk' ? walkIn(selectedRoom()) : setView(next))

  return (
    <div className="view-bar">
      {typeof commenting === 'string' && (
        <p className="placing" role="status">
          {commenting === 'placing' ? 'Click what you want to comment on' : 'Taking a picture of the view'}
        </p>
      )}
      <div className="views" role="group" aria-label="View">
        {VIEWS.filter(({ id }) => id !== 'walk' || canWalk).map(({ id, name, icon: Icon }) => (
          <button type="button" key={id} aria-pressed={view === id} onClick={() => show(id)}>
            <Icon size={17} aria-hidden="true" /> {name}
          </button>
        ))}
      </div>
      {view !== 'walk' && (
        <button type="button" className="icon-button" aria-label="Fit to the view" title="Fit to the view" onClick={frame}>
          <Maximize size={17} />
        </button>
      )}
      {view === 'walk' && daylight && (
        <label className="clock">
          <span className="unseen">Time of day</span>
          <input
            type="range"
            min={6 * 60}
            max={23 * 60}
            step={15}
            value={minutes}
            aria-valuetext={clock(minutes)}
            onChange={(e) => useStore.setState({ minutes: e.target.valueAsNumber })}
          />
          <output>{clock(minutes)}</output>
        </label>
      )}
      {canComment && (
        <button
          type="button"
          className="add-comment"
          title={guest ? 'Add a comment' : 'Add a comment (C)'}
          aria-pressed={typeof commenting === 'string'}
          onClick={placeComment}
        >
          <MessageSquarePlus size={17} aria-hidden="true" /> <span>Comment</span>
        </button>
      )}
    </div>
  )
}
