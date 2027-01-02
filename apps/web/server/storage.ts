import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Tags } from '../src/model/live.ts'
import { Comment, Design, type DesignSummary, Flat, Item, Message, type NewComment } from '../src/model/schema.ts'

export class NotFound extends Error {}

/** Someone saved a newer version than the one being replaced. */
export class Conflict extends Error {}

/** All loading and saving on this computer goes through here. */
export class Storage {
  readonly models: string
  /** A picture of the view for each comment, named after it. */
  readonly pictures: string
  /** The same for guests' comments that the owner has not approved. */
  readonly unread: string
  private readonly db: DatabaseSync

  constructor(dir: string) {
    this.models = join(dir, 'models')
    this.pictures = join(dir, 'comments')
    mkdirSync(this.models, { recursive: true })
    mkdirSync(this.pictures, { recursive: true })
    this.unread = join(dir, 'unread')
    mkdirSync(this.unread, { recursive: true })
    // The app, the MCP server and imports are separate processes. One waits while another writes.
    this.db = new DatabaseSync(join(dir, 'unflat.db'), { timeout: 3000 })
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS flats (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS designs (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, flat TEXT NOT NULL REFERENCES flats(id),
        data TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL, deleted_at TEXT
      );
      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY, design TEXT NOT NULL REFERENCES designs(id), data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY, design TEXT NOT NULL REFERENCES designs(id), data TEXT NOT NULL, rejected INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS cleared (reply TEXT PRIMARY KEY, sent INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
  }

  close() {
    this.db.close()
  }

  /** Changes whenever anything is saved. SQLite counts what this process saves apart from what others do. */
  saves() {
    const count = this.db.prepare('SELECT data_version AS others, total_changes() AS own FROM pragma_data_version').get()!
    return `${count.others as number} ${count.own as number}`
  }

  /** What a window on this design shows, in short. Comments have no version, so theirs is made from all that is in them. */
  tags(design: string): Tags {
    const tag = (rows: unknown) => createHash('sha256').update(JSON.stringify(rows)).digest('base64url').slice(0, 16)
    const comments = this.db.prepare('SELECT data FROM comments WHERE design = ? ORDER BY id').all(design)
    const messages = this.db.prepare(
      'SELECT messages.id FROM messages JOIN designs ON designs.id = design WHERE NOT rejected AND deleted_at IS NULL ORDER BY messages.id',
    )
    return {
      designs: tag(this.db.prepare('SELECT id, version FROM designs WHERE deleted_at IS NULL ORDER BY id').all()),
      comments: tag([comments, messages.all()]),
    }
  }

  flats(): Flat[] {
    return this.db
      .prepare('SELECT data FROM flats ORDER BY updated_at DESC')
      .all()
      .map((row) => Flat.parse(JSON.parse(row.data as string)))
  }

  saveFlat(flat: Flat) {
    this.db
      .prepare(
        `INSERT INTO flats (id, owner, data, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET owner = excluded.owner, data = excluded.data, updated_at = excluded.updated_at`,
      )
      .run(flat.id, flat.owner, JSON.stringify(flat), new Date().toISOString())
  }

  designs(): DesignSummary[] {
    return this.db
      .prepare('SELECT data, version, updated_at FROM designs WHERE deleted_at IS NULL ORDER BY created_at, id')
      .all()
      .map((row) => {
        const { id, flat, name, summary } = Design.parse(JSON.parse(row.data as string))
        return { id, flat, name, summary, version: row.version as number, updatedAt: row.updated_at as string }
      })
  }

  design(id: string): { design: Design; version: number } {
    const row = this.db.prepare('SELECT data, version FROM designs WHERE id = ? AND deleted_at IS NULL').get(id)
    if (!row) throw new NotFound(`No design called ${id}`)
    return { design: Design.parse(JSON.parse(row.data as string)), version: row.version as number }
  }

  /** Also true for a deleted design, because its row and ID are kept. */
  hasDesign(id: string) {
    return this.db.prepare('SELECT 1 FROM designs WHERE id = ?').get(id) !== undefined
  }

  /** Save over version `base`, or create the design when `base` is 0. Returns the new version. */
  saveDesign(design: Design, base: number): number {
    const now = new Date().toISOString()
    // `designs` reads every row, so one that is not valid would keep the app from opening.
    const data = JSON.stringify(Design.parse(design))
    // The answer to a save can get lost. Then the same save comes again, and is no conflict.
    const stored = this.db.prepare('SELECT data, version FROM designs WHERE id = ? AND deleted_at IS NULL').get(design.id)
    if (stored?.version === base + 1 && stored.data === data) return base + 1
    if (base === 0) {
      if (this.hasDesign(design.id)) throw new Conflict(`There is already a design called ${design.id}`)
      this.db
        .prepare('INSERT INTO designs (id, owner, flat, data, version, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
        .run(design.id, design.owner, design.flat, data, now, now)
      return 1
    }
    const { changes } = this.db
      .prepare(
        `UPDATE designs SET data = ?, version = version + 1, updated_at = ?
         WHERE id = ? AND version = ? AND deleted_at IS NULL`,
      )
      .run(data, now, design.id, base)
    if (changes === 0) {
      this.design(design.id)
      throw new Conflict('This design was changed somewhere else')
    }
    return base + 1
  }

  /** Hides a design. The row is kept, so it can be restored. */
  deleteDesign(id: string) {
    this.design(id)
    if (this.shared().includes(id)) throw new Conflict('Guests can still see this design. Stop sharing it first.')
    this.db.prepare('UPDATE designs SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), id)
  }

  restoreDesign(id: string) {
    this.db.prepare('UPDATE designs SET deleted_at = NULL WHERE id = ?').run(id)
    return this.design(id)
  }

  /** The comments on a design, in order. */
  comments(design: string): Comment[] {
    this.design(design)
    return this.db
      .prepare('SELECT data FROM comments WHERE design = ?')
      .all(design)
      .map((row) => Comment.parse(JSON.parse(row.data as string)))
      .sort((a, b) => a.number - b.number)
  }

  private nextNumber(design: string) {
    return Math.max(0, ...this.comments(design).map((c) => c.number)) + 1
  }

  addComment(design: string, { picture, ...input }: NewComment): Comment {
    const id = randomUUID()
    return this.atOnce(() => {
      const number = this.nextNumber(design)
      const comment = Comment.parse({ ...input, id, design, number, state: 'open', replies: [], createdAt: new Date().toISOString() })
      this.putComment(comment, false)
      writeFileSync(join(this.pictures, `${id}.webp`), picture.split(',')[1]!, 'base64')
      return comment
    })
  }

  comment(id: string): Comment | undefined {
    const row = this.db.prepare('SELECT data FROM comments WHERE id = ?').get(id)
    return row && Comment.parse(JSON.parse(row.data as string))
  }

  /** Changes the newest version of a comment, so the user and Claude can both reply at the same time. */
  changeComment(id: string, change: (comment: Comment) => Comment): Comment {
    return this.atOnce(() => {
      const before = this.comment(id)
      if (!before) throw new NotFound(`No comment called ${id}`)
      const comment = change(before)
      this.putComment(comment, true)
      return comment
    })
  }

  /** Stores a comment as it is. One that is already here stays, unless told to replace it. */
  putComment(comment: Comment, replace: boolean) {
    this.db
      .prepare(`INSERT OR ${replace ? 'REPLACE' : 'IGNORE'} INTO comments (id, design, data) VALUES (?, ?, ?)`)
      .run(comment.id, comment.design, JSON.stringify(Comment.parse(comment)))
  }

  // What guests wrote waits here until the owner approves it. The MCP server must not read it, because
  // Claude would take it for something the user asked for.

  /** What the owner still has to read, oldest first. */
  messages(): Message[] {
    return this.db
      .prepare(
        `SELECT messages.data FROM messages JOIN designs ON designs.id = design
         WHERE NOT rejected AND deleted_at IS NULL ORDER BY messages.data ->> 'at'`,
      )
      .all()
      .map((row) => Message.parse(JSON.parse(row.data as string)))
  }

  /** Whether this computer can take in a message that it does not have yet. */
  lacksMessage({ id, design, comment, at }: Pick<Message, 'id' | 'design' | 'comment' | 'at'>) {
    if (!this.hasDesign(design) || this.db.prepare('SELECT 1 FROM messages WHERE id = ?').get(id)) return false
    // An approved message is a comment or a reply, also after restoring a backup.
    if (!comment) return !this.comment(id)
    return this.comment(comment)?.replies.every((r) => r.by !== 'guest' || r.at !== at) ?? false
  }

  addMessage(message: Message, picture: Uint8Array | null) {
    this.atOnce(() => {
      if (!this.lacksMessage(message)) return
      if (picture) writeFileSync(join(this.unread, `${message.id}.jpg`), picture)
      this.db
        .prepare('INSERT INTO messages (id, design, data) VALUES (?, ?, ?)')
        .run(message.id, message.design, JSON.stringify(Message.parse(message)))
    })
  }

  /** Makes a message a comment or a reply like any other, or rejects it. */
  decide(id: string, approve: boolean) {
    this.atOnce(() => {
      const row = this.db.prepare('SELECT data FROM messages WHERE id = ? AND NOT rejected').get(id)
      if (!row) throw new Conflict('This has been approved or rejected already')
      const { design, guest, at, text, comment, pin } = Message.parse(JSON.parse(row.data as string))
      if (approve) {
        const on = comment && this.comment(comment)
        if (on) this.putComment({ ...on, state: 'open', replies: [...on.replies, { by: 'guest', text, at }] }, true)
        if (pin) {
          const number = this.nextNumber(design)
          this.putComment({ ...pin, id, author: `guest:${guest}`, design, number, text, state: 'open', replies: [], createdAt: at }, false)
        }
        this.db.prepare('DELETE FROM messages WHERE id = ?').run(id)
      } else this.db.prepare('UPDATE messages SET rejected = 1 WHERE id = ?').run(id)

      const picture = join(this.unread, `${id}.jpg`)
      if (pin && approve) renameSync(picture, join(this.pictures, `${id}.jpg`))
      else if (pin) rmSync(picture, { force: true })
    })
  }

  isRejected(message: string) {
    return this.db.prepare('SELECT 1 FROM messages WHERE id = ? AND rejected').get(message) !== undefined
  }

  /** The replies that the owner has seen before they went to a guest: true was sent, and false was held back. */
  cleared(): Map<string, boolean> {
    const rows = this.db.prepare('SELECT reply, sent FROM cleared').all()
    return new Map(rows.map((row) => [row.reply as string, row.sent === 1]))
  }

  /** What was chosen for a reply first stays, also if another window still shows it. */
  clear(replies: string[], sent: boolean) {
    const add = this.db.prepare('INSERT OR IGNORE INTO cleared (reply, sent) VALUES (?, ?)')
    for (const reply of replies) add.run(reply, sent ? 1 : 0)
  }

  /** Keeps the other processes from writing between a read and the write that follows from it. */
  private atOnce<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** The design last on screen in the app, so that the MCP server knows which one the user means. */
  onScreen() {
    return this.db.prepare("SELECT value FROM settings WHERE key = 'on-screen'").get()?.value as string | undefined
  }

  setOnScreen(id: string) {
    if (this.onScreen() !== id) this.db.prepare("INSERT OR REPLACE INTO settings VALUES ('on-screen', ?)").run(id)
  }

  /** The designs that guests can see, as far as this computer knows. */
  shared(): string[] {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'shared'").get()
    return row ? JSON.parse(row.value as string) : []
  }

  setShared(designs: string[]) {
    this.db.prepare("INSERT OR REPLACE INTO settings VALUES ('shared', ?)").run(JSON.stringify([...new Set(designs)]))
  }

  /** Items whose model is present. One unreadable file must not hide the rest. */
  items(): Item[] {
    return readdirSync(this.models)
      .filter((file) => file.endsWith('.json') && existsSync(join(this.models, file.replace(/json$/, 'glb'))))
      .flatMap((file) => {
        try {
          return [Item.parse(JSON.parse(readFileSync(join(this.models, file), 'utf8')))]
        } catch (error) {
          console.warn(`Skipped ${file}: ${(error as Error).message}`)
          return []
        }
      })
  }

  addItem(item: Item, model: Uint8Array) {
    const path = join(this.models, item.id)
    if (existsSync(`${path}.json`)) throw new Conflict(`There is already an item called ${item.id}`)
    writeFileSync(`${path}.glb`, model)
    // The listing reads the JSON, so it is written last and in one step.
    writeFileSync(`${path}.json.tmp`, JSON.stringify(item, null, 2))
    renameSync(`${path}.json.tmp`, `${path}.json`)
  }
}
