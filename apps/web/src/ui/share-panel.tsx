import { X } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { api, type SharingView } from '../state/api.ts'
import { flush, select, useStore } from '../state/store.ts'
import { when } from './comment-panel.tsx'

/** Asks again before something that cannot be undone. */
function Careful({ label, question, disabled, onSure }: { label: string; question: string; disabled: boolean; onSure: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking)
    return (
      <button type="button" className="link" disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    )
  return (
    <span className="careful">
      {question}{' '}
      <button
        type="button"
        className="link"
        onClick={() => {
          setAsking(false)
          onSure()
        }}
      >
        {label}
      </button>{' '}
      <button type="button" className="link" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  )
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button type="button" className="link" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
      {copied ? 'Copied' : 'Copy link'}
    </button>
  )
}

export function SharePanel() {
  const { id, name } = useStore((s) => s.design)!
  const [view, setView] = useState<SharingView | null>(null)
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')

  /** Changes something on Cloudflare, and shows how things are after it. */
  const run = async (doing: string, change: () => Promise<SharingView>) => {
    setBusy(doing)
    setFailure('')
    try {
      setView(await change())
    } catch (error) {
      setFailure((error as Error).message)
    }
    setBusy('')
  }
  useEffect(() => void run('Asking Cloudflare who can see this', api.sharing), [])

  const problem = failure && (
    <p className="problems" role="alert">
      {failure}{' '}
      {!view && (
        <button type="button" className="link" onClick={() => void run('Asking Cloudflare who can see this', api.sharing)}>
          Try again
        </button>
      )}
    </p>
  )
  let content: ReactNode = problem || <p className="quiet">{busy}</p>
  if (view?.ready) content = <Shared view={view} busy={busy} problem={problem} run={run} />
  else if (view) content = <p>{view.reason}</p>

  return (
    <>
      <header className="panel-head">
        <div>
          <h2>Share</h2>
          <p className="quiet">{name}</p>
        </div>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => select(null)}>
          <X size={18} />
        </button>
      </header>
      <p className="hint">
        Guests can look around and comment, but not change anything. They see the names of this design, its rooms and its pieces. Prices,
        shop links, notes, hidden pieces and options you did not choose stay on this computer.{' '}
        <a className="link" href={`/guest/?design=${id}`} target="_blank" rel="noreferrer">
          See what they get
        </a>
      </p>
      {content}
    </>
  )
}

interface Props {
  view: Extract<SharingView, { ready: true }>
  busy: string
  problem: ReactNode
  run: (doing: string, change: () => Promise<SharingView>) => Promise<void>
}

