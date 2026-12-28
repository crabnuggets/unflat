import { useMemo } from 'react'
import type { Design } from '../model/schema.ts'
import { shown, useStore } from './store.ts'

/** What is drawn now: the saved design, an option being tried, or a piece being dragged. */
export function useShown(): Design | null {
  const design = useStore((s) => s.design)
  const trying = useStore((s) => s.trying)
  const selection = useStore((s) => s.selection)
  const dragged = useStore((s) => s.dragged)
  return useMemo(() => dragged ?? shown({ design, trying, selection }), [design, trying, selection, dragged])
}
