import { useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, LinearSRGBColorSpace, RepeatWrapping, Shape, TextureLoader, Vector2 } from 'three'
import { texture, vec4 } from 'three/tsl'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { metres, onWall, wallAxes } from '../model/geometry.ts'
import type { Flat, Point } from '../model/schema.ts'
import { skyAt } from './still/sky.ts'

/** Degrees above the horizon that the picture covers, as in packages/pipeline/outside.py. */
const [LOW, HIGH] = [-62, 28]
const FAR = 1500

/** A band all the way round, with north in the middle of the picture. Its lowest row closes the hole underfoot. */
function band() {
  const [position, normal, uv, index]: [number[], number[], number[], number[]] = [[], [], [], []]
  const [around, rows] = [96, [-89.9, LOW, -45, -30, -15, 0, 15, HIGH]]
  for (const degrees of rows)
    for (let i = 0; i <= around; i++) {
      const [turn, up] = [(i / around - 0.5) * 2 * Math.PI, (degrees * Math.PI) / 180]
      position.push(Math.sin(turn) * Math.cos(up) * FAR, Math.sin(up) * FAR, -Math.cos(turn) * Math.cos(up) * FAR)
      // The picture has its own shading. Facing up, it only gets brighter and darker with the time of day.
      normal.push(0, 1, 0)
      uv.push(i / around, Math.max(0, (degrees - LOW) / (HIGH - LOW)))
    }
  for (let r = 0; r < rows.length - 1; r++)
    for (let i = 0; i < around; i++) {
      const a = r * (around + 1) + i
      index.push(a, a + 1, a + around + 2, a, a + around + 2, a + around + 1)
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

function picture(name: string) {
  const map = new TextureLoader().load(`/outside/${name}.webp`)
  map.colorSpace = LinearSRGBColorSpace
  map.wrapS = RepeatWrapping
  map.anisotropy = 8
  return map
}

/**
 * A made-up neighbourhood round the flat, seen from 36 m up. It is a picture, not a model, and not of the real
 * surroundings.
 */
export function Outside({ flat, minutes }: { flat: Flat; minutes: number }) {
  const parts = useMemo(() => {
    const [day, lights] = [picture('day'), picture('lights')]
    const material = new MeshStandardNodeMaterial({ roughness: 1, transparent: true, depthWrite: false, side: DoubleSide })
    // Pascal lights surfaces near rooms as if indoors. This keeps the neighbourhood out of that.
    material.userData.noRooms = true
    // Both pictures hold the square root of the light.
    const seen = texture(day)
    material.colorNode = vec4(seen.rgb.mul(seen.rgb), seen.a)
    const glow = texture(lights).rgb
    return { geometry: band(), material, glow, dispose: [day, lights, material] }
  }, [])
  useEffect(
    () => () => {
      parts.geometry.dispose()
      for (const d of parts.dispose) d.dispose()
    },
    [parts],
  )
  // Homes and street lamps come on as the sky darkens.
  const dark = skyAt(flat, minutes).height < 2
  useEffect(() => {
    parts.material.emissiveNode = dark ? parts.glow.mul(parts.glow).mul(0.6) : null
    parts.material.needsUpdate = true
  }, [parts, dark])
  return <mesh geometry={parts.geometry} material={parts.material} position={[0, 1.5, 0]} userData={{ backdrop: true }} frustumCulled={false} raycast={() => null} renderOrder={-1} />
}

/**
 * The floor above. Without it sunlight leaks in along the top of the walls, because Pascal's
 * shadows start a little way behind what casts them and a Pascal ceiling has no thickness.
 */
export function FloorAbove({ flat }: { flat: Flat }) {
  const slab = useMemo(() => {
    const walls = flat.walls.map((wall): Point[] => {
      const [{ length }, half] = [wallAxes(wall), wall.thickness / 2]
      return [onWall(wall, 0, -half), onWall(wall, length, -half), onWall(wall, length, half), onWall(wall, 0, half)]
    })
    const rooms = flat.rooms.filter((r) => r.kind !== 'ledge').map((r) => r.polygon)
    const shapes = [...walls, ...rooms].map((outline) => new Shape(outline.map(([x, y]) => new Vector2(metres(x), -metres(y)))))
    return new ExtrudeGeometry(shapes, { depth: 0.3, bevelEnabled: false })
  }, [flat])
  useEffect(() => () => slab.dispose(), [slab])
  return (
    <mesh geometry={slab} rotation={[-Math.PI / 2, 0, 0]} position={[0, metres(flat.ceilingHeight) + 0.002, 0]} castShadow raycast={() => null}>
      <meshStandardMaterial color="#e9e6df" shadowSide={DoubleSide} userData={{ noRooms: true }} />
    </mesh>
  )
}
