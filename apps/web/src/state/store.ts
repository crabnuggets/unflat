import { create } from 'zustand'
import * as changes from '../model/changes.ts'
import { pinOf } from '../model/comments.ts'
import { roomiest } from '../model/geometry.ts'
import { itemOf, type Items, normal, place, roomOf } from '../model/layout.ts'
import type {
  Comment,
  CommentChange,
  Design,
  DesignSummary,
  Flat,
  Item,
  Message,
  NewComment,
  NewItem,
  Point,
  RoomFinish,
  Spot,
} from '../model/schema.ts'
import { shaped } from '../model/shaped.ts'
import type { SharedCopy } from '../model/snapshot.ts'
import { standingPlace } from '../model/standing.ts'
import { type OwnComment, threads } from '../model/threads.ts'
import { api, guestApi, SaveConflict } from './api.ts'

export type View = 'overview' | 'plan' | 'walk'
export type Selection = { kind: 'spot' | 'room' | 'comment' | 'message'; id: string } | null
/** A pin without its text yet. The user can start writing while the picture is still being encoded. */
export type Draft = Omit<NewComment, 'text' | 'picture'> & { seen: HTMLCanvasElement; picture: Promise<string> }

export interface Comparison {
  /** The design in the picture. */
  id: string
  name: string
  /** Empty until the picture is taken. */
  picture: string
}

interface State {
  status: 'loading' | 'ready' | 'failed'
  failure: string
  /** Whether this is the page for guests, who can look but not change anything. */
  guest: boolean
  /** Who shares this design with the guest. Empty in the owner's preview, where nobody could get a comment. */
  host: string
  /** As imported. `shaped` gives the one to draw and to measure in. */
  flat: Flat | null
  designs: DesignSummary[]
  items: Items
  design: Design | null
  version: number
  past: Design[]
  future: Design[]
  saving: 'saved' | 'waiting' | 'saving' | 'failed' | 'conflict'
  view: View
  /** The view in the picture on screen, which follows `view` once it can be drawn. Null until the first picture. */
  drawn: View | null
  selection: Selection
  /** An option being tried in the selected spot while the pointer is over it. */
  trying: string | null
  /** The design with a piece being dragged, until it is dropped. */
  dragged: Design | null
  /** The wall or outside corner whose number is being changed, to show on the small plan. */
  marked: { wall: string } | { at: Point } | null
  /** The spot under the pointer, or under the crosshair when walking. */
  pointingAt: string | null
  /** Whether the mouse is turning the view, when walking. */
  looking: boolean
  /** Set while choosing furniture: a new piece for a room, or another option for a spot. */
  adding: { room: string } | { spot: string } | null
  /** Whether the panel for sharing this design is open. */
  sharing: boolean
  /** Guests only have their own. */
  comments: (Comment | OwnComment)[]
  /** What guests wrote, on any design, until the owner approves it. */
  messages: Message[]
  /** Set while adding a comment: until the user clicks where the pin goes, while a picture is taken, then while they write. */
  commenting: 'placing' | 'taking' | Draft | null
  /** Raised to make the camera frame the selection again. */
  focus: number
  /** Where the current walk started. Each walk has its own object, so starting again always moves the walker. */
  walk: { from: Point; towards: Point } | null
  /** Clock time in minutes after midnight, for the sun when walking. */
  minutes: number
  comparison: Comparison | null
  notice: { text: string; undo?: () => void } | null
}

export const useStore = create<State>(() => ({
  status: 'loading',
  failure: '',
  guest: false,
  host: '',
  flat: null,
  designs: [],
  items: new Map(),
  design: null,
  version: 0,
  past: [],
  future: [],
  saving: 'saved',
  view: 'overview',
  drawn: null,
  selection: null,
  trying: null,
  dragged: null,
  marked: null,
  pointingAt: null,
  looking: false,
  adding: null,
  sharing: false,
  comments: [],
  messages: [],
  commenting: null,
  focus: 0,
  walk: null,
  minutes: 10 * 60,
  comparison: null,
  notice: null,
}))

const { getState: get, setState: set } = useStore

const LAST = 'unflat:last-design'

/** The room to frame, when Claude opened this page to take a picture. Nobody is looking at it. */
export const picture = () => new URLSearchParams(location.search).get('picture')

