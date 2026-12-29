import { z } from 'zod'
import { among, CEILINGS, choicesFor, DOORS, type Finish, FLOORS, WALLS } from './finishes.ts'
import { type Items, itemOf, normal, place, settle, standingOn } from './layout.ts'
import { Design, type Flat, type Item, type Point, RoomFinish, Spot } from './schema.ts'

// The app and the MCP server both change designs through here, so that they follow the same rules.

export function freeId(wanted: string, taken: Iterable<string>) {
  const used = new Set(taken)
  let id = wanted
  for (let n = 2; used.has(id); n++) id = `${wanted}-${n}`
  return id
}

export const changeSpot = (design: Design, id: string, change: (spot: Spot) => Spot): Design => ({
  ...design,
  spots: design.spots.map((s) => (s.id === id ? change(s) : s)),
})

export function offer(spot: Spot, item: string): Spot {
  return spot.candidates.includes(item) ? spot : { ...spot, candidates: [...spot.candidates, item] }
}

export const choose = (spot: Spot, item: string): Spot => ({ ...offer(spot, item), selected: item })

export function withdraw(spot: Spot, item: string): Spot {
  const candidates = spot.candidates.filter((c) => c !== item)
  if (candidates.length === 0) return spot
  return { ...spot, candidates, selected: spot.selected === item ? candidates[0]! : spot.selected }
}

export function paint(spot: Spot, items: Items, part: string, finish: string): Spot {
  const own = { ...spot.finishes[spot.selected], [part]: finish }
  if (itemOf(spot, items)?.slots[part] === finish) delete own[part]
  return { ...spot, finishes: { ...spot.finishes, [spot.selected]: own } }
}

/** Removes a spot, and everything standing on it. */
export function removeSpot(design: Design, id: string): Design {
  const gone = new Set([id, ...standingOn(design, id).map((s) => s.id)])
  return { ...design, spots: design.spots.filter((s) => !gone.has(s.id)) }
}

export function newSpot(design: Design, item: Item, position: Point, kind = item.fits[0]!): Spot {
  return {
    id: freeId(kind, design.spots.map((s) => s.id)),
    name: item.name,
    kind,
    position,
    rotation: 0,
    elevation: item.mount === 'wall' ? Math.max(0, 1500 - Math.round(item.size[2] / 2)) : 0,
    candidates: [item.id],
    selected: item.id,
    hidden: false,
    finishes: {},
  }
}

// Changes as data, for the MCP server

const { id: Id, position: Position, rotation: Rotation, elevation, hidden } = Spot.shape
const Elevation = elevation.unwrap().min(0)
export const Name = z.string().trim().min(1)

export const Change = z.discriminatedUnion('do', [
  z
    .strictObject({
      do: z.literal('add'),
      item: Id,
      position: Position,
      rotation: Rotation.optional(),
      elevation: Elevation.optional(),
      kind: z.string().optional().describe("One of the item's `fits`. The first one if left out."),
      name: Name.optional(),
      id: Id.optional().describe('A new ID, so that later changes in this list can refer to the piece.'),
      on: Id.optional().describe('The spot it stands on, such as the desk under a lamp.'),
      candidates: z.array(Id).optional().describe('Other items to offer in this spot.'),
    })
    .describe('Add a piece in a new spot.'),
  z.strictObject({ do: z.literal('remove'), spot: Id }).describe('Remove a spot and everything standing on it.'),
  z
    .strictObject({ do: z.literal('move'), spot: Id, position: Position.optional(), rotation: Rotation.optional() })
    .describe('Move or turn a spot, and everything standing on it.'),
  z
    .strictObject({
      do: z.literal('set'),
      spot: Id,
      name: Name.optional(),
      hidden: hidden.unwrap().optional(),
      elevation: Elevation.optional().describe('Height above the floor. Has no effect on a piece that stands on another.'),
      on: Id.nullable().optional().describe('The spot it stands on, or null for none. This does not move it across the plan.'),
    })
    .describe("Change a spot's name, visibility, height or what it stands on."),
  z.strictObject({ do: z.literal('offer'), spot: Id, item: Id }).describe('Add a candidate without choosing it.'),
  z.strictObject({ do: z.literal('withdraw'), spot: Id, item: Id }).describe('Take a candidate away.'),
  z.strictObject({ do: z.literal('choose'), spot: Id, item: Id }).describe('Show this item in the spot. It becomes a candidate if it is not one.'),
  z.strictObject({ do: z.literal('paint'), spot: Id, part: z.string(), finish: z.string() }).describe('Change the finish of one part of the chosen item.'),
  z
    .strictObject({ do: z.literal('room'), room: Id, floor: z.string().optional(), walls: z.string().optional(), ceiling: z.string().optional() })
    .describe("Change a room's finishes."),
  z
    .strictObject({ do: z.literal('design'), name: Name.optional(), summary: z.string().optional(), doors: z.string().optional() })
    .describe("Change the design's name, its one-line summary, or the finish of every door."),
])
export type Change = z.infer<typeof Change>

function allowed(finish: string, choices: Finish[], where: string) {
  if (!among(choices, finish))
    throw new Error(`${finish} is not a finish for ${where}. Use one of these, or one in another colour, such as ${choices[0]!.id}#7a4e33: ${choices.map((f) => f.id).join(', ')}`)
}

