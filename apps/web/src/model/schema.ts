import { z } from 'zod'
import { choicesFor } from './finishes.ts'

// Lengths are millimetres and angles are degrees. Plan x runs right and plan y runs down the page.

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/)
const Point = z.tuple([z.number(), z.number()])
export type Point = z.infer<typeof Point>

export const Wall = z.object({
  id: Id,
  start: Point,
  end: Point,
  thickness: z.number().positive(),
  /** Reinforced concrete: it cannot be hacked. */
  structural: z.boolean().default(false),
  /** Absent means it reaches the ceiling. */
  height: z.number().positive().optional(),
})
/** A wall as drawn. Imported walls are straight: a design bends them, and `shaped` works out the result. */
export type Wall = z.infer<typeof Wall> & {
  /** How far the middle is off the straight line between the ends, in an arc. Positive is towards side `a`. */
  bend?: number
  /** Where it meets the next wall at a mitred corner: the corners of its end on sides `a` and `b`. */
  mitre?: { start?: [Point, Point]; end?: [Point, Point] }
}

export const Opening = z.object({
  id: Id,
  wall: Id,
  kind: z.enum(['door', 'entrance-door', 'shelter-door', 'folding-door', 'window', 'gap']),
  /** Distance from the wall's start to the middle of the opening. */
  at: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  sill: z.number().min(0),
  hinge: z.enum(['start', 'end']).optional(),
  /** The side it opens towards: `a` is left of the wall's direction on the plan, `b` is right. */
  swing: z.enum(['a', 'b']).optional(),
  glass: z.boolean().optional(),
})
export type Opening = z.infer<typeof Opening>

/** A power socket or a light switch, where it really is. A flat without any has none recorded, so nothing may be shown for it. */
export const Fitting = z.object({
  id: Id,
  wall: Id,
  /** The side of the wall it is on: `a` is left of the wall's direction on the plan, `b` is right. */
  side: z.enum(['a', 'b']),
  kind: z.enum(['socket', 'switch']),
  /** How many sockets or switches share the plate. */
  gangs: z.number().int().min(1).max(4).default(1),
  /** Distance from the wall's start to the middle of the plate. */
  at: z.number(),
  /** Height of the middle of the plate above the floor. */
  height: z.number().min(0),
})
export type Fitting = z.infer<typeof Fitting>

export const Room = z.object({
  id: Id,
  name: z.string().min(1),
  kind: z.enum(['living', 'kitchen', 'yard', 'shelter', 'bathroom', 'bedroom', 'ledge']),
  /** Clear outline between finished wall faces. */
  polygon: z.array(Point).min(3),
})
export type Room = z.infer<typeof Room>

export const Flat = z.object({
  id: Id,
  owner: z.string().default('local'),
  name: z.string().min(1),
  subtitle: z.string().default(''),
  ceilingHeight: z.number().positive(),
  site: z.object({
    latitude: z.number(),
    longitude: z.number(),
    /** Compass bearing of the top of the plan. */
    planUpBearing: z.number(),
    /** Height of the floor above the ground outside. */
    floorAbove: z.number().min(0),
  }),
  walls: z.array(Wall).min(1),
  openings: z.array(Opening),
  fittings: z.array(Fitting).default([]),
  rooms: z.array(Room).min(1),
  /** How it was measured, and what was assumed. */
  notes: z.array(z.string()).default([]),
})
export type Flat = Omit<z.infer<typeof Flat>, 'walls'> & { walls: Wall[] }

export const Item = z.object({
  id: Id,
  owner: z.string().default('local'),
  name: z.string(),
  category: z.string(),
  /** Locked width, depth and height. */
  size: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
  fits: z.array(z.string()).min(1),
  mount: z.enum(['floor', 'wall', 'ceiling']),
  surface: z.number().nullable().default(null),
  light: z.tuple([z.number(), z.number(), z.number()]).nullable().default(null),
  note: z.string().default(''),
  /** Paintable parts and the finish each one comes with. */
  slots: z.record(z.string(), z.string()),
  /** Where it is sold, and for how much. */
  link: z.url({ protocol: /^https?$/ }).optional(),
  price: z.number().min(0).optional(),
  /** A plain box of the right size, standing in until the piece is modelled. */
  placeholder: z.boolean().optional(),
  /** The name of its model files on Cloudflare, made from their contents. Only in a shared copy. */
  file: z.string().optional(),
})
export type Item = z.infer<typeof Item>

/** What the app asks for when adding a piece by its size. The server fills in the rest. */
export const NewItem = Item.pick({ name: true, category: true, size: true, fits: true, link: true, price: true }).extend({
  name: z.string().trim().min(1, 'Give it a name'),
  size: z.tuple([z.number().min(10).max(10_000), z.number().min(10).max(10_000), z.number().min(10).max(4000)]),
  // The first of these becomes the ID of its spot.
  fits: z.array(Id).min(1),
  finish: z.string().refine((finish) => choicesFor(finish).length > 0, 'Not a finish that furniture can have'),
})
export type NewItem = z.infer<typeof NewItem>

