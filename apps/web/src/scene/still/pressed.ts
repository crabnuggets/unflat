/** Where furniture stands in a rug, and how far it presses the pile down around it. */

/** A patch of floor under one rug, in metres, in cells of `cell` a side. */
export interface Area {
  x: number
  z: number
  cell: number
  cols: number
  rows: number
  /** The heights between which something counts as standing in the pile. */
  low: number
  high: number
}

/** Loops lean over as far as this beyond a leg, in metres. Measured by eye on a looped wool pile. */
const SPREAD = 0.009
const CELL = 0.003
/** Empty cells round each rug, so that sampling one rug never reads the next. */
const MARGIN = 2

export interface Rug {
  low: [number, number, number]
  high: [number, number, number]
  /** What stands in it, in world space, nine numbers a triangle. */
  triangles: Float32Array
}

/** The pressed pile of every rug, one above the other in a picture. */
export interface Pressing {
  width: number
  height: number
  data: Uint8Array
  /** For each rug, scale and offset from world x and z to the picture, or null if nothing stands in it. */
  maps: ([number, number, number, number] | null)[]
}

export function pressing(rugs: Rug[], most = 8192): Pressing {
  const used = rugs.filter((r) => r.triangles.length > 0)
  let cell = CELL
  const sizes = () => used.map((r) => [0, 2].map((a) => Math.ceil((r.high[a]! - r.low[a]!) / cell) + 2 * MARGIN) as [number, number])
  while (sizes().some(([c]) => c > most) || sizes().reduce((n, [, r]) => n + r, 0) > most) cell *= 1.25
  const bands = sizes()
  const width = Math.max(1, ...bands.map(([c]) => c))
  const height = Math.max(
    1,
    bands.reduce((n, [, r]) => n + r, 0),
  )
  const data = new Uint8Array(width * height)
  let start = 0
  const maps = rugs.map((rug) => {
    const k = used.indexOf(rug)
    if (k < 0) return null
    const [cols, rows] = bands[k]!
    const [x, z] = [rug.low[0] - MARGIN * cell, rug.low[2] - MARGIN * cell]
    const field = pressed({ x, z, cell, cols, rows, low: rug.low[1] + 0.001, high: rug.high[1] }, rug.triangles)
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) data[(start + j) * width + i] = Math.round(field[j * cols + i]! * 255)
    const map: [number, number, number, number] = [
      1 / (cell * width),
      1 / (cell * height),
      -x / (cell * width),
      start / height - z / (cell * height),
    ]
    start += rows
    return map
  })
  return { width, height, data, maps }
}

/**
 * How far the pile is pressed down in each cell, from 0 to 1. `triangles` are in world space, nine numbers each.
 * Only their parts between `low` and `high` count, which is where a leg meets the pile.
 */
