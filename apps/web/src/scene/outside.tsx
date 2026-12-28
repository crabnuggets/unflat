import { useEffect, useMemo } from 'react'
import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three'
import { metres, onWall, wallAxes } from '../model/geometry.ts'
import type { Flat, Point } from '../model/schema.ts'

function random(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const FLOOR = 2.8
const NEAREST = 75

function facade() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  c.fillStyle = '#e9e6df'
  c.fillRect(0, 0, 64, 64)
  c.fillStyle = '#8d989c'
  c.fillRect(8, 16, 22, 26)
  c.fillRect(36, 16, 20, 26)
  c.fillStyle = '#d5d0c6'
  c.fillRect(0, 56, 64, 8)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 4
  return texture
}

/** A block whose windows keep their size whatever its height. */
function blockGeometry(w: number, h: number, d: number) {
  const g = new BoxGeometry(w, h, d)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    const across = i < 8 ? d : w
    const roof = i >= 8 && i < 16
    uv.setXY(i, roof ? 0 : (uv.getX(i) * across) / 3.6, roof ? 0 : (uv.getY(i) * h) / FLOOR)
  }
  return g
}

/**
 * A made-up neighbourhood below the flat, so the windows look out from the right height. It is not
 * a model of the real surroundings.
 */
export function Outside({ flat }: { flat: Flat }) {
  const ground = -metres(flat.site.floorAbove)
  const parts = useMemo(() => {
    const next = random(11)
    // Pascal lights surfaces near rooms as if indoors. This keeps the neighbourhood out of that.
    const outdoors = <T extends MeshStandardMaterial>(m: T) => {
      m.userData.noRooms = true
      return m
    }
    const walls = outdoors(new MeshStandardMaterial({ map: facade(), roughness: 0.9 }))
    const grass = outdoors(new MeshStandardMaterial({ color: '#8f9c7c', roughness: 1 }))
    const leaves = outdoors(new MeshStandardMaterial({ color: '#6d8258', roughness: 1, flatShading: true }))

    const kinds = [
      [64, 40, 12],
      [48, 34, 12],
      [26, 96, 22],
      [30, 118, 24],
      [72, 58, 13],
    ].map(([w, h, d]) => ({ geometry: blockGeometry(w!, h!, d!), h: h!, at: [] as Matrix4[] }))
    const taken: Vector3[] = []
    for (let tries = 0; tries < 900 && taken.length < 85; tries++) {
      const angle = next() * Math.PI * 2
      const far = NEAREST + next() ** 0.8 * 620
      const at = new Vector3(Math.cos(angle) * far, ground, Math.sin(angle) * far)
      if (taken.some((t) => t.distanceTo(at) < 62)) continue
      taken.push(at)
      // Taller blocks stand farther off, so there is some sky from every window.
      const kind = kinds[far < 170 ? Math.floor(next() * 2) : Math.floor(next() * kinds.length)]!
      const turn = new Quaternion().setFromEuler(new Euler(0, 0.35 + (next() < 0.5 ? 0 : Math.PI / 2), 0))
      kind.at.push(new Matrix4().compose(at.clone().setY(ground + kind.h / 2), turn, new Vector3(1, 1, 1)))
    }
    const blocks = kinds.map(({ geometry, at }) => {
      const mesh = new InstancedMesh(geometry, walls, at.length)
      at.forEach((m, i) => mesh.setMatrixAt(i, m))
      return mesh
    })

    const crown = new IcosahedronGeometry(1, 1)
    const trees = new InstancedMesh(crown, leaves, 900)
    for (let i = 0; i < 900; i++) {
      const angle = next() * Math.PI * 2
      const far = 18 + next() ** 0.7 * 420
      const r = 3 + next() * 3.5
      const at = new Vector3(Math.cos(angle) * far, ground + r * 1.1, Math.sin(angle) * far)
      trees.setMatrixAt(i, new Matrix4().compose(at, new Quaternion(), new Vector3(r, r * 0.8, r)))
    }
    const meshes = [...blocks, trees]
    for (const mesh of meshes) {
      mesh.frustumCulled = false
      mesh.raycast = () => {}
    }
    return { meshes, grass, plane: new CircleGeometry(2400, 48), dispose: [walls, grass, leaves, crown, ...kinds.map((k) => k.geometry)] }
  }, [ground])
  useEffect(
    () => () => {
      for (const mesh of parts.meshes) mesh.dispose()
      for (const d of parts.dispose) d.dispose()
      parts.plane.dispose()
    },
    [parts],
  )

  return (
    <group>
      <mesh geometry={parts.plane} material={parts.grass} position={[0, ground, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} />
      {parts.meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </group>
  )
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
