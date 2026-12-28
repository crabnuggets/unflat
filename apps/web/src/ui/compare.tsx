import { useState } from 'react'
import { capture } from '../scene/capture.tsx'
import { openDesign, select, useStore } from '../state/store.ts'

/** Takes a picture of the open design, then opens the other one behind it. */
export async function startComparing(id: string) {
  const { design, view, selection } = useStore.getState()
  if (!design) return
  if (selection?.kind === 'spot') select(null)
  if (view === 'walk') document.exitPointerLock()
  // Starting the comparison closes the side panel, so both designs are seen in the same frame.
  const from = { id: design.id, name: design.name }
  useStore.setState({ comparison: { ...from, picture: '' }, adding: null })
  const picture = await capture()
  await openDesign(id)
  useStore.setState({ comparison: useStore.getState().design?.id === id ? { ...from, picture } : null })
}

/** The picture and the open design side by side in one frame, with a divider to drag across. */
export function Compare() {
  const comparison = useStore((s) => s.comparison)
  const design = useStore((s) => s.design)!
  const [at, setAt] = useState(50)
  if (!comparison?.picture) return null
  const stop = () => useStore.setState({ comparison: null })

  return (
    <div className="compare">
      <img src={comparison.picture} alt={`View of ${comparison.name}`} style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
      <span className="divider" style={{ left: `${at}%` }} />
      <input
        type="range"
        min={0}
        max={100}
        step={0.1}
        value={at}
        aria-label={`Divider between ${comparison.name} and ${design.name}`}
        onChange={(e) => setAt(e.target.valueAsNumber)}
      />
      <p className="compare-name left">{comparison.name}</p>
      <p className="compare-name right">{design.name}</p>
      <div className="compare-keep">
        <button
          type="button"
          className="button"
          onClick={async () => {
            await openDesign(comparison.id)
            stop()
          }}
        >
          Go back to {comparison.name}
        </button>
        <button type="button" className="button" onClick={stop}>
          Stay on {design.name}
        </button>
      </div>
    </div>
  )
}
