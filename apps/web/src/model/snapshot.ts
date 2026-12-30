import { z } from 'zod'
import { baseHeight, itemOf, type Items } from './layout.ts'
import {
  Design,
  type Fitting,
  Flat,
  Item,
  type Opening,
  type Room,
  type RoomFinish,
  type RoundedCorner,
  type Spot,
  type Wall,
} from './schema.ts'

/** All that a guest gets of a design: what is drawn, and the names of things. */
export const SharedCopy = z.object({ flat: Flat, design: Design, items: z.array(Item) })
export type SharedCopy = z.infer<typeof SharedCopy>

// Every field has to say whether it leaves the computer, so the typecheck fails when one is added
// without deciding that. A field that only turns up in the data stays behind too.

type Rules<T> = { [Field in keyof T]-?: (value: T[Field]) => T[Field] }

const send = <T>(value: T) => value
/** Withholds a field. The guest's page gets this instead. */
const blank =
  <T>(value: T) =>
  () =>
    value
const only =
  <T extends object>(rules: Rules<T>) =>
  (thing: T) =>
    Object.fromEntries(
      Object.entries<(value: never) => unknown>(rules).map(([field, rule]) => [field, rule(thing[field as keyof T] as never)]),
    ) as T
const each =
  <T>(rule: (value: T) => T) =>
  (list: T[]) =>
    list.map(rule)

const wall = only<Wall>({
  id: send,
  start: send,
  end: send,
  thickness: send,
  structural: send,
  height: send,
  bend: send,
  mitre: send,
})
const opening = only<Opening>({
  id: send,
  wall: send,
  kind: send,
  at: send,
  width: send,
  height: send,
  sill: send,
  hinge: send,
  swing: send,
  glass: send,
})
const fitting = only<Fitting>({ id: send, wall: send, side: send, kind: send, gangs: send, at: send, height: send })
const room = only<Room>({ id: send, name: send, kind: send, polygon: send })

const flatRules = only<Flat>({
  // The owner chose these, and they can hold an address.
  id: blank('flat'),
  name: blank('Flat'),
  subtitle: blank(''),
  notes: blank([]),
  owner: blank('local'),
  ceilingHeight: send,
  site: only<Flat['site']>({
    // Whole degrees are close enough for the sun.
    latitude: Math.round,
    longitude: Math.round,
    planUpBearing: send,
    floorAbove: blank(0),
  }),
  walls: each(wall),
  openings: each(opening),
  fittings: each(fitting),
  rooms: each(room),
})

const finish = only<RoomFinish>({ floor: send, walls: send, ceiling: send })
const corner = only<RoundedCorner>({ room: send, at: send, radius: send })
const spot = only<Spot>({
  id: send,
  name: send,
  kind: send,
  position: send,
  rotation: send,
  elevation: send,
  on: send,
  candidates: send,
  selected: send,
  hidden: send,
  finishes: send,
})

const designRules = only<Design>({
  id: blank('design'),
  owner: blank('local'),
  flat: blank('flat'),
  name: send,
  summary: send,
  rooms: (rooms) => Object.fromEntries(Object.entries(rooms).map(([id, value]) => [id, finish(value)])),
  coves: send,
  bends: send,
  corners: each(corner),
  doors: send,
  spots: each(spot),
})

const itemRules = only<Item>({
  id: send,
  owner: blank('local'),
  name: send,
  category: send,
  size: send,
  fits: send,
  mount: send,
  surface: send,
  light: send,
  slots: send,
  placeholder: send,
  note: blank(''),
  link: blank(undefined),
  price: blank(undefined),
  file: blank(undefined),
})

/** What leaves the computer when a design is shared. Hidden pieces and the options that were not chosen stay behind. */
export function snapshot(flat: Flat, design: Design, items: Items): SharedCopy {
  const spots = design.spots
    .filter((s) => !s.hidden && itemOf(s, items))
    .map((s) => ({
      ...s,
      // What it stands on may be hidden.
      elevation: baseHeight(s, design, items),
      on: undefined,
      candidates: [s.selected],
      finishes: s.finishes[s.selected] ? { [s.selected]: s.finishes[s.selected]! } : {},
    }))
  const used = new Set(spots.map((s) => s.selected))
  return {
    flat: flatRules(flat),
    design: designRules({ ...design, spots }),
    items: [...used].map((id) => itemRules(items.get(id)!)),
  }
}
