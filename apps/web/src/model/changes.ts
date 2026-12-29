import { z } from 'zod'
import { largestCove } from './cove.ts'
import { among, CEILINGS, choicesFor, DOORS, type Finish, FLOORS, WALLS } from './finishes.ts'
import { onWall, toWall } from './geometry.ts'
import { againstWall, hungOn, type Items, itemOf, normal, place, settle, standingOn } from './layout.ts'
import { type Design, type Flat, type Item, type Point, RoomFinish, Spot, type Wall } from './schema.ts'
import { bendable, carried, cornerKey, shaped, shapeOf } from './shaped.ts'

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
    id: freeId(
      kind,
      design.spots.map((s) => s.id),
    ),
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

/** Gives a design other curves, or says why the flat cannot have the one called `key`. What hangs on a wall moves with it. */
function reshape(design: Design, curves: Partial<Pick<Design, 'bends' | 'corners'>>, imported: Flat, items: Items, key: string): Design {
  const next = { ...design, ...curves }
  const [before, after] = [shapeOf(imported, design), shapeOf(imported, next)]
  const refused = after.refused.get(key)
  if (refused) throw new Error(refused)
  if ([...after.refused.keys()].some((other) => !before.refused.has(other))) throw new Error('It would get in the way of another curve')

  const shape = (wall: Wall) => JSON.stringify([wall.start, wall.end, wall.bend])
  return design.spots.reduce((d, spot) => {
    const item = itemOf(spot, items)
    const hung = item?.mount === 'wall' && !spot.on ? hungOn(spot, item, before.flat) : undefined
    if (!item || !hung) return d
    const wall = after.flat.walls.find((w) => w.id === hung.wall.id)
    if (wall && shape(wall) === shape(hung.wall)) return d
    const middle = onWall(hung.wall, toWall(hung.wall, spot.position)[0], 0)
    const to = wall
      ? againstWall(item, carried(imported, middle, wall), after.flat, { wall, side: hung.side })
      : againstWall(item, spot.position, after.flat)
    return to ? place(d, spot.id, to) : d
  }, next)
}

// Changes as data, for the MCP server and for the changes that a flat may not allow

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
  z
    .strictObject({ do: z.literal('choose'), spot: Id, item: Id })
    .describe('Show this item in the spot. It becomes a candidate if it is not one.'),
  z
    .strictObject({ do: z.literal('paint'), spot: Id, part: z.string(), finish: z.string() })
    .describe('Change the finish of one part of the chosen item.'),
  z
    .strictObject({
      do: z.literal('room'),
      room: Id,
      floor: z.string().optional(),
      walls: z.string().optional(),
      ceiling: z.string().optional(),
      cove: z
        .number()
        .min(0)
        .optional()
        .describe('The radius of the curve between the walls and the ceiling, in the finish of the ceiling. 0 for none.'),
    })
    .describe("Change a room's finishes or its cove."),
  z
    .strictObject({ do: z.literal('bend'), wall: Id, into: Id, by: z.number().min(0) })
    .describe(
      'Bend a wall into an arc whose middle is `by` mm into the room `into`, which is on one side of it. 0 makes it straight again. Pieces that hang on it move with it.',
    ),
  z
    .strictObject({ do: z.literal('corner'), room: Id, at: Position, radius: z.number().min(0) })
    .describe('Round an outside corner of a room. 0 makes it square again.'),
  z
    .strictObject({ do: z.literal('design'), name: Name.optional(), summary: z.string().optional(), doors: z.string().optional() })
    .describe("Change the design's name, its one-line summary, or the finish of every door."),
])
export type Change = z.infer<typeof Change>

function allowed(finish: string, choices: Finish[], where: string) {
  if (!among(choices, finish))
    throw new Error(
      `${finish} is not a finish for ${where}. Use one of these, or one in another colour, such as ${choices[0]!.id}#7a4e33: ${choices.map((f) => f.id).join(', ')}`,
    )
}

/** Applies every change in order, or throws and applies none. */
export function applyChanges(design: Design, imported: Flat, items: Items, changes: Change[]): Design {
  return changes.reduce((before, change, i) => {
    try {
      return apply(before, imported, items, change)
    } catch (error) {
      throw new Error(`Nothing was changed. Change ${i + 1} (${change.do}): ${(error as Error).message}`, { cause: error })
    }
  }, design)
}

export function apply(design: Design, imported: Flat, items: Items, change: Change): Design {
  const flat = shaped(imported, design)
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
      const { do: _, room: id, cove, ...rest } = change
      const room = flat.rooms.find((r) => r.id === id)
      if (!room) throw new Error(`There is no room called ${id}`)
      if (rest.floor !== undefined) allowed(rest.floor, FLOORS, 'a floor')
      if (rest.walls !== undefined) allowed(rest.walls, WALLS, 'walls')
      if (rest.ceiling !== undefined) allowed(rest.ceiling, CEILINGS, 'a ceiling')
      const next = { ...design }
      if (Object.keys(rest).length > 0) {
        const finish = RoomFinish.safeParse({ ...design.rooms[id], ...rest })
        if (!finish.success) throw new Error(`${id} has no finishes yet, so give its floor, walls and ceiling together`)
        next.rooms = { ...design.rooms, [id]: finish.data }
      }
      if (cove !== undefined) {
        const most = room.kind === 'ledge' ? 0 : largestCove(flat, room)
        if (cove > most) throw new Error(most > 0 ? `A cove in this room can be up to ${most} mm` : 'This room cannot have a cove')
        const { [id]: _, ...others } = design.coves
        next.coves = cove > 0 ? { ...others, [id]: cove } : others
      }
      return next
    }
    case 'bend': {
      const { wall: id, into, by } = change
      const wall = bendable(imported, id)
      if (typeof wall === 'string') throw new Error(wall)
      if (!wall.rooms.includes(into)) throw new Error(`${id} is not a wall of ${into}. It is between ${wall.rooms.join(' and ')}`)
      const { [id]: _, ...others } = design.bends
      const bends = by > 0 ? { ...others, [id]: into === wall.rooms[0] ? by : -by } : others
      return reshape(design, { bends }, imported, items, id)
    }
    case 'corner': {
      const { room, at, radius } = change
      const key = cornerKey(change)
      const same = (c: Design['corners'][number]) => cornerKey(c) === key
      const others = design.corners.filter((c) => !same(c))
      const now = { room, at, radius }
      const corners = radius === 0 ? others : design.corners.some(same) ? design.corners.map((c) => (same(c) ? now : c)) : [...others, now]
      return reshape(design, { corners }, imported, items, key)
    }
    case 'design': {
      const { do: _, ...rest } = change
      if (rest.doors !== undefined) allowed(rest.doors, DOORS, 'doors')
      return { ...design, ...rest }
    }
  }
}