export const Spot = z.object({
  id: Id,
  name: z.string().min(1),
  /** What may stand here, such as "sofa". Items list the kinds they fit. */
  kind: z.string(),
  /** Middle of the footprint. Wall-mounted items use the middle of their back edge. */
  position: Point,
  /** Clockwise on the plan. At 0 the item faces down the page. */
  rotation: z.number(),
  /** Height of the item's base above the floor. Ceiling items ignore it, and so do items on another. */
  elevation: z.number().default(0),
  /** The spot it stands on. It moves with that spot, and its height follows the item chosen there. */
  on: Id.optional(),
  candidates: z.array(Id).min(1),
  selected: Id,
  hidden: z.boolean().default(false),
  /** Finish changes by item, then by part. Kept by item so swapping back restores them. */
  finishes: z.record(Id, z.record(z.string(), z.string())).default({}),
})
export type Spot = z.infer<typeof Spot>

export const RoomFinish = z.object({
  floor: z.string(),
  walls: z.string(),
  ceiling: z.string(),
})
export type RoomFinish = z.infer<typeof RoomFinish>

export const RoundedCorner = z.object({
  /** The room that looks at the outside of the corner. */
  room: Id,
  /** The corner of that room's outline, as imported. */
  at: Point,
  radius: z.number().positive(),
})
export type RoundedCorner = z.infer<typeof RoundedCorner>

export const Design = z.object({
  id: Id,
  owner: z.string().default('local'),
  flat: Id,
  name: z.string().min(1),
  summary: z.string().default(''),
  rooms: z.record(Id, RoomFinish),
  /** The radius of the curve between the walls and the ceiling, by room. */
  coves: z.record(Id, z.number().positive()).default({}),
  /** How far the middle of a wall is moved to bend it, by wall. Positive is towards its side `a`. */
  bends: z.record(Id, z.number()).default({}),
  corners: z.array(RoundedCorner).default([]),
  doors: z.string(),
  spots: z.array(Spot),
})
export type Design = z.infer<typeof Design>

/** Across and down the plan, then height above the floor. */
const Place = z.tuple([z.number(), z.number(), z.number()])
export type Place = z.infer<typeof Place>

/** What a comment is pinned to. A pin on a piece or a wall moves with it. */
export const Pinned = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('spot'),
    spot: Id,
    /** The item that was there, because the comment is about that one. */
    item: Id,
    part: z.string().optional(),
    /** From the spot's position and the item's base, along the item's own sides. */
    offset: Place,
  }),
  // Not an `Id`: the arc of a rounded corner has a longer name. The side is kept, because a wall can bend past the pin.
  z.object({ kind: z.literal('wall'), wall: z.string(), side: z.enum(['a', 'b']) }),
  z.object({ kind: z.literal('opening'), opening: Id }),
  z.object({ kind: z.literal('floor') }),
  z.object({ kind: z.literal('ceiling') }),
])
export type Pinned = z.infer<typeof Pinned>

export const CommentText = z.string().trim().min(1, 'Write something first').max(4000)

export const Comment = z.object({
  id: Id,
  /** `guest:` and a name for a comment from a guest. */
  author: z.string().default('local'),
  design: Id,
  /** 1, 2, 3 in its design, so that the user can say "do comment 3". */
  number: z.number().int().positive(),
  text: CommentText,
  on: Pinned,
  room: Id.nullable(),
  /** Where the pin was put, and where the user looked from. */
  point: Place,
  from: Place,
  /** Claude marks a comment done. Only the user resolves it. */
  state: z.enum(['open', 'done', 'resolved']),
  /** `guest` is the guest who wrote the comment, because nobody else can reply on it. */
  replies: z.array(z.object({ by: z.enum(['user', 'claude', 'guest']), text: CommentText, at: z.string() })),
  createdAt: z.string(),
})
export type Comment = z.infer<typeof Comment>
export type Reply = Comment['replies'][number]

/** The name of the guest who wrote a comment, if a guest did. */
export const guestOf = ({ author }: Pick<Comment, 'author'>) => author.match(/^guest:(.+)$/s)?.[1]

/** The file with a comment's picture. Safari cannot make a WebP, and guests use the browser they have. */
export const pictureOf = (comment: Pick<Comment, 'id' | 'author'>) => `${comment.id}.${guestOf(comment) ? 'jpg' : 'webp'}`

const Where = Comment.pick({ on: true, room: true, point: true, from: true })

/** What a guest wrote. It is a comment, or a reply on one, only after the owner approves it. */
export const Message = z
  .object({
    id: Id,
    design: Id,
    /** The guest's name. */
    guest: z.string().min(1),
    at: z.string(),
    text: CommentText,
    /** The comment that this is a reply on. */
    comment: Id.nullable(),
    /** Where a new comment is. */
    pin: Where.nullable(),
  })
  .refine(({ comment, pin }) => (comment === null) !== (pin === null), 'Either a reply or a new comment')
export type Message = z.infer<typeof Message>

/** What the app sends. The server fills in the rest. */
export const NewComment = Where.extend({
  text: CommentText,
  /** The view with the pin drawn on it, as a data URL. Every WebP file starts with these letters. */
  picture: z.string().startsWith('data:image/webp;base64,UklGR', 'Not a WebP picture'),
})
export type NewComment = z.infer<typeof NewComment>

/** What the user can do to a comment. */
export const CommentChange = z.union([
  z.strictObject({ text: CommentText }),
  z.strictObject({ reply: CommentText }),
  z.strictObject({ state: z.enum(['open', 'resolved']) }),
])
export type CommentChange = z.infer<typeof CommentChange>

export interface DesignSummary {
  id: string
  flat: string
  name: string
  summary: string
  version: number
  updatedAt: string
}