export async function load() {
  try {
    const home = await api.home()
    const wanted = new URLSearchParams(location.search).get('design') ?? localStorage.getItem(LAST)
    const first = home.designs.find((d) => d.id === wanted) ?? home.designs[0]
    const flat = home.flats.find((f) => f.id === first?.flat)
    if (!first || !flat) throw new Error('There is no design to open. Import a flat first.')
    const { design, version } = await api.design(first.id)
    const items = new Map(home.items.map((i) => [i.id, i]))
    const room = flat.rooms.find((r) => r.id === picture())
    const selection = room ? ({ kind: 'room', id: room.id } as const) : null
    set({ status: 'ready', flat, items, design, version, selection, designs: home.designs.filter((d) => d.flat === flat.id) })
    lookingAt()
  } catch (error) {
    set({ status: 'failed', failure: (error as Error).message })
  }
}

/** Shows a guest the copy of a design, or a newer one in its place. */
export function showCopy({ flat, design, items }: SharedCopy) {
  set({ status: 'ready', guest: true, flat, design, items: new Map(items.map((i) => [i.id, i])), ...panelIn(design) })
}

// Saving

let timer = 0
let running: Promise<void> | null = null

async function write() {
  const { design, version, saving } = get()
  if (!design || saving === 'conflict') return
  set({ saving: 'saving' })
  try {
    const { version: saved } = await api.save(design, version)
    const now = get()
    if (now.design?.id !== design.id) return
    set({ version: saved, saving: now.design === design ? 'saved' : 'waiting' })
  } catch (error) {
    set({ saving: error instanceof SaveConflict ? 'conflict' : 'failed' })
  }
}

/** Saves any unsaved changes and waits until they are stored. */
export async function flush() {
  clearTimeout(timer)
  if (get().saving === 'failed') set({ saving: 'waiting' })
  // A change made during a save needs another one.
  while (running || get().saving === 'waiting') {
    running ??= write().finally(() => {
      running = null
    })
    await running
  }
}

function saveSoon() {
  if (get().saving !== 'conflict') set({ saving: 'waiting' })
  clearTimeout(timer)
  timer = window.setTimeout(flush, 500)
}

window.addEventListener('pagehide', () => {
  const { design, version, saving } = get()
  if (design && saving === 'waiting') void api.save(design, version, true).catch(() => {})
})

/** Loads a design, and the furniture too if the design has a piece that was added after this page opened. */
async function fetchDesign(id: string) {
  const loaded = await api.design(id)
  const { items } = get()
  if (loaded.design.spots.some((s) => [s.selected, ...s.candidates].some((c) => !items.has(c)))) {
    const home = await api.home()
    set({ items: new Map([...get().items, ...home.items.map((i) => [i.id, i] as const)]) })
  }
  return loaded
}

/** Loads the newest saved version, dropping the changes that could not be saved. */
export async function reload() {
  const { design, version } = await fetchDesign(get().design!.id)
  show(design, version)
}

/** The list of designs, with this one under its current name. */
const listed = ({ id, name }: Design, designs = get().designs) => designs.map((d) => (d.id === id ? { ...d, name } : d))

/** What the side panel is about, unless that is something this design does not have. */
function panelIn(design: Design) {
  const { selection, adding, commenting, comments, messages } = get()
  const lacks = (id: string) => !design.spots.some((s) => s.id === id)
  const elsewhere = design.id !== get().design?.id
  const gone =
    selection?.kind === 'comment' || selection?.kind === 'message'
      ? ![...comments, ...messages].some((c) => c.id === selection.id && c.design === design.id)
      : selection?.kind === 'spot' && lacks(selection.id)
  return {
    selection: gone ? null : selection,
    adding: adding && 'spot' in adding && lacks(adding.spot) ? null : adding,
    // The picture of a pin shows the design it was put on.
    commenting: elsewhere ? null : commenting,
  }
}

/** The notice, unless its Undo is for the last change. That is about to be another one. */
const noticeKept = () => (get().notice?.undo === undo ? null : get().notice)

function show(design: Design, version: number) {
  localStorage.setItem(LAST, design.id)
  const designs = listed(design)
  set({ design, version, designs, past: [], future: [], saving: 'saved', trying: null, notice: noticeKept(), ...panelIn(design) })
  if (get().comments.some((c) => c.design !== design.id)) set({ comments: [] })
  lookingAt()
}

