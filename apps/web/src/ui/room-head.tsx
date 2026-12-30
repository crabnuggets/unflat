import { X } from 'lucide-react'
import { area, bounds } from '../model/geometry.ts'
import type { Room } from '../model/schema.ts'
import { select } from '../state/store.ts'

export function RoomHead({ room }: { room: Room }) {
  const box = bounds(room.polygon)
  const [across, down] = [box.right - box.left, box.bottom - box.top]
  const square = Math.abs(area(room.polygon) - across * down) < 1000
  return (
    <header className="panel-head">
      <div>
        <h2>{room.name}</h2>
        <p className="quiet">
          {(area(room.polygon) / 1e6).toFixed(1)} m², {Math.round(across)} × {Math.round(down)} mm{square ? '' : ' at its widest'}
        </p>
      </div>
      <button type="button" className="icon-button" aria-label="Close" onClick={() => select(null)}>
        <X size={18} />
      </button>
    </header>
  )
}
