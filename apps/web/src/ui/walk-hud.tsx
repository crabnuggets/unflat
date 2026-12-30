import { useFirstPersonHud } from '@pascal-app/viewer'
import { itemOf } from '../model/layout.ts'
import { mayComment, useStore } from '../state/store.ts'
import { size } from './thumb.tsx'

export function WalkHud() {
  const view = useStore((s) => s.view)
  const looking = useStore((s) => s.looking)
  const pointingAt = useStore((s) => s.pointingAt)
  const spot = useStore((s) => s.design?.spots.find((x) => x.id === s.pointingAt))
  const items = useStore((s) => s.items)
  const interact = useFirstPersonHud((s) => s.interact)
  const comparing = useStore((s) => s.comparison !== null)
  const guest = useStore((s) => s.guest)
  const canComment = useStore(mayComment)
  if (view !== 'walk' || comparing) return null
  const item = pointingAt && spot ? itemOf(spot, items) : undefined

  if (!looking)
    return (
      <p className="walk-start">
        Click the view to look around. Walk with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, open doors with <kbd>E</kbd>,{' '}
        {canComment && (
          <>
            comment on what you look at with <kbd>C</kbd>,{' '}
          </>
        )}
        and press <kbd>Esc</kbd> to get the pointer back.
      </p>
    )
  return (
    <>
      <span className="crosshair" />
      {item && spot && (
        <p className="walk-target">
          <strong>{spot.name}</strong> {item.name}, {size(item)}
          <span>
            Click or <kbd>F</kbd> {guest ? 'for details' : 'to change it'}
          </span>
        </p>
      )}
      {!item && interact && (
        <p className="walk-target">
          <strong>{interact.label}</strong>
          <span>
            <kbd>E</kbd> {interact.verb.toLowerCase()}
          </span>
        </p>
      )}
    </>
  )
}