function Shared({ view, busy, problem, run }: Props) {
  const { id } = useStore((s) => s.design)!
  const version = useStore((s) => s.version)
  const designs = useStore((s) => s.designs)
  const [person, setPerson] = useState('')
  const [held, setHeld] = useState<string[]>([])
  const share = view.shares.find((s) => s.design === id)
  const elsewhere = view.shares.filter((s) => !designs.some((d) => d.id === s.design))
  const changed = share !== undefined && (share.version !== version || share.outdated || share.news || share.replies.length > 0)

  const upload = () =>
    run(share ? 'Updating what guests see' : 'Uploading. The first time can take a few minutes', async () => {
      await flush()
      if (useStore.getState().saving !== 'saved') throw new Error('Your last change is not saved, so it cannot be shared yet.')
      // Only what is on screen now, because Claude can reply at any time.
      const keys = share?.replies.map((r) => r.key) ?? []
      return api.share(id, { send: keys.filter((key) => !held.includes(key)), hold: keys.filter((key) => held.includes(key)) })
    })
  const add = () =>
    run('Adding', async () => {
      const added = await api.addGuest(person)
      setPerson('')
      return share && added.ready ? api.allow(added.guests.at(-1)!.id, id, true) : added
    })

  return (
    <>
      <section>
        {view.behind && (
          <p className="problems">
            Guests still get an older version of the guest page. Run pnpm build, then pnpm cloud, and restart Unflat.
          </p>
        )}
        <p>{stateOf(share, version)}</p>
        {share && share.replies.length > 0 && (
          <>
            <h3>New replies</h3>
            <p className="quiet">Update sends the ticked ones to the guest who wrote the comment. The others stay here for good.</p>
            <ul className="outgoing">
              {share.replies.map(({ key, guest, number, by, text }) => (
                <li key={key}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!held.includes(key)}
                      disabled={busy !== ''}
                      onChange={(e) => setHeld(e.target.checked ? held.filter((k) => k !== key) : [...held, key])}
                    />
                    <span className="quiet">
                      {by === 'user' ? 'You' : 'Claude'} to {guest}, on comment {number}
                    </span>
                    <span className="said">{text}</span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        <button
          type="button"
          className={changed || !share ? 'button wide strong' : 'button wide'}
          disabled={busy !== ''}
          onClick={() => void upload()}
        >
          {share ? 'Update' : 'Share this design'}
        </button>
        {busy && (
          <p className="quiet" role="status">
            {busy}
          </p>
        )}
        {problem}
      </section>

      <section>
        <h3>{share ? 'Who can see it' : 'People'}</h3>
        {share && !view.guests.some((g) => g.designs.includes(id)) && <p className="quiet">Nobody yet. Tick the people who may.</p>}
        <ul className="guests">
          {view.guests.map((guest) => (
            <li key={guest.id}>
              <label>
                <input
                  type="checkbox"
                  checked={guest.designs.includes(id)}
                  disabled={!share || busy !== ''}
                  onChange={(e) => void run('Saving', () => api.allow(guest.id, id, e.target.checked))}
                />
                <span className="spot-name">{guest.name}</span>
                <span className="quiet">{guest.openedAt ? `Opened ${when(guest.openedAt)}` : 'Not opened yet'}</span>
              </label>
              <div className="guest-tools">
                <CopyLink key={guest.link} link={guest.link} />
                <Careful
                  label="New link"
                  question="The old link stops working."
                  disabled={busy !== ''}
                  onSure={() => void run('Making a new link', () => api.newLink(guest.id))}
                />
                <Careful
                  label="Remove"
                  question={`${guest.name} loses every design. Their comments stay here.`}
                  disabled={busy !== ''}
                  onSure={() => void run('Removing', () => api.removeGuest(guest.id))}
                />
              </div>
            </li>
          ))}
        </ul>
        <form
          className="add-guest"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <input
            aria-label="Name of the person"
            placeholder="Name, such as Mum"
            value={person}
            maxLength={60}
            onChange={(e) => setPerson(e.target.value)}
          />
          <button type="submit" className="button" disabled={!person.trim() || busy !== ''}>
            Add
          </button>
        </form>
        <p className="hint">
          Each person has their own link, and whoever has it can look. If you open one yourself, you look as that person.
        </p>
      </section>

      {share && (
        <section>
          <Careful
            label="Stop sharing"
            question="Nobody can open this design any more, and its copy is deleted. Comments stay here."
            disabled={busy !== ''}
            onSure={() => void run('Stopping', () => api.stopSharing(id))}
          />
        </section>
      )}
      {elsewhere.length > 0 && (
        <section>
          <h3>Shared, but not on this computer</h3>
          <ul className="guests">
            {elsewhere.map((other) => (
              <li key={other.design}>
                <span className="spot-name">{other.name}</span>
                <div className="guest-tools">
                  <Careful
                    label="Stop sharing"
                    question="Its copy is deleted."
                    disabled={busy !== ''}
                    onSure={() => void run('Stopping', () => api.stopSharing(other.design))}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function stateOf(share: Props['view']['shares'][number] | undefined, version: number) {
  if (!share) return 'Only you can see this design.'
  if (share.version > version) return 'Guests see a newer version than the one here. Updating replaces it with this one.'
  if (share.version < version) return `Guests see this design as it was on ${when(share.updatedAt)}.`
  if (share.outdated) return 'The guest page has changed since you shared this. Update it so that it keeps working.'
  if (share.news || share.replies.length > 0) return 'Guests see this design as it is now, but not yet what became of their comments.'
  return 'Guests see this design as it is now.'
}