/** Tells the server which design the user means, for Claude. Only the window they use does, or two would take turns. */
export function lookingAt() {
  const id = get().design?.id
  // Claude hears of it the next time if this fails.
  if (id && picture() === null) void api.open(id).catch(() => {})
}

/**
 * Takes in the designs that were saved outside this window, such as by Claude. Changes that are not saved yet are never
 * replaced: saving them reports the conflict. Returns whether nothing newer is left, so that the caller asks again.
 */
export async function refresh() {
  const id = get().design?.id
  if (!id) return false
  try {
    const designs = (await api.designs()).filter((d) => d.flat === get().flat?.id)
    const { design, version } = get()
    if (design?.id !== id) return false
    const newest = designs.find((d) => d.id === id)?.version ?? 0
    // This one was saved meanwhile, which the server tells about next. Or it was deleted, and stays on screen.
    if (newest < version) return true
    const list = listed(design, designs)
    if (JSON.stringify(list) !== JSON.stringify(get().designs)) set({ designs: list })
    if (newest === version) return true
    if (!settled(id)) return false
    const loaded = await fetchDesign(id)
    if (!settled(id)) return false
    if (loaded.version > get().version) takeIn(loaded.design, loaded.version)
    return true
  } catch {
    return false
  }
}

let commentChanges = 0

export const mayComment = ({ guest, host }: Pick<State, 'guest' | 'host'>) => !guest || host !== ''

/** The same for the comments and replies, such as by Claude or a guest. */
export async function refreshComments(): Promise<boolean> {
  const { design, guest } = get()
  const id = design?.id
  if (!id || !mayComment(get())) return false
  const before = commentChanges
  try {
    const [comments, messages] = await Promise.all([
      guest ? guestApi.comments(id).then((own) => threads(id, own)) : api.comments(id),
      guest ? [] : api.messages(),
    ])
    if (get().design?.id !== id) return false
    // A list from before the user's own change would take that away again for a second.
    if (commentChanges !== before) return refreshComments()
    if (JSON.stringify(comments) !== JSON.stringify(get().comments)) set({ comments })
    if (JSON.stringify(messages) !== JSON.stringify(get().messages)) {
      set({ messages })
      set(panelIn(get().design!))
    }
    return true
  } catch {
    return false
  }
}

/** Has the server fetch what guests wrote, if sharing is set up. It does that whenever it looks at Cloudflare. */
export async function collect() {
  if (document.hidden) return
  try {
    await api.sharing()
  } catch {
    // Without a connection, the next time may work.
  }
}

/** Saves something the user did to the comments. Returns why it could not, or nothing. */
async function saveComments(save: (design: string) => Promise<State['comments']>) {
  const { id } = get().design!
  commentChanges++
  try {
    const comments = await save(id)
    commentChanges++
    if (get().design?.id === id) set({ comments })
    return ''
  } catch (error) {
    // The browser's own message when the server is not there says nothing useful.
    if (!(error instanceof TypeError)) return (error as Error).message
    return get().guest ? 'Not sent. Check your internet connection.' : 'Not saved. Check that Unflat is still running.'
  }
}

/** Saves the comment being written, and shows it. */
export async function addComment(draft: Draft, text: string) {
  const { seen: _, picture, ...pin } = draft
  const failure = await saveComments(async (design) => {
    const comment = { ...pin, picture: await picture, text }
    return get().guest ? threads(design, await guestApi.addComment(design, comment)) : api.addComment(design, comment)
  })
  const added = get().comments.at(-1)
  if (!failure && added && get().commenting === draft) select({ kind: 'comment', id: added.id })
  return failure
}

export const changeComment = (id: string, change: CommentChange) => saveComments(() => api.changeComment(id, change))

export const reply = (id: string, text: string) =>
  saveComments(async (design) =>
    get().guest ? threads(design, await guestApi.reply(design, id, text)) : api.changeComment(id, { reply: text }),
  )

/** Makes what a guest wrote a comment or a reply like any other, and opens that. Or rejects it. */
export async function decide({ id, comment }: Message, approve: boolean) {
  const failure = await saveComments(async (design) => {
    const messages = await api.decide(id, approve)
    const comments = await api.comments(design)
    set({ messages })
    return comments
  })
  if (!failure) select(approve ? { kind: 'comment', id: comment ?? id } : null)
  return failure
}

/** Whether a newer version can take the place of the open design without losing anything. */
export const settled = (id: string) => get().design?.id === id && get().saving === 'saved' && !get().dragged

