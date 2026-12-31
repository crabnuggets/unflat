import type { ReactNode } from 'react'
import { layer } from '../scene/annotations.tsx'
import { Stage } from '../scene/stage.tsx'
import { useStore } from '../state/store.ts'

/** The 3D view, with `children` over it. */
export function Scene({ children }: { children: ReactNode }) {
  const view = useStore((s) => s.view)
  const drawn = useStore((s) => s.drawn)
  return (
    <main className="stage" data-view={view}>
      <Stage />
      <svg
        className="annotations"
        aria-hidden="true"
        opacity={drawn === view ? 1 : 0}
        ref={(el) => {
          layer.current = el
        }}
      />
      {drawn !== view && (
        <p key={view} className={drawn ? 'loading late' : 'loading'}>
          Setting up the {drawn ? 'view' : 'flat'}
        </p>
      )}
      {children}
    </main>
  )
}
