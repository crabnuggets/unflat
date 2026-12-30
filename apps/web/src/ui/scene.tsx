import { type ReactNode, useState } from 'react'
import { layer } from '../scene/annotations.tsx'
import { Stage } from '../scene/stage.tsx'
import { useStore } from '../state/store.ts'

/** The 3D view, with `children` over it. */
export function Scene({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const view = useStore((s) => s.view)
  return (
    <main className="stage" data-view={view}>
      <Stage onReady={() => setReady(true)} />
      <svg
        className="annotations"
        aria-hidden="true"
        ref={(el) => {
          layer.current = el
        }}
      />
      {!ready && <p className="loading">Setting up the flat</p>}
      {children}
    </main>
  )
}
