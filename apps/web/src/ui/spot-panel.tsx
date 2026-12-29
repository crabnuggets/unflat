import { Copy, ExternalLink, Eye, EyeOff, Plus, RotateCcw, RotateCw, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { choicesFor } from '../model/finishes.ts'
import { itemOf, normal, problems, roomOf } from '../model/layout.ts'
import type { Spot } from '../model/schema.ts'
import {
  changeSpot,
  choose,
  dropCandidate,
  duplicateSpot,
  moveSpot,
  paint,
  removeSpot,
  rotateSpot,
  select,
  useStore,
} from '../state/store.ts'
import { useFlat } from '../state/use-shown.ts'
import { NameField } from './name-field.tsx'
import { NumberField } from './number-field.tsx'
import { Swatches } from './swatches.tsx'
import { size, Thumb } from './thumb.tsx'

const partName = (part: string) => part.charAt(0).toUpperCase() + part.slice(1).replaceAll('_', ' ')

export function SpotPanel({ id }: { id: string }) {
  const spot = useStore((s) => s.design?.spots.find((x) => x.id === id))
  return spot ? <Open spot={spot} /> : null
}

function Open({ spot }: { spot: Spot }) {
  const design = useStore((s) => s.design)!
  const flat = useFlat()
  const items = useStore((s) => s.items)
  const item = itemOf(spot, items)
  const wrong = useMemo(() => problems(spot, flat, design, items), [spot, flat, design, items])
  const room = roomOf(flat, spot)
  const finishes = item ? { ...item.slots, ...spot.finishes[item.id] } : {}
  const parts = item ? Object.keys(item.slots).filter((part) => choicesFor(item.slots[part]!).length > 0) : []
  const { position, rotation } = useStore((s) => s.dragged?.spots.find((x) => x.id === spot.id)) ?? spot

  return (
    <>
      <header className="panel-head">
        <div>
          <NameField
            className="name-field"
            label="Name"
            value={spot.name}
            onChange={(name) => changeSpot(spot.id, { name }, `name ${spot.id}`)}
          />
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

      {wrong.length > 0 && (
        <ul className="problems">
          {wrong.slice(0, 3).map((p) => (
            <li key={p.text}>{p.text}</li>
          ))}
        </ul>
      )}

      <section>
        <h3>Options</h3>
        <Options spot={spot} />
        <button
          type="button"
          className="button wide"
          onClick={() => useStore.setState({ adding: { spot: spot.id } })}
        >
          <Plus size={16} aria-hidden="true" /> Add an option
        </button>
      </section>

      {item && (item.link || item.price !== undefined) && (
        <p className="shop">
          {item.price !== undefined && <span>S${item.price.toLocaleString('en-SG')}</span>}
          {item.link && (
            <a href={item.link} target="_blank" rel="noreferrer">
              Open the listing <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </p>
      )}

      {parts.length > 0 && (
        <section>
          <h3>Finishes</h3>
          {parts.map((part) => (
            <Swatches
              key={`${item!.id} ${part}`}
              label={partName(part)}
              value={finishes[part]!}
              choices={choicesFor(item!.slots[part]!)}
              onChange={(finish) => paint(spot.id, part, finish)}
            />
          ))}
        </section>
      )}

      <section>
        <h3>Position</h3>
        <div className="fields">
          <NumberField
            label="Across"
            unit="mm"
            value={position[0]}
            step={10}
            onChange={(x) => moveSpot(spot.id, { position: [x, position[1]], rotation }, `x ${spot.id}`)}
          />
          <NumberField
            label="Down"
            unit="mm"
            value={position[1]}
            step={10}
            onChange={(y) => moveSpot(spot.id, { position: [position[0], y], rotation }, `y ${spot.id}`)}
          />
          <NumberField
            label="Turned"
            unit="°"
            value={rotation}
            step={15}
            onChange={(r) => moveSpot(spot.id, { position, rotation: normal(r) }, `r ${spot.id}`)}
          />
          {!spot.on && item?.mount !== 'ceiling' && (
            <NumberField
              label="Off the floor"
              unit="mm"
              value={spot.elevation}
              step={10}
              min={0}
              max={flat.ceilingHeight}
              onChange={(elevation) => changeSpot(spot.id, { elevation }, `e ${spot.id}`)}
            />
          )}
        </div>
        <p className="hint">Drag it, or use the arrow keys. R turns it. Hold Alt to drag without snapping.</p>
      </section>

      <footer className="tools">
        <button type="button" onClick={() => rotateSpot(spot.id, -90)}>
          <RotateCcw size={17} aria-hidden="true" /> Left
        </button>
        <button type="button" onClick={() => rotateSpot(spot.id, 90)}>
          <RotateCw size={17} aria-hidden="true" /> Right
        </button>
        <button type="button" onClick={() => duplicateSpot(spot.id)}>
          <Copy size={17} aria-hidden="true" /> Copy
        </button>
        <button type="button" onClick={() => changeSpot(spot.id, { hidden: !spot.hidden })}>
          {spot.hidden ? <Eye size={17} aria-hidden="true" /> : <EyeOff size={17} aria-hidden="true" />}
          {spot.hidden ? 'Show' : 'Hide'}
        </button>
        <button type="button" onClick={() => removeSpot(spot.id)}>
          <Trash2 size={17} aria-hidden="true" /> Remove
        </button>
      </footer>
    </>
  )
}

/** The furniture that could stand here. Pointing at one tries it in place; choosing it keeps it. */
function Options({ spot }: { spot: Spot }) {
  const design = useStore((s) => s.design)!
  const flat = useFlat()
  const items = useStore((s) => s.items)
  const wait = useRef(0)
  useEffect(() => () => clearTimeout(wait.current), [])
  const fits = useMemo(
    () => new Map(spot.candidates.map((c) => [c, problems({ ...spot, selected: c, hidden: false }, flat, design, items)[0]])),
    [spot, flat, design, items],
  )
  const attempt = (candidate: string | null) => {
    clearTimeout(wait.current)
    wait.current = window.setTimeout(() => useStore.setState({ trying: candidate }), candidate ? 140 : 60)
  }

  return (
    <div className="options" role="radiogroup" aria-label="Options" onPointerLeave={() => attempt(null)}>
      {spot.candidates.map((candidate) => {
        const item = items.get(candidate)
        const wrong = fits.get(candidate)
        if (!item) return null
        return (
          <div key={candidate} className="option" onPointerEnter={() => attempt(candidate === spot.selected ? null : candidate)}>
            <label>
              <input
                type="radio"
                name={`option-${spot.id}`}
                checked={candidate === spot.selected}
                onChange={() => {
                  clearTimeout(wait.current)
                  choose(spot.id, candidate)
                }}
              />
              <Thumb item={item} />
              <span className="spot-text">
                <span className="spot-name">{item.name}</span>
                <span className="quiet">{size(item)}</span>
                <span className={wrong ? 'wrong' : 'fits'}>{wrong ? wrong.text : 'Fits here'}</span>
              </span>
            </label>
            {spot.candidates.length > 1 && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${item.name} from the options`}
                onClick={() => dropCandidate(spot.id, candidate)}
              >
                <X size={15} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
