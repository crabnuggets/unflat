import { ArrowLeft, Ruler } from 'lucide-react'
import { type SubmitEvent, useMemo, useState } from 'react'
import { FINISHES } from '../model/finishes.ts'
import type { Item } from '../model/schema.ts'
import { addItem, addOption, addSpot, useStore } from '../state/store.ts'
import { size, Thumb } from './thumb.tsx'

const ORDER = ['Sofas', 'Armchairs', 'Chairs', 'Tables', 'TV', 'Beds', 'Desks', 'Storage', 'Wardrobes', 'Shelves', 'Lighting', 'Rugs']

export function Catalogue() {
  const adding = useStore((s) => s.adding)!
  const items = useStore((s) => s.items)
  const design = useStore((s) => s.design)!
  const flat = useStore((s) => s.flat)!
  const [search, setSearch] = useState('')
  const [making, setMaking] = useState(false)
  const spot = 'spot' in adding ? design.spots.find((s) => s.id === adding.spot) : undefined
  const room = 'room' in adding ? flat.rooms.find((r) => r.id === adding.room) : undefined

  const groups = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    const found = [...items.values()].filter((item) => {
      if (spot && (!item.fits.includes(spot.kind) || spot.candidates.includes(item.id))) return false
      const text = `${item.name} ${item.category} ${item.fits.join(' ')}`.toLowerCase()
      return words.every((w) => text.includes(w))
    })
    const byCategory = Map.groupBy(found, (i) => i.category)
    const rank = (c: string) => ORDER.indexOf(c) + 1 || ORDER.length + 1
    return [...byCategory].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
  }, [items, search, spot])

  const pick = (item: Item) => {
    if (spot) addOption(spot.id, item.id)
    else if (room) addSpot(item, room.id)
  }
  const close = () => (making ? setMaking(false) : useStore.setState({ adding: null }))

  return (
    <>
      <header className="panel-head">
        <button type="button" className="icon-button" aria-label="Back" onClick={close}>
          <ArrowLeft size={18} />
        </button>
        <div>
          <h2>{making ? 'Add by size' : spot ? `Options for ${spot.name}` : `Add to ${room?.name ?? 'the flat'}`}</h2>
        </div>
      </header>
      {making ? (
        <NewPiece kind={spot?.kind} category={items.get(spot?.selected ?? '')?.category} onDone={pick} />
      ) : (
        <>
          <input
            className="search"
            type="search"
            placeholder="Search furniture"
            aria-label="Search furniture"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="button" className="button wide" onClick={() => setMaking(true)}>
            <Ruler size={16} aria-hidden="true" /> Add a piece by its size
          </button>
          {groups.length === 0 && (
            <p className="hint">
              {search
                ? 'Nothing matches. Try another word, or add the piece by its size.'
                : 'Every piece that suits this place is already an option.'}
            </p>
          )}
          {groups.map(([category, list]) => (
            <section key={category}>
              <h3>{category}</h3>
              <div className="shelf">
                {list.map((item) => (
                  <button type="button" key={item.id} onClick={() => pick(item)}>
                    <Thumb item={item} />
                    <span className="spot-name">{item.name}</span>
                    <span className="quiet">{size(item)}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  )
}

const COLOURS = ['oak-light', 'oak-white', 'lacquer-white', 'linen-oatmeal', 'linen-stone', 'boucle-cream', 'metal-black']

/** For a real product that has no model yet: a plain box of its exact size. */
function NewPiece(props: { kind?: string | undefined; category?: string | undefined; onDone: (item: Item) => void }) {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    setBusy(true)
    try {
      const item = await addItem({
        name: text('name'),
        category: props.category ?? 'My pieces',
        fits: [props.kind ?? 'other'],
        size: [Number(text('width')), Number(text('depth')), Number(text('height'))],
        finish: text('finish'),
        link: text('link') || undefined,
        price: text('price') ? Number(text('price')) : undefined,
      })
      props.onDone(item)
    } catch (error) {
      setProblem((error as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="new-piece" onSubmit={submit}>
      <p className="hint">Copy the size from the shop's listing. It stands in as a plain box until it is modelled.</p>
      <label>
        Name
        <input name="name" required maxLength={60} />
      </label>
      <div className="fields three">
        {(['width', 'depth', 'height'] as const).map((side) => (
          <label key={side}>
            {side.charAt(0).toUpperCase() + side.slice(1)}, mm
            <input name={side} type="number" required min={10} max={side === 'height' ? 4000 : 10000} />
          </label>
        ))}
      </div>
      <label>
        Colour
        <select name="finish" defaultValue="oak-light">
          {FINISHES.filter((f) => COLOURS.includes(f.id)).map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Link to the listing, if you have one
        <input name="link" type="url" pattern="https?://.*" placeholder="https://" />
      </label>
      <label>
        Price in S$, if you know it
        <input name="price" type="number" min={0} step="0.01" />
      </label>
      {problem && <p className="wrong">{problem}</p>}
      <button type="submit" className="button wide strong" disabled={busy}>
        Add piece
      </button>
    </form>
  )
}
