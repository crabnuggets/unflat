import { useMemo } from 'react'
import type { Design, Flat } from '../model/schema.ts'
import { shaped } from '../model/shaped.ts'
import { shown, useStore } from './store.ts'

/** What is drawn now: the saved design, an option being tried, or a piece being dragged. */
export function useShown(): Design | null {
  const design = useStore((s) => s.design)
  const trying = useStore((s) => s.trying)
  const selection = useStore((s) => s.selection)
  const dragged = useStore((s) => s.dragged)
  return useMemo(() => dragged ?? shown({ design, trying, selection }), [design, trying, selection, dragged])
}

/** The flat with the walls and corners as the open design curves them. */
export const useFlat = (): Flat => useStore((s) => shaped(s.flat!, s.design!))
