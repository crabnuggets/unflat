import { type Hello, type News, PING, PONG, type Tags } from '../model/live.ts'
import { lookingAt, picture, refresh, refreshComments, settled, useStore } from './store.ts'

// Keeps this window up to date. The server says when something is saved, over one connection, and the window then loads
// it. Only without a connection does it ask by itself, less and less often, until there is one again.

/** All in milliseconds. */
const SIGNAL_EVERY = 30_000
/** A connection that takes longer to answer is dead. Nothing else says so when a network goes away. */
const ANSWER_WITHIN = 10_000
const FIRST_RETRY = 2000
const LAST_RETRY = 60_000

type Part = keyof Tags
const load: Record<Part, () => Promise<boolean>> = { designs: refresh, comments: refreshComments }
const PARTS = Object.keys(load) as Part[]

/** Starts, and returns how to stop. */
export function live() {
  // Claude is taking a picture, which should not change meanwhile.
  if (picture() !== null) return () => {}

  let socket: WebSocket | null = null
  /** Whichever comes next: the signal, the end of waiting for an answer, or another try. */
  let timer = 0
  let retry = FIRST_RETRY
  /** What the server said is saved, and what of that this window has. */
  let told: Partial<Tags> = {}
  let have: Partial<Tags> = {}
  const loading = new Map<Part, 'once' | 'again'>()

  const open = () => useStore.getState().design!.id
  const next = (act: () => void, after: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(act, after)
  }

  // Loading

  /** One at a time for each part, so that an older answer never comes after a newer one. */
  const take = async (part: Part) => {
    if (loading.has(part)) return void loading.set(part, 'again')
    do {
      loading.set(part, 'once')
      const tag = told[part]
      if (await load[part]()) have[part] = tag
    } while (loading.get(part) === 'again')
    loading.delete(part)
  }
  const takeNewer = () => PARTS.filter((part) => told[part] !== have[part]).forEach(take)

  // Connecting

  const disconnect = () => {
    clearTimeout(timer)
    const old = socket
    socket = null
    // A dead connection takes a while to say that it is closed. So nothing waits for that.
    old?.close()
  }
  const connect = () => {
    disconnect()
    const opened = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live`)
    socket = opened
    opened.onopen = () => hello()
    opened.onmessage = ({ data }) => socket === opened && hear(data as string)
    opened.onclose = () => socket === opened && lost()
    next(lost, ANSWER_WITHIN)
  }
  const lost = () => {
    disconnect()
    PARTS.forEach(take)
    next(connect, retry)
    retry = Math.min(retry * 2, LAST_RETRY)
  }

  const say = (text: string) => {
    socket!.send(text)
    next(lost, ANSWER_WITHIN)
  }
  const hello = () => say(JSON.stringify({ design: open(), have } satisfies Hello))
  const hear = (text: string) => {
    // Not as soon as it opens: a server that accepts a connection and then drops it would be asked without a pause.
    retry = FIRST_RETRY
    next(() => say(PING), SIGNAL_EVERY)
    if (text !== PONG) {
      const { design, newer } = JSON.parse(text) as News
      // Or it is about the design that was open before, and the answer about this one follows.
      if (design === open()) told = { ...told, ...newer }
    }
    takeNewer()
  }

  // What happens to the window

  /** One check is enough: the answer has all that is newer. */
  const back = () => {
    if (document.hidden) return
    retry = FIRST_RETRY
    if (!socket) connect()
    else if (socket.readyState === WebSocket.OPEN) hello()
  }
  // Browsers slow down a page that nobody sees, and phones stop it, so it could not look after a connection.
  const onVisibility = () => (document.hidden ? disconnect() : back())
  const onFocus = () => {
    lookingAt()
    back()
  }
  const onOnline = () => {
    disconnect()
    back()
  }
  const unsubscribe = useStore.subscribe((now, before) => {
    if (now.design !== before.design && now.design!.id !== before.design?.id) {
      delete told.comments
      delete have.comments
      if (socket?.readyState === WebSocket.OPEN) hello()
      else PARTS.forEach(take)
    } else if ((now.saving !== before.saving || now.dragged !== before.dragged) && settled(open())) takeNewer()
  })
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('focus', onFocus)
  window.addEventListener('online', onOnline)
  back()

  return () => {
    unsubscribe()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('focus', onFocus)
    window.removeEventListener('online', onOnline)
    disconnect()
  }
}
