import { create } from 'zustand'
import { roomiest } from '../model/geometry.ts'
import { itemOf, type Items, normal, place, roomOf, standingOn } from '../model/layout.ts'
import type { Design, DesignSummary, Flat, Item, NewItem, Point, RoomFinish, Spot } from '../model/schema.ts'
import { standingPlace } from '../model/standing.ts'
import { api, SaveConflict } from './api.ts'

export type View = 'overview' | 'plan' | 'walk'
export type Selection = { kind: 'spot'; id: string } | { kind: 'room'; id: string } | null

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
  flat: Flat | null
  designs: DesignSummary[]
  items: Items
  design: Design | null
  version: number
  past: Design[]
  future: Design[]
  saving: 'saved' | 'waiting' | 'saving' | 'failed' | 'conflict'
  view: View
  selection: Selection
  /** An option being tried in the selected spot while the pointer is over it. */
  trying: string | null
  /** The design with a piece being dragged, until it is dropped. */
  dragged: Design | null
  /** The spot under the pointer, or under the crosshair when walking. */
  pointingAt: string | null
  /** Whether the mouse is turning the view, when walking. */
  looking: boolean
  /** Set while choosing furniture: a new piece for a room, or another option for a spot. */
  adding: { room: string } | { spot: string } | null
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
  flat: null,
  designs: [],
  items: new Map(),
  design: null,
  version: 0,
  past: [],
  future: [],
  saving: 'saved',
  view: 'overview',
  selection: null,
  trying: null,
  dragged: null,
  pointingAt: null,
  looking: false,
  adding: null,
  focus: 0,
  walk: null,
  minutes: 10 * 60,
  comparison: null,
  notice: null,
}))

const { getState: get, setState: set } = useStore

const LAST = 'unflat:last-design'

export async function load() {
  try {
    const home = await api.home()
    const wanted = new URLSearchParams(location.search).get('design') ?? localStorage.getItem(LAST)
    const first = home.designs.find((d) => d.id === wanted) ?? home.designs[0]
    const flat = home.flats.find((f) => f.id === first?.flat)
    if (!first || !flat) throw new Error('There is no design to open. Import a flat first.')
    const { design, version } = await api.design(first.id)
    const items = new Map(home.items.map((i) => [i.id, i]))
    set({ status: 'ready', flat, items, design, version, designs: home.designs.filter((d) => d.flat === flat.id) })
  } catch (error) {
    set({ status: 'failed', failure: (error as Error).message })
  }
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

/** Loads the newest saved version, dropping the changes that could not be saved. */
export async function reload() {
  const id = get().design!.id
  const { design, version } = await api.design(id)
  show(design, version)
}

/** The list of designs, with this one under its current name. */
const listed = ({ id, name }: Design) => get().designs.map((d) => (d.id === id ? { ...d, name } : d))

function show(design: Design, version: number) {
  localStorage.setItem(LAST, design.id)
  const { selection } = get()
  const kept = selection?.kind === 'room' || design.spots.some((s) => s.id === selection?.id)
  const designs = listed(design)
  set({ design, version, designs, past: [], future: [], saving: 'saved', trying: null, selection: kept ? selection : null })
}

// Editing

const HISTORY = 100
let lastMerge = { key: '', at: 0 }

/** Changes the open design. Quick changes with the same `merge` key undo together. */
export function edit(change: (design: Design) => Design, merge = '') {
  const { design, past } = get()
  if (!design) return
  const next = change(design)
  if (next === design) return
  const joins = merge !== '' && merge === lastMerge.key && Date.now() - lastMerge.at < 1200
  lastMerge = { key: merge, at: Date.now() }
  set({ design: next, past: joins ? past : [...past, design].slice(-HISTORY), future: [], trying: null })
  saveSoon()
}

function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const state = get()
  const target = state[from].at(-1)
  if (!target || !state.design) return
  const selection = state.selection
  const gone = selection?.kind === 'spot' && !target.spots.some((s) => s.id === selection.id)
  lastMerge = { key: '', at: 0 }
  set({
    design: target,
    designs: listed(target),
    [from]: state[from].slice(0, -1),
    [to]: [...state[to], state.design],
    selection: gone ? null : selection,
    trying: null,
  })
  saveSoon()
}
export const undo = () => travel('past', 'future')
export const redo = () => travel('future', 'past')

export function changeSpot(id: string, change: Partial<Spot>, merge = '') {
  edit((d) => ({ ...d, spots: d.spots.map((s) => (s.id === id ? { ...s, ...change } : s)) }), merge)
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
  const candidates = spot.candidates.includes(item) ? spot.candidates : [...spot.candidates, item]
  changeSpot(id, { selected: item, candidates })
}

