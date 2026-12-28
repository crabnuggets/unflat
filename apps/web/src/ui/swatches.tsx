import type { CSSProperties } from 'react'
import { type Finish, FINISHES, finishById } from '../model/finishes.ts'

const WITH: Partial<Record<Finish['group'], Finish['group'][]>> = {
  Wood: ['Wood', 'Paint'],
  Paint: ['Paint', 'Wood'],
  Fabric: ['Fabric'],
  Metal: ['Metal'],
  'Stone and ceramic': ['Stone and ceramic', 'Paint'],
  Floor: ['Floor'],
  Wall: ['Wall'],
}

/** The finishes a part can take, given the one it comes with. None for things like glass and leaves. */
export function choicesFor(finish: string): Finish[] {
  const own = finishById.get(finish)
  const groups = own && WITH[own.group]
  if (!own || !groups || own.opacity) return []
  return groups.flatMap((g) => FINISHES.filter((f) => f.group === g && !f.opacity))
}

const chip = (f: Finish): CSSProperties => ({
  backgroundColor: f.color,
  backgroundImage: f.texture ? `url(/textures/${f.texture}/color.jpg)` : undefined,
})

export function Swatches(props: { label: string; value: string; choices: Finish[]; onChange: (finish: string) => void }) {
  const { label, value, choices, onChange } = props
  return (
    <fieldset className="swatches">
      <legend>
        {label} <span className="quiet">{finishById.get(value)?.name}</span>
      </legend>
      {choices.map((f) => (
        <label key={f.id} title={f.name}>
          <input type="radio" name={`finish-${label}`} checked={f.id === value} onChange={() => onChange(f.id)} />
          <span style={chip(f)} />
          <span className="unseen">{f.name}</span>
        </label>
      ))}
    </fieldset>
  )
}
