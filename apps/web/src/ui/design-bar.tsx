import { ChevronDown, Copy, Eye, Redo2, Share2, SquareSplitHorizontal, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  deleteDesign,
  duplicateDesign,
  flush,
  openDesign,
  openSharing,
  redo,
  reload,
  renameDesign,
  undo,
  useStore,
} from '../state/store.ts'
import { startComparing } from './compare.tsx'
import { NameField } from './name-field.tsx'

const SAVING = { saved: 'Saved', waiting: 'Saving', saving: 'Saving', failed: 'Not saved', conflict: 'Not saved' }

const Unread = ({ count }: { count: number }) => count > 0 && <span className="wrong">{count} from guests to read</span>

export function DesignBar() {
  const design = useStore((s) => s.design)!
  const designs = useStore((s) => s.designs)
  const messages = useStore((s) => s.messages)
  const saving = useStore((s) => s.saving)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="design-bar" ref={root}>
      <button type="button" className="design-name" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{design.name}</span>
        {/* The ones on this design are in the list below. */}
        {messages.some((m) => m.design !== design.id) && <span className="unread-dot" role="img" aria-label="New from guests" />}
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div className="design-tools">
        <span className={saving === 'failed' || saving === 'conflict' ? 'wrong' : 'quiet'} role="status">
          {SAVING[saving]}
        </span>
        <button type="button" className="icon-button" aria-label="Undo" disabled={!canUndo} onClick={undo}>
          <Undo2 size={17} />
        </button>
        <button type="button" className="icon-button" aria-label="Redo" disabled={!canRedo} onClick={redo}>
          <Redo2 size={17} />
        </button>
      </div>
      {saving === 'conflict' && (
        <p className="problems">
          This design was changed somewhere else.{' '}
          <button type="button" className="link" onClick={reload}>
            Load that version
          </button>
        </p>
      )}
      {saving === 'failed' && (
        <p className="problems">
          The last change is not saved yet. Check that Unflat is still running. It keeps trying, and keeps the change in this browser.{' '}
          <button type="button" className="link" onClick={flush}>
            Try now
          </button>
        </p>
      )}

      {open && (
        <div className="menu">
          <ul>
            {designs.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className="menu-design"
                  aria-current={d.id === design.id}
                  onClick={() => {
                    setOpen(false)
                    void openDesign(d.id)
                  }}
                >
                  <span className="spot-name">{d.name}</span>
                  {d.summary && <span className="quiet">{d.summary}</span>}
                  <Unread count={messages.filter((m) => m.design === d.id).length} />
                </button>
                {d.id !== design.id && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Compare with ${d.name}`}
                    title={`Compare with ${d.name}`}
                    onClick={() => {
                      setOpen(false)
                      void startComparing(d.id)
                    }}
                  >
                    <SquareSplitHorizontal size={17} />
                  </button>
                )}
                {designs.length > 1 && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Delete ${d.name}`}
                    title={`Delete ${d.name}`}
                    onClick={() => void deleteDesign(d.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <label className="rename">
            Name of this design
            <NameField value={design.name} onChange={renameDesign} />
          </label>
          <button
            type="button"
            className="button wide"
            onClick={() => {
              setOpen(false)
              void duplicateDesign(`${design.name} copy`)
            }}
          >
            <Copy size={16} aria-hidden="true" /> Make a copy to change
          </button>
          <a
            className="button wide"
            href={`/guest/?design=${design.id}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              setOpen(false)
              void flush()
            }}
          >
            <Eye size={16} aria-hidden="true" /> Preview as guest
          </a>
          <button
            type="button"
            className="button wide"
            onClick={() => {
              setOpen(false)
              openSharing()
            }}
          >
            <Share2 size={16} aria-hidden="true" /> Share
          </button>
        </div>
      )}
    </div>
  )
}