export function dropCandidate(id: string, item: string) {
  const spot = get().design?.spots.find((s) => s.id === id)
  if (!spot || spot.candidates.length === 1) return
  const candidates = spot.candidates.filter((c) => c !== item)
  changeSpot(id, { candidates, selected: spot.selected === item ? candidates[0]! : spot.selected })
}

export function paint(id: string, part: string, finish: string) {
  const { design, items } = get()
  const spot = design?.spots.find((s) => s.id === id)
  if (!spot) return
  const own = { ...spot.finishes[spot.selected], [part]: finish }
  if (itemOf(spot, items)?.slots[part] === finish) delete own[part]
  changeSpot(id, { finishes: { ...spot.finishes, [spot.selected]: own } })
}

export function finishRoom(id: string, change: Partial<RoomFinish>) {
  edit((d) => ({ ...d, rooms: { ...d.rooms, [id]: { ...d.rooms[id]!, ...change } } }))
}

const freeId = (wanted: string, taken: Iterable<string>) => {
  const used = new Set(taken)
  let id = wanted
  for (let n = 2; used.has(id); n++) id = `${wanted}-${n}`
  return id
}

export function removeSpot(id: string) {
  const { design } = get()
  const spot = design?.spots.find((s) => s.id === id)
  if (!design || !spot) return
  const gone = new Set([id, ...standingOn(design, id).map((s) => s.id)])
  edit((d) => ({ ...d, spots: d.spots.filter((s) => !gone.has(s.id)) }))
  set({ selection: null, notice: { text: `Removed ${spot.name}`, undo } })
}

export function duplicateSpot(id: string) {
  const { design, items } = get()
  const spot = design?.spots.find((s) => s.id === id)
  const item = spot && itemOf(spot, items)
  if (!design || !spot || !item) return
  const copy: Spot = {
    ...spot,
    id: freeId(spot.id, design.spots.map((s) => s.id)),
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
  const outline = flat?.rooms.find((r) => r.id === room)?.polygon
  if (!design || !outline) return
  const kind = item.fits[0]!
  const id = freeId(kind, design.spots.map((s) => s.id))
  const spot: Spot = {
    id,
    name: item.name,
    kind,
    position: roomiest(outline),
    rotation: 0,
    elevation: item.mount === 'wall' ? Math.max(0, 1500 - Math.round(item.size[2] / 2)) : 0,
    candidates: [item.id],
    selected: item.id,
    hidden: false,
    finishes: {},
  }
  edit((d) => ({ ...d, spots: [...d.spots, spot] }))
  select({ kind: 'spot', id })
}

export async function addItem(input: NewItem) {
  const item = await api.addItem(input)
  set({ items: new Map([...get().items, [item.id, item]]) })
  return item
}

// Looking around

export function select(selection: Selection) {
  set({ selection, trying: null, adding: null })
}

export function selectedRoom() {
  const { selection, flat, design } = get()
  if (!flat || !design || !selection) return null
  if (selection.kind === 'room') return selection.id
  const spot = design.spots.find((s) => s.id === selection.id)
  return (spot && roomOf(flat, spot)?.id) ?? null
}

/** Points the camera at the selected room or piece, or at the whole flat. */
export const frame = () => set({ focus: get().focus + 1 })

export const setView = (view: View) => set({ view, comparison: null, pointingAt: null })

/** Starts walking in a room, or in the living room. The plan shows where you are, so the room's panel closes. */
export function walkIn(room: string | null) {
  const { flat, design, items } = get()
  if (!flat || !design) return
  set({ walk: standingPlace(flat, design, items, room), selection: null })
  setView('walk')
}

// Designs

let opening = 0

/** Opens a design, unless the open one has changes that cannot be saved. */
export async function openDesign(id: string) {
  const turn = ++opening
  if (get().design?.id === id) return
  const { design, version } = await api.design(id)
  await flush()
  if (turn === opening && get().saving === 'saved') show(design, version)
}

export async function duplicateDesign(name: string) {
  const { design } = get()
  if (!design) return
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'design'
  const copy: Design = { ...design, id: `${slug}-${Date.now().toString(36)}`, name }
  const { version } = await api.save(copy, 0)
  const { id, flat, summary } = copy
  set({ designs: [...get().designs, { id, flat, name, summary, version, updatedAt: new Date().toISOString() }] })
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
  await api.remove(id)
  const back = async () => {
    await api.restore(id)
    set({ designs: get().designs.toSpliced(designs.indexOf(gone), 0, gone) })
  }
  set({ designs: get().designs.filter((d) => d.id !== id), notice: { text: `Deleted ${gone.name}`, undo: back } })
}

/** The design as drawn: the saved one, with the option being tried in place. */
export function shown(state: Pick<State, 'design' | 'trying' | 'selection'>): Design | null {
  const { design, trying, selection } = state
  if (!design || !trying || selection?.kind !== 'spot') return design
  return { ...design, spots: design.spots.map((s) => (s.id === selection.id ? { ...s, selected: trying } : s)) }
}