export function pressed(area: Area, triangles: Float32Array): Float32Array {
  const { cols, rows, cell } = area
  const cover = new Float32Array(cols * rows)
  const mark = (x: number, z: number) => {
    const [i, j] = [Math.floor((x - area.x) / cell), Math.floor((z - area.z) / cell)]
    if (i >= 0 && j >= 0 && i < cols && j < rows) cover[j * cols + i] = 1
  }
  for (let t = 0; t < triangles.length; t += 9) {
    const ys = [triangles[t + 1]!, triangles[t + 4]!, triangles[t + 7]!]
    if (Math.min(...ys) > area.high || Math.max(...ys) < area.low) continue
    let shape: number[][] = [0, 3, 6].map((k) => [triangles[t + k]!, triangles[t + k + 1]!, triangles[t + k + 2]!])
    shape = clip(clip(shape, area.high, 1), area.low, -1)
    if (shape.length < 2) continue
    // Walls of a leg stand upright and cover no area from above, so their outline is marked too.
    shape.forEach((a, k) => {
      const b = shape[(k + 1) % shape.length]!
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!) / (cell / 2)))
      for (let s = 0; s <= steps; s++) mark(a[0]! + ((b[0]! - a[0]!) * s) / steps, a[2]! + ((b[2]! - a[2]!) * s) / steps)
    })
    if (shape.length < 3) continue
    const xs = shape.map((p) => p[0]!)
    const zs = shape.map((p) => p[2]!)
    const [i0, i1] = [Math.floor((Math.min(...xs) - area.x) / cell), Math.ceil((Math.max(...xs) - area.x) / cell)]
    const [j0, j1] = [Math.floor((Math.min(...zs) - area.z) / cell), Math.ceil((Math.max(...zs) - area.z) / cell)]
    for (let j = Math.max(0, j0); j < Math.min(rows, j1); j++)
      for (let i = Math.max(0, i0); i < Math.min(cols, i1); i++)
        if (inside(shape, area.x + (i + 0.5) * cell, area.z + (j + 0.5) * cell)) cover[j * cols + i] = 1
  }
  // A leg's foot lies on the floor, below the pile, so only its sides are marked. Fill in what they enclose.
  const outside = new Uint8Array(cols * rows)
  const queue: number[] = []
  const reach = (i: number, j: number) => {
    const k = j * cols + i
    if (i < 0 || j < 0 || i >= cols || j >= rows || outside[k] || cover[k]) return
    outside[k] = 1
    queue.push(k)
  }
  for (let i = 0; i < cols; i++) {
    reach(i, 0)
    reach(i, rows - 1)
  }
  for (let j = 0; j < rows; j++) {
    reach(0, j)
    reach(cols - 1, j)
  }
  while (queue.length > 0) {
    const k = queue.pop()!
    const [i, j] = [k % cols, Math.floor(k / cols)]
    reach(i + 1, j)
    reach(i - 1, j)
    reach(i, j + 1)
    reach(i, j - 1)
  }
  outside.forEach((v, k) => (cover[k] = v ? 0 : 1))
  // Loops beside a leg lean over towards it, a little less with each row.
  const blurred = blur(blur(cover, cols, rows, SPREAD / cell, 1, cols), rows, cols, SPREAD / cell, cols, 1)
  return blurred.map((v, i) => Math.max(cover[i]!, Math.min(1, v * 2)))
}

/** The part of a convex polygon below a height (`side` 1) or above it (-1). */
function clip(shape: number[][], at: number, side: 1 | -1) {
  const out: number[][] = []
  shape.forEach((a, k) => {
    const b = shape[(k + 1) % shape.length]!
    const [inA, inB] = [(a[1]! - at) * side <= 0, (b[1]! - at) * side <= 0]
    if (inA) out.push(a)
    if (inA !== inB) {
      const f = (at - a[1]!) / (b[1]! - a[1]!)
      out.push(a.map((v, i) => v + (b[i]! - v) * f))
    }
  })
  return out
}

function inside(shape: number[][], x: number, z: number) {
  let sign = 0
  for (let k = 0; k < shape.length; k++) {
    const [a, b] = [shape[k]!, shape[(k + 1) % shape.length]!]
    const turn = (b[0]! - a[0]!) * (z - a[2]!) - (b[2]! - a[2]!) * (x - a[0]!)
    if (turn === 0) continue
    if (sign === 0) sign = Math.sign(turn)
    else if (Math.sign(turn) !== sign) return false
  }
  return sign !== 0
}

/** A Gaussian blur along one axis: `count` runs of `length` cells, `step` apart within a run and `stride` between runs. */
function blur(from: Float32Array, length: number, count: number, sigma: number, step: number, stride: number) {
  const reach = Math.ceil(sigma * 3)
  const weights = Array.from({ length: reach * 2 + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * sigma * sigma)))
  const total = weights.reduce((a, b) => a + b, 0)
  const out = new Float32Array(from.length)
  for (let run = 0; run < count; run++)
    for (let i = 0; i < length; i++) {
      let sum = 0
      for (let k = -reach; k <= reach; k++) {
        const at = i + k
        if (at >= 0 && at < length) sum += from[run * stride + at * step]! * weights[k + reach]!
      }
      out[run * stride + i * step] = sum / total
    }
  return out
}
