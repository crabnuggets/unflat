/** Colours and materials for furniture and rooms. Furniture models name these as their defaults. */
export interface Finish {
  id: string
  name: string
  group: 'Wood' | 'Fabric' | 'Paint' | 'Stone and ceramic' | 'Worktop' | 'Metal' | 'Floor' | 'Wall' | 'Other'
  color: string
  roughness: number
  metalness?: number
  opacity?: number
  /** Folder in /textures holding color.webp, normal.webp and surface.webp. See packages/pipeline/textures.py. */
  texture?: string
  /** Width in metres that one copy of the texture covers. */
  tile?: number
  /** How strongly normal.webp shows. */
  relief?: number
  /** Metres between the top and the bottom of a deep pile. */
  deep?: number
}

const finish = (
  id: string,
  name: string,
  group: Finish['group'],
  color: string,
  roughness: number,
  rest: Partial<Finish> = {},
): Finish => ({ id, name, group, color, roughness, ...rest })

// Each texture is near white, so a finish's colour decides how light or warm it looks.
const OAK = { texture: 'oak', tile: 1, relief: 0.6 }
const LINEN = { texture: 'linen', tile: 0.6, relief: 1 }
const BOUCLE = { texture: 'boucle', tile: 0.34, relief: 0.9 }
const TERRY = { texture: 'terry', tile: 0.24, relief: 0.9 }
const WOOL = { texture: 'wool', tile: 0.64, relief: 1, deep: 0.006 }
const JUTE = { texture: 'jute', tile: 0.27, relief: 1 }
const PLASTER = { texture: 'plaster', tile: 3.2, relief: 0.35 }
const MARBLE = { texture: 'marble', tile: 2.4 }
const TERRAZZO = { texture: 'terrazzo', tile: 1.2 }
const PAINT = { texture: 'paint', tile: 1.8, relief: 1 }
const PAPER = { texture: 'paper', tile: 0.42, relief: 1 }
const PLANKS = { texture: 'planks', tile: 2.28, relief: 0.8 }
const TILE_600 = { texture: 'tile-600', tile: 1.2, relief: 0.4 }
const TILE_SQUARE = { texture: 'tile-square', tile: 0.8, relief: 0.5 }
const TILE_STACK = { texture: 'tile-stack', tile: 0.9, relief: 0.5 }