/** Applies every change in order, or throws and applies none. */
export function applyChanges(design: Design, flat: Flat, items: Items, changes: Change[]): Design {
  return changes.reduce((before, change, i) => {
    try {
      return apply(before, flat, items, change)
    } catch (error) {
      throw new Error(`Nothing was changed. Change ${i + 1} (${change.do}): ${(error as Error).message}`)
    }
  }, design)
}

function apply(design: Design, flat: Flat, items: Items, change: Change): Design {
  const spotCalled = (id: string) => {
    const spot = design.spots.find((s) => s.id === id)
    if (!spot) throw new Error(`There is no spot called ${id}`)
    return spot
  }
  const itemFor = (id: string, kind: string) => {
    const item = items.get(id)
    if (!item) throw new Error(`There is no furniture called ${id}`)
    if (!item.fits.includes(kind)) throw new Error(`${id} does not fit a ${kind} spot. It fits: ${item.fits.join(', ')}`)
    return item
  }
  /** Exactly where asked, except that a wall piece hangs on the nearest wall and faces away from it. */
  const at = (spot: Spot, [x, y]: Point): Pick<Spot, 'position' | 'rotation'> =>
    itemOf(spot, items)?.mount === 'wall'
      ? settle(spot, [x, y], flat, design, items)
      : { position: [Math.round(x), Math.round(y)], rotation: normal(spot.rotation) }

  switch (change.do) {
    case 'add': {
      const kind = change.kind ?? items.get(change.item)?.fits[0] ?? ''
      const item = itemFor(change.item, kind)
      for (const other of change.candidates ?? []) itemFor(other, kind)
      if (design.spots.some((s) => s.id === change.id)) throw new Error(`There is already a spot called ${change.id}`)
      if (change.on) spotCalled(change.on)
      const plain = newSpot(design, item, change.position, kind)
      const spot: Spot = {
        ...plain,
        id: change.id ?? plain.id,
        name: change.name ?? plain.name,
        rotation: change.rotation ?? 0,
        elevation: change.elevation ?? plain.elevation,
        candidates: [...new Set([item.id, ...(change.candidates ?? [])])],
        ...(change.on && { on: change.on }),
      }
      return { ...design, spots: [...design.spots, { ...spot, ...at(spot, change.position) }] }
    }
    case 'remove':
      return removeSpot(design, spotCalled(change.spot).id)
    case 'move': {
      const spot = spotCalled(change.spot)
      const turned = { ...spot, rotation: normal(change.rotation ?? spot.rotation) }
      return place(design, spot.id, change.position ? at(turned, change.position) : { position: spot.position, rotation: turned.rotation })
    }
    case 'set': {
      const { do: _, spot: id, on, ...rest } = change
      const spot = { ...spotCalled(id), ...rest }
      if (on === null) delete spot.on
      if (on) {
        spotCalled(on)
        if (on === id || standingOn(design, id).some((s) => s.id === on)) throw new Error(`${on} already stands on ${id}`)
        spot.on = on
      }
      return changeSpot(design, id, () => spot)
    }
    case 'offer':
    case 'choose': {
      const spot = spotCalled(change.spot)
      itemFor(change.item, spot.kind)
      return changeSpot(design, spot.id, (s) => (change.do === 'offer' ? offer(s, change.item) : choose(s, change.item)))
    }
    case 'withdraw': {
      const spot = spotCalled(change.spot)
      if (!spot.candidates.includes(change.item)) throw new Error(`${change.item} is not a candidate there`)
      if (spot.candidates.length === 1) throw new Error('A spot needs at least one candidate. Remove the spot instead.')
      return changeSpot(design, spot.id, (s) => withdraw(s, change.item))
    }
    case 'paint': {
      const spot = spotCalled(change.spot)
      const slots = itemOf(spot, items)?.slots ?? {}
      const own = slots[change.part]
      if (!own) throw new Error(`${spot.selected} has no part called ${change.part}. It has: ${Object.keys(slots).join(', ')}`)
      const choices = choicesFor(own)
      if (choices.length === 0) throw new Error(`The ${change.part} of ${spot.selected} cannot be painted`)
      allowed(change.finish, choices, `the ${change.part} of ${spot.selected}`)
      return changeSpot(design, spot.id, (s) => paint(s, items, change.part, change.finish))
    }
    case 'room': {
      const { do: _, room, ...rest } = change
      if (!flat.rooms.some((r) => r.id === room)) throw new Error(`There is no room called ${room}`)
      if (rest.floor !== undefined) allowed(rest.floor, FLOORS, 'a floor')
      if (rest.walls !== undefined) allowed(rest.walls, WALLS, 'walls')
      if (rest.ceiling !== undefined) allowed(rest.ceiling, CEILINGS, 'a ceiling')
      const finish = RoomFinish.safeParse({ ...design.rooms[room], ...rest })
      if (!finish.success) throw new Error(`${room} has no finishes yet, so give its floor, walls and ceiling together`)
      return { ...design, rooms: { ...design.rooms, [room]: finish.data } }
    }
    case 'design': {
      const { do: _, ...rest } = change
      if (rest.doors !== undefined) allowed(rest.doors, DOORS, 'doors')
      return { ...design, ...rest }
    }
  }
}
