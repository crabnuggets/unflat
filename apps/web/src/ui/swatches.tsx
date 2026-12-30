import type { CSSProperties } from 'react'
import { type Finish, finishOf } from '../model/finishes.ts'

export const chip = (f: Finish): CSSProperties => ({
  backgroundColor: f.color,
  backgroundImage: f.texture ? `url(/textures/${f.texture}/color.webp)` : undefined,
})

export function Swatches(props: { label: string; value: string; choices: Finish[]; onChange: (finish: string) => void }) {
  const { label, value, onChange } = props
  const own = finishOf(value)
  const choices = own && value.includes('#') ? [own, ...props.choices] : props.choices
  return (
    <fieldset className="swatches">
      <legend>
        {label} <span className="quiet">{own?.name}</span>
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
