import { useEffect, useState } from 'react'

/** A name that can be cleared while typing, but is never saved empty. */
export function NameField(props: { value: string; onChange: (value: string) => void; label?: string; className?: string }) {
  const { value, onChange, label, className } = props
  const [text, setText] = useState(value)
  useEffect(() => setText((t) => (t.trim() === value ? t : value)), [value])
  return (
    <input
      className={className}
      aria-label={label}
      value={text}
      maxLength={60}
      onChange={(e) => {
        setText(e.target.value)
        const name = e.target.value.trim()
        if (name && name !== value) onChange(name)
      }}
      onBlur={() => setText(value)}
    />
  )
}
