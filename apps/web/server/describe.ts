import { choicesFor } from '../src/model/finishes.ts'
import { onWall } from '../src/model/geometry.ts'
import { clearances, type Items, itemOf, problems, roomAt, roomOf } from '../src/model/layout.ts'
import type { Design, Flat, Item, Opening, Spot } from '../src/model/schema.ts'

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

export function describeDesign(design: Design, flat: Flat, items: Items, room?: string) {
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
      .map(({ id, name, kind, polygon }) => ({ id, name, kind, polygon, finishes: design.rooms[id] })),
    openings: flat.openings.map((o) => describeOpening(flat, o)).filter((o) => !room || o.rooms.includes(room)),
    spots: design.spots.map((s) => describeSpot(s, flat, design, items)).filter((s) => !room || s.room === room),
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
