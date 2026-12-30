import { coveProblems } from '../src/model/cove.ts'
import { pinOf } from '../src/model/comments.ts'
import { choicesFor } from '../src/model/finishes.ts'
import { displaced, fittingRoom, pointOf } from '../src/model/fittings.ts'
import { onWall, wallAxes } from '../src/model/geometry.ts'
import { clearances, type Items, itemOf, problems, roomAt, roomOf } from '../src/model/layout.ts'
import {
  type Comment,
  type Design,
  type Fitting,
  type Flat,
  guestOf,
  type Item,
  type Opening,
  type Room,
  type Spot,
  type Wall,
} from '../src/model/schema.ts'
import { bendable, cornerKey, roundable, shaped, shapeOf } from '../src/model/shaped.ts'

// What Claude reads. Fields that are not set are left out to keep replies short.

const parts = (item: Item) => Object.entries(item.slots).filter(([, finish]) => choicesFor(finish).length > 0)

export function describeSpot(spot: Spot, flat: Flat, design: Design, items: Items) {
  const item = itemOf(spot, items)
  const finishes = spot.finishes[spot.selected]
  return {
    id: spot.id,
    name: spot.name,
    kind: spot.kind,
    room: roomOf(flat, spot)?.id ?? null,
    position: spot.position,
    rotation: spot.rotation,
    on: spot.on,
    elevation: spot.on ? undefined : spot.elevation || undefined,
    hidden: spot.hidden || undefined,
    item: spot.selected,
    size: item?.size ?? 'This item is not in the library',
    candidates: spot.candidates,
    finishes: item && Object.fromEntries(parts(item).map(([part, finish]) => [part, finishes?.[part] ?? finish])),
    problems: problems(spot, flat, design, items).map((p) => p.text),
    clear: Object.fromEntries(clearances(spot, flat, design, items).map((c) => [c.side, Math.round(c.distance)])),
  }
}

function describeOpening(flat: Flat, o: Opening) {
  const wall = flat.walls.find((w) => w.id === o.wall)!
  const beside = (side: 1 | -1) => roomAt(flat, onWall(wall, o.at, side * (wall.thickness / 2 + 60)))?.id
  const end = (along: number) => onWall(wall, o.at + along, 0).map(Math.round)
  return {
    kind: o.kind,
    from: end(-o.width / 2),
    to: end(o.width / 2),
    sill: o.sill,
    height: o.height,
    rooms: [beside(1), beside(-1)].filter((r) => r !== undefined),
    opensInto: o.swing && beside(o.swing === 'a' ? 1 : -1),
  }
}

const describeFitting = (flat: Flat, f: Fitting) => ({
  id: f.id,
  kind: f.kind,
  gangs: f.gangs,
  room: fittingRoom(flat, f)?.id,
  wall: f.wall,
  position: pointOf(flat, f).map(Math.round),
  height: f.height,
})

/** The sockets and switches, or nothing if the flat has none recorded: an empty list would say that a room has none. */
function describeFittings(imported: Flat, flat: Flat, room?: string) {
  if (imported.fittings.length === 0) return undefined
  const gone = displaced(imported, flat).map((f) => ({ ...describeFitting(imported, f), gone: true }))
  return [...flat.fittings.map((f) => describeFitting(flat, f)), ...gone].filter((f) => !room || f.room === room)
}

/** Walls and corners are given as imported, because that is how a change names them. */
function describeWall(wall: Wall, imported: Flat, design: Design) {
  const found = bendable(imported, wall.id)
  const { length } = wallAxes(wall)
  const beside = [1, -1].flatMap((side) =>
    [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => roomAt(imported, onWall(wall, t * length, side * (wall.thickness / 2 + 60)))?.id),
  )
  const by = design.bends[wall.id]
  return {
    id: wall.id,
    from: wall.start,
    to: wall.end,
    rooms: [...new Set(beside)].filter((r) => r !== undefined),
    ...(typeof found === 'string'
      ? { staysStraight: found }
      : {
          most: found.most,
          bend: by && { into: found.rooms[by > 0 ? 0 : 1], by: Math.abs(by) },
          problem: shapeOf(imported, design).refused.get(wall.id),
        }),
  }
}

function describeCorners(room: Room, imported: Flat, design: Design) {
  return roundable(imported, room.id).map(({ at, behind, least }) => {
    const key = cornerKey({ room: room.id, at })
    const radius = design.corners.find((c) => cornerKey(c) === key)?.radius
    return { room: room.id, at, behind, least, radius, problem: shapeOf(imported, design).refused.get(key) }
  })
}

