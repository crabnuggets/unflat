import { finishById } from '../model/finishes.ts'
import type { Item } from '../model/schema.ts'

export function Thumb({ item }: { item: Item | undefined }) {
  if (!item) return <span className="thumb" />
  if (item.placeholder)
    return (
      <span className="thumb">
        <span className="thumb-box" style={{ background: finishById.get(item.slots.body ?? '')?.color }} />
      </span>
    )
  return (
    <span className="thumb">
      <img src={`/models/${item.file ?? item.id}.webp`} alt="" loading="lazy" width="64" height="64" />
    </span>
  )
}

export const size = (item: Item) => `${item.size.join(' × ')} mm`
