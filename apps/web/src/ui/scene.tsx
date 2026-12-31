import type { ReactNode } from 'react'
import { layer } from '../scene/annotations.tsx'
import { Stage } from '../scene/stage.tsx'
import { useStore } from '../state/store.ts'

// Chrome cancels the files on their way to the page when a browser extension starts, as in a new profile. Pascal does
// not ask for its code again, so the first picture would never come. A page that was already reloaded does not try again.
window.addEventListener('vite:preloadError', () => {
  const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  if (load?.type !== 'reload' && useStore.getState().drawn === null) window.location.reload()
})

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