const coves = (room: Room, flat: Flat, design: Design) => {
  const found = coveProblems(flat, design, room)
  return { cove: design.coves[room.id], coveProblems: found.length > 0 ? found : undefined }
}

export function describeDesign(design: Design, imported: Flat, items: Items, room?: string) {
  const flat = shaped(imported, design)
  if (room && !flat.rooms.some((r) => r.id === room))
    throw new Error(`There is no room called ${room}. The rooms are: ${flat.rooms.map((r) => r.id).join(', ')}`)
  return {
    id: design.id,
    name: design.name,
    summary: design.summary,
    ceilingHeight: flat.ceilingHeight,
    planUpBearing: flat.site.planUpBearing,
    doors: design.doors,
    rooms: flat.rooms
      .filter((r) => !room || r.id === room)
      .map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        polygon: r.polygon.map((p) => p.map(Math.round)),
        finishes: design.rooms[r.id],
        ...coves(r, flat, design),
      })),
    walls: imported.walls.map((w) => describeWall(w, imported, design)).filter((w) => !room || w.rooms.includes(room)),
    corners: imported.rooms.filter((r) => !room || r.id === room).flatMap((r) => describeCorners(r, imported, design)),
    openings: flat.openings.map((o) => describeOpening(flat, o)).filter((o) => !room || o.rooms.includes(room)),
    fittings: describeFittings(imported, flat, room),
    spots: design.spots.map((s) => describeSpot(s, flat, design, items)).filter((s) => !room || s.room === room),
  }
}

/** What an edit did, including to pieces and coves that it did not name: a wall that bends can run into a sofa. */
export function describeEdit(before: Design, after: Design, imported: Flat, items: Items) {
  const [was, now] = [shaped(imported, before), shaped(imported, after)]
  const old = new Map(before.spots.map((s) => [s.id, s]))
  const kept = new Set(after.spots.map((s) => s.id))
  const texts = (spot: Spot, flat: Flat, design: Design) =>
    problems(spot, flat, design, items)
      .map((p) => p.text)
      .join()
  const covers = (room: string, flat: Flat, design: Design) =>
    coveProblems(
      flat,
      design,
      flat.rooms.find((r) => r.id === room)!,
    )
  return {
    changed: after.spots
      .filter((s) => old.get(s.id) !== s || texts(s, now, after) !== texts(s, was, before))
      .map((s) => describeSpot(s, now, after, items)),
    removed: before.spots.filter((s) => !kept.has(s.id)).map((s) => s.id),
    displacedFittings: displaced(was, now).map((f) => f.id),
    coveProblems: now.rooms
      .map(({ id }) => ({ room: id, problems: covers(id, now, after) }))
      .filter((r) => r.problems.length > 0 && r.problems.join() !== covers(r.room, was, before).join()),
  }
}

/** `picture` is the file with the view that the user saw. */
export function describeComment(comment: Comment, design: Design, imported: Flat, items: Items, picture: string) {
  const { id, number, text, state, replies, on, from } = comment
  const flat = shaped(imported, design)
  const { point, room, gone } = pinOf(comment, flat, design, items)
  const spot = on.kind === 'spot' && design.spots.find((s) => s.id === on.spot)
  const opening = on.kind === 'opening' && flat.openings.find((o) => o.id === on.opening)
  return {
    id,
    number,
    // Without the name, which would only find its way into something public.
    byGuest: guestOf(comment) !== undefined || undefined,
    text,
    state,
    replies,
    on: on.kind,
    ...(on.kind === 'spot' && {
      spot: on.spot,
      part: on.part,
      item: on.item,
      itemNow: spot && spot.selected !== on.item ? spot.selected : undefined,
    }),
    ...(on.kind === 'wall' && { wall: on.wall }),
    ...(opening && { opening: describeOpening(flat, opening) }),
    gone: gone || undefined,
    room,
    point: point.map(Math.round),
    seenFrom: from,
    picture,
  }
}

export const describeItem = (item: Item) => ({
  id: item.id,
  name: item.name,
  category: item.category,
  size: item.size,
  fits: item.fits,
  mount: item.mount,
  parts: Object.fromEntries(parts(item)),
  price: item.price,
  link: item.link,
  placeholder: item.placeholder,
})
