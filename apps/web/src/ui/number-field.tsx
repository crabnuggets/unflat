import { useEffect, useState } from 'react'

export function NumberField(props: {
  label: string
  unit: string
  value: number
  step: number
  min?: number
  max?: number
  onChange: (value: number) => void
}) {
  const { label, unit, value, step, min, max, onChange } = props
  const [text, setText] = useState(String(value))
  useEffect(() => setText((t) => (Number(t) === value ? t : String(value))), [value])
  return (
    <label className="number">
      <span>{label}</span>
      <span className="number-box">
        <input
          type="number"
          value={text}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            setText(e.target.value)
            const next = e.target.valueAsNumber
            if (Number.isFinite(next) && next >= (min ?? -Infinity) && next <= (max ?? Infinity)) onChange(Math.round(next))
          }}
          onBlur={() => setText(String(value))}
        />
        {unit}
      </span>
    </label>
  )
}
