import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { type WebSocket, WebSocketServer } from 'ws'
import { Hello, type News, PING, PONG, type Tags } from '../src/model/live.ts'
import { fromElsewhere } from './api.ts'
import type { Storage } from './storage.ts'

/** In milliseconds. Each look takes a few microseconds, and there are none while no window is connected. */
const LOOK_EVERY = 200

/**
 * Tells every connected window what was saved, by this process or another. Returns what answers a request for such a
 * connection. That returns false for any other kind, such as the one that Vite has with the same page.
 */
export function live(storage: Storage) {
  const server = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  /** What each window has, or was told about and is loading. */
  const windows = new Map<WebSocket, Hello>()
  let timer: NodeJS.Timeout | undefined
  let seen = ''

  const tell = (window: WebSocket, { design, have }: Hello, answer: boolean) => {
    const now = storage.tags(design)
    const newer: Partial<Tags> = {}
    if (now.designs !== have.designs) newer.designs = now.designs
    if (now.comments !== have.comments) newer.comments = now.comments
    windows.set(window, { design, have: now })
    if (answer || newer.designs || newer.comments) window.send(JSON.stringify({ design, newer } satisfies News))
  }

  /** An error here would stop the whole server. A window without a connection asks for itself, and tries again. */
  const giveUp = (error: unknown, on: Iterable<WebSocket>) => {
    console.error(error)
    for (const window of on) window.close()
  }

  const look = () => {
    try {
      const now = storage.saves()
      if (now === seen) return
      seen = now
      for (const [window, hello] of windows) tell(window, hello, false)
    } catch (error) {
      giveUp(error, windows.keys())
    }
  }

  const follow = (window: WebSocket) => {
    window.on('message', (data) => {
      const text = String(data)
      if (text === PING) return window.send(PONG)
      try {
        tell(window, Hello.parse(JSON.parse(text)), true)
        timer ??= setInterval(look, LOOK_EVERY)
      } catch (error) {
        giveUp(error, [window])
      }
    })
    window.on('close', () => {
      windows.delete(window)
      if (windows.size > 0) return
      clearInterval(timer)
      timer = undefined
    })
    // `close` follows by itself.
    window.on('error', console.error)
  }

  return (req: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
    if (req.url !== '/api/live') return false
    if (fromElsewhere(req)) {
      socket.on('error', () => socket.destroy())
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    } else server.handleUpgrade(req, socket, head, follow)
    return true
  }
}
