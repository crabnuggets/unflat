import { solarClockInstant, solarPosition } from '@pascal-app/viewer'
import { Vector3 } from 'three'
import type { Flat } from '../../model/schema.ts'
import { brightness, type Rgb } from './tracer.ts'

/**
 * Brightness of the sky by the sun's height in degrees. One unit is a clear sky at noon, about 3000 cd/m2,
 * so the figures keep the real difference between day, dusk and a city night.
 */
const SKIES: { at: number; zenith: Rgb; horizon: Rgb; glow: Rgb }[] = [
  { at: -14, zenith: [0.00007, 0.00008, 0.00012], horizon: [0.00032, 0.00025, 0.00021], glow: [0, 0, 0] },
  { at: -7, zenith: [0.003, 0.0058, 0.0125], horizon: [0.022, 0.018, 0.0175], glow: [0.012, 0.006, 0.003] },
  { at: -2, zenith: [0.025, 0.045, 0.095], horizon: [0.2, 0.14, 0.13], glow: [0.2, 0.09, 0.04] },
  { at: 3, zenith: [0.1, 0.17, 0.31], horizon: [0.62, 0.47, 0.38], glow: [0.7, 0.36, 0.16] },
  { at: 10, zenith: [0.29, 0.42, 0.66], horizon: [0.86, 0.84, 0.84], glow: [0.75, 0.55, 0.35] },
  { at: 25, zenith: [0.43, 0.59, 0.88], horizon: [1.02, 1.07, 1.14], glow: [0.6, 0.55, 0.48] },
  { at: 50, zenith: [0.51, 0.68, 1], horizon: [1.15, 1.2, 1.28], glow: [0.6, 0.58, 0.54] },
]

const lerp = (a: Rgb, b: Rgb, t: number) => a.map((x, i) => Math.exp(Math.log(x + 1e-5) * (1 - t) + Math.log(b[i]! + 1e-5) * t)) as Rgb

export interface Sky {
  way: Vector3
  /** Light on a surface facing the sun. */
  sun: Rgb
  zenith: Rgb
  horizon: Rgb
  ground: Rgb
  glow: Rgb
  /** Sun's height in degrees. */
  height: number
}

/** The sun and sky over the flat, `minutes` after solar midnight. */
export function skyAt(flat: Flat, minutes: number): Sky {
  const { latitude, longitude, planUpBearing } = flat.site
  const { azimuth, elevation } = solarPosition(solarClockInstant(new Date(), longitude, minutes), latitude, longitude)
  const [bearing, up] = [((azimuth - planUpBearing) * Math.PI) / 180, (elevation * Math.PI) / 180]
  const way = new Vector3(Math.sin(bearing) * Math.cos(up), Math.sin(up), -Math.cos(bearing) * Math.cos(up))

  const after = Math.max(
    1,
    SKIES.findIndex((s) => s.at > elevation),
  )
  const [a, b] = elevation >= SKIES.at(-1)!.at ? [SKIES.at(-1)!, SKIES.at(-1)!] : [SKIES[after - 1]!, SKIES[after]!]
  const t = a === b ? 0 : Math.max(0, (elevation - a.at) / (b.at - a.at))
  const mixed = (key: 'zenith' | 'horizon' | 'glow') => lerp(a[key], b[key], t)
  const horizon = mixed('horizon')

  // Low sun passes more air, which takes the blue out first.
  const air = 1 / (Math.sin(Math.max(up, 0)) + 0.15 * (Math.max(elevation, 0) + 3.9) ** -1.25)
  const fade = Math.min(1, Math.max(0, (elevation + 0.5) / 2))
  const sun = [0.1, 0.155, 0.27].map((loss) => 3 * Math.exp(-loss * air) * fade) as Rgb
  const lit = Math.max(way.y, 0)
  const ground = [0.2, 0.2, 0.19].map((c, i) => (c / Math.PI) * (sun[i]! * lit + horizon[i]! * 2.2)) as Rgb
  // Sunlit and skylit walls differ more in colour than anyone notices in a room, so by day they are brought closer.
  const calm = (c: Rgb) => c.map((x) => x + (brightness(c) - x) * 0.4 * Math.min(1, Math.max(0, elevation / 10))) as Rgb
  return {
    way,
    sun: calm(sun),
    zenith: calm(mixed('zenith')),
    horizon: calm(horizon),
    ground,
    glow: calm(mixed('glow')),
    height: elevation,
  }
}