export const FINISHES: Finish[] = [
  finish('oak-light', 'Light oak', 'Wood', '#dcbf97', 0.48, OAK),
  finish('oak-white', 'White oak', 'Wood', '#e8dac2', 0.5, OAK),
  finish('ash-pale', 'Pale ash', 'Wood', '#ecdfc8', 0.48, OAK),
  finish('lacquer-white', 'White', 'Paint', '#f4f2ed', 0.45),
  finish('lacquer-warm', 'Warm white', 'Paint', '#e9e2d5', 0.5),
  finish('lacquer-sage', 'Sage', 'Paint', '#b4bbaa', 0.5),
  finish('linen-white', 'White linen', 'Fabric', '#f6f2ea', 0.95, LINEN),
  finish('linen-oatmeal', 'Oatmeal linen', 'Fabric', '#ebe2d2', 0.95, LINEN),
  finish('linen-stone', 'Stone linen', 'Fabric', '#c4bbad', 0.95, LINEN),
  finish('linen-sage', 'Sage linen', 'Fabric', '#b3baa4', 0.95, LINEN),
  finish('linen-clay', 'Clay linen', 'Fabric', '#cda58a', 0.95, LINEN),
  finish('boucle-cream', 'Cream bouclé', 'Fabric', '#f3ecdf', 1, BOUCLE),
  finish('terry-white', 'White terry', 'Fabric', '#f6f2ea', 1, TERRY),
  finish('wool-grey', 'Grey wool', 'Fabric', '#c8c5bf', 1, WOOL),
  finish('wool-cream', 'Cream wool', 'Fabric', '#f0e9da', 1, WOOL),
  finish('jute', 'Jute', 'Fabric', '#d6bd95', 1, JUTE),
  finish('papercord', 'Papercord', 'Fabric', '#e0cba6', 0.9, JUTE),
  finish('leather-tan', 'Tan leather', 'Fabric', '#b98a5e', 0.55),
  // Solid, because Pascal does not light see-through materials from inside the room.
  finish('sheer', 'White voile', 'Fabric', '#f8f5ee', 0.95),
  finish('plaster', 'Plaster', 'Stone and ceramic', '#ece6da', 0.95, PLASTER),
  finish('ceramic-white', 'White ceramic', 'Stone and ceramic', '#f3f1ec', 0.25),
  finish('ceramic-stone', 'Stoneware', 'Stone and ceramic', '#b7ab9a', 0.8),
  finish('stone-light', 'Light stone', 'Stone and ceramic', '#dcd6cb', 0.4, PLASTER),
  finish('marble', 'Marble', 'Worktop', '#f2f0ec', 0.25, MARBLE),
  finish('terrazzo', 'Terrazzo', 'Worktop', '#efebe4', 0.35, TERRAZZO),
  finish('steel', 'Stainless steel', 'Worktop', '#c4c5c4', 0.35, { metalness: 0.4, texture: 'steel', tile: 0.6 }),
  finish('metal-black', 'Black metal', 'Metal', '#2b2a28', 0.5, { metalness: 0.6 }),
  finish('metal-brushed', 'Brushed steel', 'Metal', '#c4c5c4', 0.35, { metalness: 0.4 }),
  finish('metal-white', 'White metal', 'Metal', '#efeeea', 0.45, { metalness: 0.1 }),
  finish('chrome', 'Chrome', 'Metal', '#d5d7d8', 0.12, { metalness: 1 }),
  finish('brass', 'Brass', 'Metal', '#b59a66', 0.35, { metalness: 1 }),
  finish('paper', 'Washi paper', 'Other', '#f7f1e3', 0.9, PAPER),
  finish('plastic-dark', 'Dark plastic', 'Other', '#35353a', 0.6),
  finish('screen', 'Screen', 'Other', '#0d0e10', 0.15),
  finish('glass', 'Clear glass', 'Other', '#dfe8e6', 0.05, { opacity: 0.25 }),
  finish('glass-frosted', 'Frosted glass', 'Other', '#eef1ef', 0.6, { opacity: 0.7 }),
  finish('mirror', 'Mirror', 'Other', '#e8ecec', 0.02, { metalness: 1 }),
  finish('leaf', 'Leaf', 'Other', '#7f8f63', 0.7),
  finish('bark', 'Bark', 'Other', '#8d7a63', 0.9),
  finish('soil', 'Soil', 'Other', '#5b4b3c', 1),
  finish('floor-oak', 'Light oak', 'Floor', '#e2c9a4', 0.14, PLANKS),
  finish('floor-oak-pale', 'Pale oak', 'Floor', '#ebdcc3', 0.15, PLANKS),
  finish('floor-oak-natural', 'Natural oak', 'Floor', '#d3b083', 0.14, PLANKS),
  finish('floor-herringbone', 'Oak herringbone', 'Floor', '#e2c9a4', 0.14, { texture: 'herringbone', tile: 3.4 }),
  finish('floor-tile-warm', 'Warm white tile', 'Floor', '#eae5db', 0.4, TILE_600),
  finish('floor-tile-stone', 'Stone grey tile', 'Floor', '#cfcac0', 0.55, TILE_600),
  finish('floor-cement', 'Microcement', 'Floor', '#d8d2c6', 0.7, PLASTER),
  finish('floor-tile-small', 'Small square tile', 'Floor', '#d9d2c5', 0.6, TILE_SQUARE),
  finish('floor-marble', 'Marble', 'Floor', '#f2f0ec', 0.25, MARBLE),
  finish('floor-terrazzo', 'Terrazzo', 'Floor', '#efebe4', 0.4, TERRAZZO),
  finish('wall-white', 'Soft white', 'Wall', '#f5f3ee', 0.95, PAINT),
  finish('wall-cream', 'Warm cream', 'Wall', '#efe8da', 0.95, PAINT),
  finish('wall-limewash', 'Limewash', 'Wall', '#eee7da', 0.95, PLASTER),
  finish('wall-limewash-clay', 'Clay limewash', 'Wall', '#dcc7b1', 0.95, PLASTER),
  finish('wall-sage', 'Pale sage', 'Wall', '#d5d9ca', 0.95, PAINT),
  finish('wall-greige', 'Greige', 'Wall', '#ddd6ca', 0.95, PAINT),
  finish('wall-tile-white', 'White stacked tile', 'Wall', '#f3f1ea', 0.3, TILE_STACK),
  finish('wall-tile-sand', 'Sand square tile', 'Wall', '#e3d9c8', 0.35, TILE_SQUARE),
  finish('wall-tile-large', 'Large stone tile', 'Wall', '#e2dcd0', 0.45, TILE_600),
  finish('wall-marble', 'Marble', 'Wall', '#f2f0ec', 0.25, MARBLE),
  finish('wall-terrazzo', 'Terrazzo', 'Wall', '#efebe4', 0.4, TERRAZZO),
  finish('wall-oak', 'Oak panelling', 'Wall', '#e3cba8', 0.65, OAK),
]

export const finishById = new Map(FINISHES.map((f) => [f.id, f]))

const RECOLOURED = /^(.+)(#[0-9a-f]{6})$/i

/** A finish by its ID. `linen-stone#7a3b2a` is Stone linen in another colour, for one that is not in the list. */
export function finishOf(id: string): Finish | undefined {
  const [, base = id, color] = id.match(RECOLOURED) ?? []
  const own = finishById.get(base)
  return own && color ? { ...own, id, name: `${own.name} in ${color}`, color } : own
}

/** The name of a part of a piece, such as "Seat back". */
export const partName = (part: string) => part.charAt(0).toUpperCase() + part.slice(1).replaceAll('_', ' ')

/** Whether a finish, in its own colour or another, is one of `choices`. */
export const among = (choices: Finish[], id: string) => finishOf(id) !== undefined && choices.some((f) => f.id === id.split('#')[0])

/** What a room and its doors can take. */
export const FLOORS = FINISHES.filter((f) => f.group === 'Floor')
export const WALLS = FINISHES.filter((f) => f.group === 'Wall')
export const CEILINGS = WALLS.filter((f) => f.texture === 'paint')
export const DOORS = FINISHES.filter((f) => (f.group === 'Paint' || f.group === 'Wood') && !f.opacity)

const WITH: Partial<Record<Finish['group'], Finish['group'][]>> = {
  Wood: ['Wood', 'Paint', 'Worktop'],
  Paint: ['Paint', 'Wood', 'Worktop'],
  Fabric: ['Fabric'],
  Metal: ['Metal'],
  'Stone and ceramic': ['Stone and ceramic', 'Paint', 'Worktop'],
  Worktop: ['Worktop', 'Stone and ceramic', 'Paint', 'Wood'],
  Floor: ['Floor'],
  Wall: ['Wall'],
}

/** The finishes a part can take, given the one it comes with. None for things like glass and leaves. */
export function choicesFor(finish: string): Finish[] {
  const own = finishById.get(finish)
  const groups = own && WITH[own.group]
  if (!own || !groups || own.opacity) return []
  return groups.flatMap((g) => FINISHES.filter((f) => f.group === g && !f.opacity))
}
