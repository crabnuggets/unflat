import { z } from 'zod'

// What an open window and the server say to each other, so that the window knows at once when something is saved.

/** Asks if the connection still works. Fixed texts, which Cloudflare can answer without waking anything up. */
export const PING = 'ping'
export const PONG = 'pong'

/** A short text for each thing that a window shows. It changes whenever that is saved, and means nothing else. */
export const Tags = z.object({
  /** Every design: its versions, and which ones there are. */
  designs: z.string(),
  /** The comments on the open design, and what guests wrote on any design. */
  comments: z.string(),
})
export type Tags = z.infer<typeof Tags>

/** From the window: the design that is open, and what it has. The server always answers this. */
export const Hello = z.object({ design: z.string(), have: Tags.partial() })
export type Hello = z.infer<typeof Hello>

/** From the server: what is newer than that. The window loads it like anything else. */
export interface News {
  design: string
  newer: Partial<Tags>
}
