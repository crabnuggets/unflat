import { Design, Flat } from '../src/model/schema.ts'

/** A made-up one-bedroom flat, so the app has something to show before a real one is imported. */
export const sampleFlat = Flat.parse({
  id: 'sample-flat',
  name: 'Sample flat',
  subtitle: 'A made-up one-bedroom flat',
  ceilingHeight: 2600,
  site: { latitude: 1.35, longitude: 103.82, planUpBearing: 180, floorAbove: 36_000 },
  walls: [
    { id: 'north', start: [-200, -100], end: [9700, -100], thickness: 200, structural: true },
    { id: 'west', start: [-100, 0], end: [-100, 5200], thickness: 200, structural: true },
    { id: 'south', start: [-200, 5300], end: [9700, 5300], thickness: 200, structural: true },
    { id: 'east', start: [9600, 0], end: [9600, 5200], thickness: 200, structural: true },
    { id: 'middle', start: [6050, 0], end: [6050, 5200], thickness: 100 },
    { id: 'bath', start: [6100, 3450], end: [9500, 3450], thickness: 100 },
  ],
  openings: [
    { id: 'front-door', wall: 'south', kind: 'entrance-door', at: 5400, width: 950, height: 2100, sill: 0, hinge: 'end', swing: 'a' },
    { id: 'living-window', wall: 'north', kind: 'window', at: 3000, width: 2800, height: 1800, sill: 600 },
    { id: 'bedroom-window', wall: 'north', kind: 'window', at: 8000, width: 1800, height: 1800, sill: 600 },
    { id: 'bedroom-door', wall: 'middle', kind: 'door', at: 2850, width: 850, height: 2100, sill: 0, hinge: 'end', swing: 'a' },
    { id: 'bath-door', wall: 'middle', kind: 'folding-door', at: 4350, width: 800, height: 2100, sill: 0, swing: 'a' },
    { id: 'bath-window', wall: 'east', kind: 'window', at: 4350, width: 600, height: 600, sill: 1500 },
  ],
  fittings: [
    { id: 'tv-sockets', wall: 'middle', side: 'b', kind: 'socket', gangs: 2, at: 1300, height: 300 },
    { id: 'lamp-socket', wall: 'west', side: 'a', kind: 'socket', at: 700, height: 300 },
    { id: 'dining-socket', wall: 'south', side: 'a', kind: 'socket', gangs: 2, at: 3000, height: 300 },
    { id: 'entrance-switch', wall: 'south', side: 'a', kind: 'switch', gangs: 3, at: 4700, height: 1250 },
    { id: 'bedside-sockets', wall: 'east', side: 'b', kind: 'socket', gangs: 2, at: 2350, height: 650 },
    { id: 'bedroom-switch', wall: 'middle', side: 'a', kind: 'switch', gangs: 2, at: 2250, height: 1250 },
    { id: 'bath-switch', wall: 'middle', side: 'b', kind: 'switch', at: 3700, height: 1250 },
    { id: 'shaver-socket', wall: 'bath', side: 'b', kind: 'socket', at: 1450, height: 1250 },
  ],
  // oxfmt-ignore
  rooms: [
    { id: 'living', name: 'Living and dining', kind: 'living', polygon: [[0, 0], [6000, 0], [6000, 5200], [0, 5200]] },
    { id: 'bedroom', name: 'Bedroom', kind: 'bedroom', polygon: [[6100, 0], [9500, 0], [9500, 3400], [6100, 3400]] },
    { id: 'bath', name: 'Bathroom', kind: 'bathroom', polygon: [[6100, 3500], [9500, 3500], [9500, 5200], [6100, 5200]] },
  ],
})

const spot = (id: string, name: string, kind: string, position: [number, number], rotation: number, candidates: string[], rest = {}) => ({
  id,
  name,
  kind,
  position,
  rotation,
  candidates,
  selected: candidates[0],
  ...rest,
})

export const sampleDesign = Design.parse({
  id: 'sample-design',
  flat: 'sample-flat',
  name: 'Light oak',
  summary: 'Pale oak, white and linen',
  doors: 'lacquer-white',
  rooms: {
    living: { floor: 'floor-oak', walls: 'wall-white', ceiling: 'wall-white' },
    bedroom: { floor: 'floor-oak', walls: 'wall-limewash', ceiling: 'wall-white' },
    bath: { floor: 'floor-tile-stone', walls: 'wall-tile-white', ceiling: 'wall-white' },
  },
  spots: [
    spot('sofa', 'Sofa', 'sofa', [500, 1900], 270, ['sofa-linen-oak', 'sofa-oak-frame', 'sofa-modular-cream']),
    spot('coffee-table', 'Coffee table', 'coffee-table', [1650, 1900], 90, ['coffee-oak-round', 'coffee-plaster-pebble']),
    spot('rug', 'Living rug', 'rug', [1450, 1900], 90, ['rug-wool-cream', 'rug-jute-round']),
    spot('floor-lamp', 'Floor lamp', 'floor-lamp', [430, 480], 0, ['floor-lamp-paper', 'floor-lamp-arc']),
    spot('dining-table', 'Dining table', 'dining-table', [2700, 4100], 0, ['dining-oak-rect', 'dining-oak-round']),
    spot('chair-1', 'Dining chair', 'dining-chair', [2300, 3650], 0, ['chair-papercord', 'chair-linen', 'chair-spindle']),
    spot('chair-2', 'Dining chair', 'dining-chair', [3100, 3650], 0, ['chair-papercord', 'chair-linen', 'chair-spindle']),
    spot('chair-3', 'Dining chair', 'dining-chair', [2300, 4550], 180, ['chair-papercord', 'chair-linen', 'chair-spindle']),
    spot('chair-4', 'Dining chair', 'dining-chair', [3100, 4550], 180, ['chair-papercord', 'chair-linen', 'chair-spindle']),
    spot('pendant', 'Dining light', 'pendant', [2700, 4100], 0, ['pendant-paper-globe', 'pendant-oak-dome']),
    spot('bed', 'Bed', 'bed-queen', [8440, 1300], 90, ['bed-queen-oak', 'bed-queen-linen']),
    spot('bedside', 'Bedside table', 'bedside-table', [9300, 2350], 90, ['bedside-oak-drawer', 'side-oak-stool']),
    spot('vanity', 'Vanity', 'vanity', [7000, 3730], 0, ['vanity-oak-600', 'vanity-white-500']),
    spot('wc', 'Toilet', 'wc', [8000, 3840], 0, ['wc-white']),
  ],
})
