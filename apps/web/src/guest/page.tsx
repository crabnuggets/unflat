import { useStore } from '../state/store.ts'
import { KeyPlan } from '../ui/key-plan.tsx'
import { Scene } from '../ui/scene.tsx'
import { SpotList } from '../ui/spot-list.tsx'
import { ViewBar } from '../ui/view-bar.tsx'
import { WalkHud } from '../ui/walk-hud.tsx'
import { RoomDetails, SpotDetails } from './details.tsx'

export function GuestPage() {
  const status = useStore((s) => s.status)
  const failure = useStore((s) => s.failure)
  if (status === 'failed')
    return (
      <main className="blank">
        <h1>Could not open this design</h1>
        <p>{failure}</p>
      </main>
    )
  return <Look />
}

function Look() {
  const design = useStore((s) => s.design)!
  const selection = useStore((s) => s.selection)
  const looking = useStore((s) => s.looking)
  return (
    <div className="workspace" data-looking={looking || undefined}>
      <aside className="side" aria-label="Design and rooms">
        <header className="design-bar">
          <h1>{design.name}</h1>
          {design.summary && <p className="quiet">{design.summary}</p>}
        </header>
        <KeyPlan />
        <SpotList />
      </aside>
      <Scene>
        <WalkHud />
        <ViewBar />
      </Scene>
      {selection && (
        <aside className="inspector" aria-label="Selection">
          {selection.kind === 'spot' ? <SpotDetails id={selection.id} /> : <RoomDetails id={selection.id} />}
        </aside>
      )}
    </div>
  )
}