/** Shows a newer version of the open design. Undo goes back to the one before it. */
function takeIn(design: Design, version: number) {
  const { design: before, past } = get()
  lastMerge = { key: '', at: 0 }
  set({
    design,
    version,
    designs: listed(design),
    past: [...past, before!].slice(-HISTORY),
    future: [],
    trying: null,
    ...panelIn(design),
    notice: { text: 'Updated with a change made outside this window', undo },
  })
}

// Editing

const HISTORY = 100
let lastMerge = { key: '', at: 0 }

/** Changes the open design. Quick changes with the same `merge` key undo together. */
export function edit(change: (design: Design) => Design, merge = '') {
  const { design, past, guest } = get()
  if (!design || guest) return
  const next = change(design)
  if (next === design) return
  const joins = merge !== '' && merge === lastMerge.key && Date.now() - lastMerge.at < 1200
  lastMerge = { key: merge, at: Date.now() }
  set({ design: next, past: joins ? past : [...past, design].slice(-HISTORY), future: [], trying: null, notice: noticeKept() })
  saveSoon()
}

function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const state = get()
  const target = state[from].at(-1)
  if (!target || !state.design) return
  lastMerge = { key: '', at: 0 }
  set({
    design: target,
    designs: listed(target),
    [from]: state[from].slice(0, -1),
    [to]: [...state[to], state.design],
    trying: null,
    notice: noticeKept(),
    ...panelIn(target),
  })
  saveSoon()
}
export const undo = () => travel('past', 'future')
export const redo = () => travel('future', 'past')

export function changeSpot(id: string, change: Partial<Spot>, merge = '') {
  edit((d) => changes.changeSpot(d, id, (s) => ({ ...s, ...change })), merge)
}

export function moveSpot(id: string, to: Pick<Spot, 'position' | 'rotation'>, merge = '') {
  edit((d) => place(d, id, to), merge)
}

export function rotateSpot(id: string, by: number) {
  const spot = get().design?.spots.find((s) => s.id === id)
  if (spot) moveSpot(id, { position: spot.position, rotation: normal(spot.rotation + by) }, `rotate ${id}`)
}

export function choose(id: string, item: string) {
  const spot = get().design?.spots.find((s) => s.id === id)
  if (!spot || spot.selected === item) return set({ trying: null })
  changeSpot(id, changes.choose(spot, item))
}

export function dropCandidate(id: string, item: string) {
  const spot = get().design?.spots.find((s) => s.id === id)
  if (spot && spot.candidates.length > 1) changeSpot(id, changes.withdraw(spot, item))
}

export function paint(id: string, part: string, finish: string) {
  const { design, items } = get()
  const spot = design?.spots.find((s) => s.id === id)
  if (spot) changeSpot(id, changes.paint(spot, items, part, finish))
}

export function finishRoom(id: string, change: Partial<RoomFinish>) {
  edit((d) => ({ ...d, rooms: { ...d.rooms, [id]: { ...d.rooms[id]!, ...change } } }))
}

/** Changes the shape of the flat in the open design. Returns why it cannot, or nothing. */
export function shape(change: Extract<changes.Change, { do: 'room' | 'bend' | 'corner' }>, merge: string) {
  const { flat, items } = get()
  try {
    edit((d) => changes.apply(d, flat!, items, change), merge)
    return ''
  } catch (error) {
    return (error as Error).message
  }
}

export function removeSpot(id: string) {
  const { design } = get()
  const spot = design?.spots.find((s) => s.id === id)
  if (!design || !spot) return
  edit((d) => changes.removeSpot(d, id))
  set({ selection: null, notice: { text: `Removed ${spot.name}`, undo } })
}

export function duplicateSpot(id: string) {
  const { design, items } = get()
  const spot = design?.spots.find((s) => s.id === id)
  const item = spot && itemOf(spot, items)
  if (!design || !spot || !item) return
  const copy: Spot = {
    ...spot,
    id: changes.freeId(
      spot.id,
      design.spots.map((s) => s.id),
    ),
    position: [spot.position[0] + Math.min(item.size[0], 600), spot.position[1]],
  }
  edit((d) => ({ ...d, spots: [...d.spots, copy] }))
  select({ kind: 'spot', id: copy.id })
}

