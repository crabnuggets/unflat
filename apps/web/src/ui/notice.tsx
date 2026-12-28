import { useEffect } from 'react'
import { useStore } from '../state/store.ts'

export function Notice() {
  const notice = useStore((s) => s.notice)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => useStore.setState({ notice: null }), 7000)
    return () => clearTimeout(timer)
  }, [notice])
  if (!notice) return null
  return (
    <div className="notice" role="status">
      {notice.text}
      {notice.undo && (
        <button
          type="button"
          className="link"
          onClick={() => {
            notice.undo?.()
            useStore.setState({ notice: null })
          }}
        >
          Undo
        </button>
      )}
    </div>
  )
}
