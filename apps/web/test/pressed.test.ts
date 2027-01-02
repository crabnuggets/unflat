import { expect, it } from 'vitest'
import { pressed, pressing } from '../src/scene/still/pressed.ts'

/** Triangles of an upright box from `bottom` to `top`, in metres, with or without its floor. */
function box([x0, z0, x1, z1]: number[], bottom: number, top: number, floor = true) {
  const corners = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ]
  const out: number[] = []
  corners.forEach(([ax, az], k) => {
    const [bx, bz] = corners[(k + 1) % 4]!
    out.push(ax!, bottom, az!, bx!, bottom, bz!, bx!, top, bz!, ax!, bottom, az!, bx!, top, bz!, ax!, top, az!)
  })
  if (floor) out.push(x0!, bottom, z0!, x1!, bottom, z0!, x1!, bottom, z1!, x0!, bottom, z0!, x1!, bottom, z1!, x0!, bottom, z1!)
  return new Float32Array(out)
}

const area = { x: 0, z: 0, cell: 0.003, cols: 100, rows: 100, low: 0.001, high: 0.014 }
const at = (field: Float32Array, x: number, z: number) => field[Math.floor(z / 0.003) * 100 + Math.floor(x / 0.003)]!

it('presses the pile down beside a leg, and less further off', () => {
  const field = pressed(area, box([0.13, 0.13, 0.17, 0.17], 0, 0.4))
  expect(at(field, 0.15, 0.15)).toBe(1)
  expect(at(field, 0.175, 0.15)).toBeGreaterThan(0.4)
  expect(at(field, 0.185, 0.15)).toBeLessThan(at(field, 0.175, 0.15))
  expect(at(field, 0.21, 0.15)).toBeLessThan(0.02)
})

it('finds a leg with no floor of its own by its sides', () => {
  const field = pressed(area, box([0.13, 0.13, 0.17, 0.17], 0, 0.4, false))
  expect(at(field, 0.175, 0.15)).toBeGreaterThan(0.4)
})

it('leaves out what lies under the rug or stands above its pile', () => {
  const floor = box([0, 0, 0.3, 0.3], -0.1, 0)
  const shelf = box([0.1, 0.1, 0.2, 0.2], 0.05, 0.4)
  expect(Math.max(...pressed(area, floor))).toBe(0)
  expect(Math.max(...pressed(area, shelf))).toBe(0)
})

it('maps each rug to its own band of the picture', () => {
  const leg = box([1.2, 2.2, 1.24, 2.24], 0, 0.4)
  const rugs = [
    { low: [1, 0, 2] as [number, number, number], high: [1.6, 0.014, 2.5] as [number, number, number], triangles: leg },
    { low: [5, 0, 5] as [number, number, number], high: [6, 0.014, 6] as [number, number, number], triangles: new Float32Array() },
    {
      low: [0, 0, 0] as [number, number, number],
      high: [0.3, 0.014, 0.3] as [number, number, number],
      triangles: box([0.1, 0.1, 0.12, 0.12], 0, 0.4),
    },
  ]
  const { width, height, data, maps } = pressing(rugs)
  expect(maps[1]).toBeNull()
  const sample = (map: number[], x: number, z: number) => {
    const [u, v] = [x * map[0]! + map[2]!, z * map[1]! + map[3]!]
    return data[Math.floor(v * height) * width + Math.floor(u * width)]!
  }
  expect(sample(maps[0]!, 1.22, 2.22)).toBe(255)
  expect(sample(maps[0]!, 1.4, 2.4)).toBe(0)
  expect(sample(maps[2]!, 0.11, 0.11)).toBe(255)
  expect(sample(maps[2]!, 0.25, 0.25)).toBe(0)
})