/** Offers an item in a spot and puts it there. */
export function addOption(spot: string, item: string) {
  choose(spot, item)
  set({ adding: null })
}

/** Adds a spot holding `item` in the middle of a room. */
export function addSpot(item: Item, room: string) {
  const { design, flat } = get()
  const outline = design && flat && shaped(flat, design).rooms.find((r) => r.id === room)?.polygon
  if (!design || !outline) return
  const spot = changes.newSpot(design, item, roomiest(outline))
  edit((d) => ({ ...d, spots: [...d.spots, spot] }))
  select({ kind: 'spot', id: spot.id })
}

export async function addItem(input: NewItem) {
  const item = await api.addItem(input)
  set({ items: new Map([...get().items, [item.id, item]]) })
  return item
}

// Looking around

export function select(selection: Selection) {
  set({ selection, trying: null, adding: null, sharing: false, commenting: null })
}

export function openSharing() {
  select(null)
  set({ sharing: true })
}

/** Waits for a click where the pin goes, or stops waiting. */
export function placeComment() {
  if (!mayComment(get())) return
  const waiting = typeof get().commenting === 'string'
  select(null)
  if (!waiting) set({ commenting: 'placing' })
}

export function selectedRoom() {
  const { selection, flat, design, items, comments } = get()
  if (!flat || !design || !selection) return null
  if (selection.kind === 'room') return selection.id
  if (selection.kind === 'comment') {
    const comment = comments.find((c) => c.id === selection.id)
    return comment ? pinOf(comment, shaped(flat, design), design, items).room : null
  }
  const spot = design.spots.find((s) => s.id === selection.id)
  return (spot && roomOf(shaped(flat, design), spot)?.id) ?? null
}

/** Points the camera at the selected room or piece, or at the whole flat. */
export const frame = () => set({ focus: get().focus + 1 })

export const setView = (view: View) => set({ view, comparison: null, pointingAt: null })

/** Starts walking in a room, or in the living room. The plan shows where you are, so the room's panel closes. */
export function walkIn(room: string | null) {
  const { flat, design, items } = get()
  if (!flat || !design) return
  set({ walk: standingPlace(shaped(flat, design), design, items, room), selection: null, commenting: null })
  setView('walk')
}

// Designs

let opening = 0

/** Opens a design, unless the open one has changes that cannot be saved. */
export async function openDesign(id: string) {
  const turn = ++opening
  if (get().design?.id === id) return
  const { design, version } = await fetchDesign(id)
  await flush()
  if (turn === opening && get().saving === 'saved') show(design, version)
}

export async function duplicateDesign(name: string) {
  const { design } = get()
  if (!design) return
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'design'
  const copy: Design = { ...design, id: `${slug}-${Date.now().toString(36)}`, name }
  const { version } = await api.save(copy, 0)
  const { id, flat, summary } = copy
  // A refresh may have listed it already.
  const others = get().designs.filter((d) => d.id !== id)
  set({ designs: [...others, { id, flat, name, summary, version, updatedAt: new Date().toISOString() }] })
  // The copy holds every change, so it can be opened even if the original could not be saved.
  opening++
  await flush()
  show(copy, version)
}

export function renameDesign(name: string) {
  edit((d) => ({ ...d, name }), 'rename')
  set({ designs: listed(get().design!) })
}

export async function deleteDesign(id: string) {
  const { designs, design } = get()
  const gone = designs.find((d) => d.id === id)
  const other = designs.find((d) => d.id !== id)
  if (!gone || !other) return
  if (design?.id === id) await openDesign(other.id)
  if (get().design?.id === id) return
  try {
    await api.remove(id)
  } catch (error) {
    return set({ notice: { text: (error as Error).message } })
  }
  const back = async () => {
    await api.restore(id)
    set({
      designs: get()
        .designs.filter((d) => d.id !== id)
        .toSpliced(designs.indexOf(gone), 0, gone),
    })
  }
  set({ designs: get().designs.filter((d) => d.id !== id), notice: { text: `Deleted ${gone.name}`, undo: back } })
}

/** The design as drawn: the saved one, with the option being tried in place. */
export function shown(state: Pick<State, 'design' | 'trying' | 'selection'>): Design | null {
  const { design, trying, selection } = state
  if (!design || !trying || selection?.kind !== 'spot') return design
  return { ...design, spots: design.spots.map((s) => (s.id === selection.id ? { ...s, selected: trying } : s)) }
}
