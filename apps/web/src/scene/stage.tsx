import { type AnyNode, type AnyNodeId, emitter, type NodeEvent, sceneRegistry, useLiveNodeOverrides, useScene } from '@pascal-app/core'
import {
  hasMaterialsForGroups,
  LiveWalkthroughController,
  resolveMaterialRef,
  SceneEnvironment,
  setSurfaceRaycastLayers,
  solarClockInstant,
  solarPosition,
  useViewer,
  Viewer,
} from '@pascal-app/viewer'
import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { type ComponentRef, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  type DirectionalLight,
  type Material,
  type PerspectiveCamera,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
} from 'three'
import { FINISHES, finishOf } from '../model/finishes.ts'
import { coveRadius, coveSurface } from '../model/cove.ts'
import { bounds, metres } from '../model/geometry.ts'
import { baseHeight, footprint, itemOf, place, settle, standingOn } from '../model/layout.ts'
import type { Design, Flat, Point, Room, Spot } from '../model/schema.ts'
import { shaped } from '../model/shaped.ts'
import { indoors, type Standing } from '../model/standing.ts'
import { moveSpot, placeComment, select, selectedRoom, setView, useStore, type View, walkIn } from '../state/store.ts'
import { useFlat, useShown } from '../state/use-shown.ts'
import { material, roomOfNode, spotNodeId, spotOfNode } from './build-scene.ts'
import { Annotations } from './annotations.tsx'
import { Camera } from './capture.tsx'
import { Pins, PlaceComment } from './comments.tsx'
import { DrawOnChange } from './draw-on-change.tsx'
import { youAreHere } from './marker.ts'
import { FloorAbove, Outside } from './outside.tsx'
import { PlanWalls } from './plan-walls.tsx'
import { building } from './programs.ts'
import { reveals, triangles } from './reveals.ts'
import { Still } from './still/still.tsx'
import { addSurfaceMaps } from './surface-maps.ts'
import { syncScene } from './sync.ts'
import { Tape } from './tape.tsx'
import { trims } from './trim.ts'

type Controls = ComponentRef<typeof OrbitControls>

export function Stage() {
  const view = useStore((s) => s.view)
  const flat = useFlat()
  const software = useViewer((s) => s.softwareRenderer)
  // From above, with no ceilings, blue sky light would tint every floor. The studio look is kinder to colours.
  // Without post-processing, Pascal's daylight draws only the sky.
  const daylight = view === 'walk' && !software
  const shown = useShown()!
  const selection = useStore((s) => s.selection)
  const dragging = useStore((s) => s.dragged !== null)
  const items = useStore((s) => s.items)

  // From straight above, fans and lights cover what is under them.
  const design = useMemo(() => {
    if (view !== 'plan') return shown
    const covers = (s: Spot) => itemOf(s, items)?.mount === 'ceiling' && s.id !== selection?.id
    return { ...shown, spots: shown.spots.map((s) => (covers(s) ? { ...s, hidden: true } : s)) }
  }, [shown, view, items, selection?.id])

  // A dragged piece is moved directly, and written to the scene once it is dropped.
  const first = useRef(true)
  if (first.current) {
    first.current = false
    syncScene(flat, design, items)
    const viewer = useViewer.getState()
    viewer.setSelection({ buildingId: 'building_flat', levelId: 'level_flat', selectedIds: [] })
    viewer.setShading('rendered')
    viewer.setTextures(true)
    viewer.setShowZones(false)
    viewer.setShowGrid(false)
    viewer.setWalkthroughMode(false)
    viewer.setWallMode('up')
  }
  useEffect(() => {
    if (!dragging) syncScene(flat, design, items)
  }, [flat, design, items, dragging])

  const clock = useStore((s) => s.minutes)
  // Pascal counts from solar midnight. Singapore's clocks run about an hour ahead of the sun.
  const minutes = clock - (8 * 60 - flat.site.longitude * 4)
  useEffect(() => useViewer.getState().setTimeOfDayMinutes(minutes), [minutes])

  // Pascal remembers this between visits, so it is set both ways.
  useEffect(() => useViewer.getState().setShadows(!software), [software])

  const [built, setBuilt] = useState(false)
  const ready = (now: boolean) => {
    setBuilt(now)
    // A browser without any 3D gets a message from Pascal instead of the flat, so nothing else has to be drawn.
    if (now && !document.querySelector('.stage canvas')) useStore.setState({ drawn: view })
  }

  // The first picture only has the finishes of the design. The rest load after it, for when one is tried. Guests cannot.
  const guest = useStore((s) => s.guest)
  const drawn = useStore((s) => s.drawn !== null)
  useEffect(() => {
    if (drawn && !guest) addSurfaceMaps(FINISHES)
  }, [drawn, guest])

  return (
    <Viewer selectionManager="custom" daylight={daylight} disablePostFx={software} onSceneReadyChange={ready}>
      {view === 'walk' ? <Walk flat={flat} design={design} /> : <Orbit flat={flat} view={view} />}
      <DrawOnChange built={built} />
      <WallRepair />
      <Reveals flat={flat} design={design} />
      <SceneEnvironment />
      {view === 'plan' && <PlanWalls flat={flat} />}
      {view === 'walk' && <Coves flat={flat} design={design} />}
      {daylight && <Outside flat={flat} minutes={minutes} />}
      {daylight && <FloorAbove flat={flat} />}
      {daylight && <Fill flat={flat} minutes={minutes} />}
      {daylight && <Still flat={flat} design={design} minutes={minutes} />}
      <Picking />
      <Tape />
      <Annotations />
      <Pins />
      <PlaceComment />
      <Camera />
    </Viewer>
  )
}

/**
 * Pascal can leave a wall without some of its materials, and its daylight throws when it casts a ray
 * at one. Pascal gives them back when it rebuilds the wall, and daylight waits for that. So this has
 * to run before daylight does, which is at 0.
 */
function WallRepair() {
  useFrame(() => {
    for (const id of sceneRegistry.byType.wall ?? []) {
      const wall = sceneRegistry.nodes.get(id)
      if (wall && !hasMaterialsForGroups(wall)) useScene.getState().markDirty(id as AnyNodeId)
    }
  }, -1)
  return null
}

/**
 * A weak light that shines where you look. Pascal's indoor light barely reaches the wall around a
 * window, so without this white walls and curtains there look dark grey. It fades with the sun,
 * and shines down at an angle so that screens and mirrors do not reflect it back at you.
 */
function Fill({ flat, minutes }: { flat: Flat; minutes: number }) {
  const light = useRef<DirectionalLight>(null)
  const strength = useMemo(() => {
    const { latitude, longitude } = flat.site
    const { elevation } = solarPosition(solarClockInstant(new Date(), longitude, minutes), latitude, longitude)
    return 0.4 * Math.min(1, Math.max(0, elevation / 25))
  }, [flat, minutes])
  useFrame(({ camera }) => {
    if (!light.current) return
    const { position, target } = light.current
    target.position.copy(camera.position).add(camera.getWorldDirection(new Vector3()).setY(0).normalize())
    target.updateMatrixWorld()
    position.copy(camera.position).y += 1.2
  })
  return <directionalLight ref={light} intensity={strength} />
}

/** The part of the flat to frame: the selected room or the one with the selected comment, everything, or if asked the surroundings of the selected piece. */
function framed(flat: Flat, closeUp: boolean) {
  const { selection, design, items } = useStore.getState()
  const room = selection?.kind === 'spot' ? null : flat.rooms.find((r) => r.id === selectedRoom())
  if (room) return bounds(room.polygon)
  const spot = closeUp && selection?.kind === 'spot' ? design?.spots.find((s) => s.id === selection.id) : null
  const item = spot && itemOf(spot, items)
  if (!spot || !item) return bounds(flat.rooms.flatMap((r) => r.polygon))
  const box = bounds(footprint(spot, item))
  const around = 1400
  return { left: box.left - around, right: box.right + around, top: box.top - around, bottom: box.bottom + around }
}

const CORNER_VIEW = new Vector3(0.1, 0.86, 0.5).normalize()
/** Closer in, the front walls hide more of the room, so look down more steeply. */
const CLOSE_VIEW = new Vector3(0.08, 0.92, 0.36).normalize()

/** How much of the view a box fills when it is framed. */
const FILL = 0.86

/**
 * Where to put a perspective camera so that a box just fills the part of the view that no panel covers. `aspect` is that
 * part's, and `covered` is how much wider the view goes on to the right of it, as a share of its width.
 */
function fitted(box: ReturnType<typeof bounds>, way: Vector3, height: number, fov: number, aspect: number, covered: number) {
  const right = new Vector3(0, 1, 0).cross(way).normalize()
  const up = way.clone().cross(right)
  const tall = Math.tan((fov * Math.PI) / 360) * FILL
  const wide = tall * aspect
  const shift = (covered / FILL) * wide
  const middle = new Vector3(metres(box.left + box.right) / 2, 0, metres(box.top + box.bottom) / 2)
  const corners = [box.left, box.right].flatMap((x) =>
    [box.top, box.bottom].flatMap((z) => [0, height].map((y) => new Vector3(metres(x), y, metres(z)).sub(middle))),
  )
  // Each side of the picture is a plane through the camera. This is how far out the box pushes it. A corner nearer to the
  // camera pushes harder. Solve for it, as closing in on it in steps does not settle for a small room beside a panel.
  const push = (side: Vector3, slope: number) => Math.max(...corners.map((c) => c.dot(side) + c.dot(way) * slope))
  const [r, l] = [push(right, wide - shift), push(right.clone().negate(), wide + shift)]
  const [t, b] = [push(up, tall), push(up.clone().negate(), tall)]
  const away = Math.max((r + l) / wide, (t + b) / tall) / 2
  const aim = middle.addScaledVector(right, (r - l) / 2 + shift * away).addScaledVector(up, (t - b) / 2)
  return { aim, from: aim.clone().addScaledVector(way, away) }
}

/** Moves the camera to frame the whole flat, a room or a piece, from above or from a corner. */
function Orbit({ flat, view }: { flat: Flat; view: View }) {
  const controls = useRef<Controls>(null)
  const { camera, gl, size, invalidate } = useThree()
  const { width, height } = size
  const focus = useStore((s) => s.focus)
  const plan = view === 'plan'
  const flight = useRef<{ from: Vector3; to: Vector3; aim: Vector3; aimTo: Vector3; zoom: number; zoomTo: number; t: number } | null>(null)
  const last = useRef({ camera: null as typeof camera | null, focus })
  /** Whether the user has moved the view since it was last framed. */
  const moved = useRef(false)
  const target = useRef<ReturnType<typeof bounds> | null>(null)

  useLayoutEffect(() => {
    const viewer = useViewer.getState()
    viewer.setWalkthroughMode(false)
    viewer.setCameraMode(plan ? 'orthographic' : 'perspective')
  }, [plan])

  useLayoutEffect(() => {
    const isOrtho = 'isOrthographicCamera' in camera && camera.isOrthographicCamera
    if (plan !== Boolean(isOrtho)) return
    const fresh = last.current.camera !== camera
    // The window can change size. Follow it, but not away from a view the user chose.
    const asked = last.current.focus !== focus
    if (!fresh && !asked && moved.current) return
    if (fresh || asked) target.current = framed(flat, asked)
    last.current = { camera, focus }
    moved.current = false

    const box = target.current!
    const [x, z] = [metres(box.left + box.right) / 2, metres(box.top + box.bottom) / 2]
    const [w, d] = [metres(box.right - box.left) + 1, metres(box.bottom - box.top) + 1]
    // The side panel lies over the view. A room under it would be framed for nothing.
    const covered = Number.parseFloat(getComputedStyle(gl.domElement).getPropertyValue('--covered'))
    const free = width - covered
    const aimTo = new Vector3(x, 0, z)
    let to: Vector3
    let zoomTo = camera.zoom
    if (plan) {
      zoomTo = Math.min(free / w, height / d) * FILL
      aimTo.x += covered / 2 / zoomTo
      to = new Vector3(aimTo.x, 30, z + 0.001)
    } else {
      const way = box.right - box.left > 9000 ? CORNER_VIEW : CLOSE_VIEW
      const fit = fitted(box, way, metres(flat.ceilingHeight), (camera as PerspectiveCamera).fov, free / height, covered / free)
      aimTo.copy(fit.aim)
      to = fit.from
    }
    if (fresh) {
      camera.position.copy(to)
      camera.zoom = zoomTo
      camera.lookAt(aimTo)
      camera.updateProjectionMatrix()
    }
    const aim = (!fresh && controls.current?.target.clone()) || aimTo
    flight.current = { from: camera.position.clone(), to, aim, aimTo, zoom: camera.zoom, zoomTo, t: fresh ? 1 : 0 }
    invalidate()
  }, [camera, gl, plan, focus, flat, width, height, invalidate])

  useFrame((_, delta) => {
    const f = flight.current
    // The controls are off while a piece is held. The view must not move under it, so it goes on after the drop.
    // It also waits for a new picture, or the pins would move over the last one.
    if (!f || !controls.current?.enabled || building()) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) f.t = 1
    const e = 1 - (1 - f.t) ** 3
    camera.position.lerpVectors(f.from, f.to, e)
    controls.current.target.lerpVectors(f.aim, f.aimTo, e)
    camera.zoom = f.zoom + (f.zoomTo - f.zoom) * e
    camera.updateProjectionMatrix()
    controls.current.update()
    if (f.t === 1) flight.current = null
    f.t = Math.min(1, f.t + Math.min(delta, 0.05) / 0.7)
    invalidate()
  })

  const turned = useRef(false)
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      key={view}
      enableRotate={!plan}
      screenSpacePanning={plan}
      maxPolarAngle={1.45}
      minDistance={1.2}
      // Far enough to frame a flat in the narrow part that the side panel leaves of a tall window.
      maxDistance={120}
      onStart={() => {
        flight.current = null
        turned.current = false
      }}
      onChange={() => {
        if (flight.current || turned.current) return
        moved.current = true
        turned.current = true
        useViewer.getState().setCameraDragging(true)
      }}
      onEnd={() => setTimeout(() => useViewer.getState().setCameraDragging(false))}
    />
  )
}

/**
 * Marks where walking starts, and returns a way to unmark it. Without a mark Pascal drops the walker from
 * above onto the first thing it meets, which can be the top of a ceiling light.
 */
function startHere(from: Point, towards: Point) {
  // A new id each time: Pascal reads the position off the mark's 3D object, which would still be at the last place.
  const id = `spawn_walk-${++walkCount}` as AnyNodeId
  const parentId = 'level_flat' as AnyNodeId
  const node = {
    object: 'node',
    type: 'spawn',
    id,
    parentId,
    visible: false,
    metadata: {},
    position: [metres(from[0]), 0, metres(from[1])],
    rotation: Math.atan2(from[0] - towards[0], from[1] - towards[1]),
  } as unknown as AnyNode
  useScene.getState().applyNodeChanges({ create: [{ node, parentId }] })
  return () => useScene.getState().applyNodeChanges({ delete: [id] })
}
let walkCount = 0

const walkKeys = new WeakMap<object, number>()
function walkKey(walk: object) {
  if (!walkKeys.has(walk)) walkKeys.set(walk, ++walkCount)
  return walkKeys.get(walk)
}

function Walk({ flat, design }: { flat: Flat; design: Design }) {
  const walk = useStore((s) => s.walk)
  return walk && <Walker key={walkKey(walk)} flat={flat} design={design} walk={walk} />
}

/** What the user types in. Not sliders and choices, which keep the focus after a click while the user walks on. */
const TEXT_BOX = 'textarea, select, input:not([type=radio], [type=checkbox], [type=range])'
const WALK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']

function Walker({ flat, design, walk: { from, towards } }: { flat: Flat; design: Design; walk: Standing }) {
  const { camera, gl } = useThree()
  const [placed, setPlaced] = useState(false)

  useEffect(() => {
    const viewer = useViewer.getState()
    viewer.setCameraMode('perspective')
    if (!('isPerspectiveCamera' in camera)) return
    const removeStart = startHere(from, towards)
    camera.position.set(metres(from[0]), 1.6, metres(from[1]))
    camera.lookAt(metres(towards[0]), 1.45, metres(towards[1]))
    camera.updateMatrixWorld()
    viewer.setWalkthroughMode(true)
    setPlaced(true)
    return () => {
      viewer.setWalkthroughMode(false)
      removeStart()
    }
  }, [camera, from, towards])

  // Pascal walks on keys typed in a text box. Looked up on each frame, as a focused box can go away without an event.
  const [typing, setTyping] = useState(false)
  useFrame(() => setTyping(document.activeElement?.matches(TEXT_BOX) ?? false))
  useEffect(() => {
    if (!typing) return
    // Pascal misses a key that is let go in a text box, and would walk on by itself afterwards.
    for (const code of WALK_KEYS) document.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }))
  }, [typing])

  // Name what the crosshair is on, a few times a second.
  const ray = useMemo(() => {
    const ray = new Raycaster()
    // Pascal draws some parts merged, and keeps the originals on another layer.
    setSurfaceRaycastLayers(ray.layers)
    return ray
  }, [])
  const last = useRef(0)
  useFrame(({ clock }) => {
    const { x, z } = camera.position
    const way = camera.getWorldDirection(new Vector3())
    const angle = (Math.atan2(way.x, -way.z) * 180) / Math.PI
    youAreHere.current?.setAttribute('transform', `translate(${x * 1000} ${z * 1000}) rotate(${angle})`)

    if (clock.elapsedTime - last.current < 0.15) return
    last.current = clock.elapsedTime
    // Out of the front door or over the parapet there is nothing to stand on.
    if (placed && (camera.position.y < 0 || camera.position.y > metres(flat.ceilingHeight) || !indoors(flat, [x * 1000, z * 1000]))) {
      return walkIn(null)
    }
    ray.setFromCamera(new Vector2(0, 0), camera)
    ray.far = 6
    let best = { id: null as string | null, distance: 6 }
    for (const spot of design.spots) {
      const object = sceneRegistry.nodes.get(spotNodeId(spot.id))
      if (!object || spot.hidden) continue
      const hit = ray.intersectObject(object, true)[0]
      if (hit && hit.distance < best.distance) best = { id: spot.id, distance: hit.distance }
    }
    if (useStore.getState().pointingAt !== best.id) useStore.setState({ pointingAt: best.id })
  })
  useEffect(() => {
    const pick = () => {
      const { pointingAt } = useStore.getState()
      if (!pointingAt) return
      select({ kind: 'spot', id: pointingAt })
      document.exitPointerLock()
    }
    const onKey = (e: KeyboardEvent) => {
      if (!document.pointerLockElement) return
      if (e.code === 'KeyF') pick()
      if (e.code === 'KeyC') placeComment()
    }
    const onDown = () => document.pointerLockElement && pick()
    const onLock = () => useStore.setState({ looking: document.pointerLockElement === gl.domElement })
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    document.addEventListener('pointerlockchange', onLock)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
      document.removeEventListener('pointerlockchange', onLock)
      useStore.setState({ looking: false, pointingAt: null })
    }
  }, [gl])

  return placed ? (
    <LiveWalkthroughController paused={typing} suspendOnUnlock pointerInteraction={false} onExit={() => setView('overview')} />
  ) : null
}

function Reveals({ flat, design }: { flat: Flat; design: Design }) {
  const groups = useMemo(() => {
    const byFinish = new Map<string, ReturnType<typeof reveals>>()
    for (const r of [...reveals(flat, design), ...trims(flat, design)]) byFinish.set(r.finish, [...(byFinish.get(r.finish) ?? []), r])
    return [...byFinish].map(([finish, list]) => {
      const { position, normal, uv } = triangles(list)
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(position, 3))
      geometry.setAttribute('normal', new BufferAttribute(normal, 3))
      geometry.setAttribute('uv', new BufferAttribute(uv, 2))
      return { finish, geometry, paint: paintOf(finish) }
    })
    // Only the wall colours matter, not where the furniture is.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `reveals` and `trims` read only the rooms of a design.
  }, [flat, design.rooms])
  useEffect(() => () => groups.forEach((g) => g.geometry.dispose()), [groups])
  return groups.map(({ finish, geometry, paint }) => (
    <mesh key={finish} geometry={geometry} material={paint} receiveShadow raycast={() => null} />
  ))
}

/** Coves are not in Pascal's scene, so nothing walks into one. The other views look down through the ceiling, where a cove would be in the way. */
function Coves({ flat, design }: { flat: Flat; design: Design }) {
  return flat.rooms.map((room) => {
    const radius = coveRadius(flat, design, room)
    return (
      radius > 0 && <Cove key={room.id} flat={flat} room={room} radius={radius} finish={design.rooms[room.id]?.ceiling ?? 'wall-white'} />
    )
  })
}

function Cove({ flat, room, radius, finish }: { flat: Flat; room: Room; radius: number; finish: string }) {
  const geometry = useMemo(() => {
    const { position, normal, uv } = coveSurface(flat, room, radius)
    const surface = new BufferGeometry()
    surface.setAttribute('position', new BufferAttribute(new Float32Array(position.map(metres)), 3))
    surface.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
    surface.setAttribute('uv', new BufferAttribute(new Float32Array(uv.map(metres)), 2))
    return surface
  }, [flat, room, radius])
  useEffect(() => () => geometry.dispose(), [geometry])
  // Pascal hangs a ceiling 10 mm below its height. Any higher, the cove would meet it at an angle that shows.
  return <mesh geometry={geometry} material={paintOf(finish)} position={[0, -0.01, 0]} receiveShadow raycast={() => null} />
}

/** The material that Pascal draws a finish with. */
function paintOf(name: string) {
  const finish = finishOf(name) ?? finishOf('wall-white')!
  addSurfaceMaps([finish])
  const own = material(finish)
  return resolveMaterialRef(`scene:${own.id}`, { [own.id]: own }, 'rendered') as Material
}

/** Clicking selects. Dragging the selected piece moves it, and in the plan any piece can be dragged. */
function Picking() {
  const { camera, gl, controls, invalidate } = useThree()
  const view = useStore((s) => s.view)
  const placing = useStore((s) => typeof s.commenting === 'string')

  useEffect(() => {
    if (view === 'walk' || placing) return
    let dragged = false

    const onClick = (e: NodeEvent) => {
      e.stopPropagation()
      if (dragged) return
      const spot = spotOfNode(e.node.id)
      const room = roomOfNode(e.node.id)
      if (spot) select({ kind: 'spot', id: spot })
      else if (room) select({ kind: 'room', id: room })
    }

    const onDown = (e: NodeEvent) => {
      dragged = false
      const id = spotOfNode(e.node.id)
      const { selection, design, flat: imported, items, guest } = useStore.getState()
      if (guest) return
      const spot = design?.spots.find((s) => s.id === id)
      if (!id || !spot || !design || !imported) return
      const flat = shaped(imported, design)
      if (view !== 'plan' && !(selection?.kind === 'spot' && selection.id === id)) return
      e.stopPropagation()

      const start = new Vector3(...e.position)
      const plane = new Plane(new Vector3(0, 1, 0), -start.y)
      const ray = new Raycaster()
      const orbit = controls as unknown as Controls | null
      if (orbit) orbit.enabled = false
      let to: Pick<Spot, 'position' | 'rotation'> | null = null
      const down = { x: e.nativeEvent.nativeEvent.clientX, y: e.nativeEvent.nativeEvent.clientY }
      const live = useLiveNodeOverrides.getState()
      const moving = [id, ...standingOn(design, id).map((s) => s.id)]

      const onMove = (event: PointerEvent) => {
        if (!dragged && Math.hypot(event.clientX - down.x, event.clientY - down.y) < 4) return
        if (!dragged) {
          // Claude may have removed it since the button went down.
          if (!useStore.getState().design?.spots.some((s) => s.id === id)) return
          dragged = true
          select({ kind: 'spot', id })
          useViewer.getState().setInputDragging(true)
        }
        const box = gl.domElement.getBoundingClientRect()
        ray.setFromCamera(
          new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2),
          camera,
        )
        const at = ray.ray.intersectPlane(plane, new Vector3())
        if (!at) return
        const wanted: Point = [spot.position[0] + (at.x - start.x) * 1000, spot.position[1] + (at.z - start.z) * 1000]
        to = event.altKey
          ? { position: [Math.round(wanted[0]), Math.round(wanted[1])], rotation: spot.rotation }
          : settle(spot, wanted, flat, design, items)
        const next = place(design, id, to)
        for (const s of next.spots) {
          if (!moving.includes(s.id)) continue
          const item = itemOf(s, items)
          const y = item?.mount === 'ceiling' ? flat.ceilingHeight : baseHeight(s, next, items)
          live.set(spotNodeId(s.id), {
            position: [metres(s.position[0]), metres(y), metres(s.position[1])],
            rotation: [0, (-s.rotation * Math.PI) / 180, 0],
          })
        }
        useStore.setState({ dragged: next })
        invalidate()
      }
      const finish = (save: boolean) => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('keydown', onKey)
        if (save && dragged && to) moveSpot(id, to)
        useStore.setState({ dragged: null })
        // The saved position reaches the scene in an effect, so drop the live one after that.
        requestAnimationFrame(() => {
          for (const m of moving) live.clear(spotNodeId(m))
          invalidate()
        })
        setTimeout(() => {
          if (orbit) orbit.enabled = true
          useViewer.getState().setInputDragging(false)
        })
      }
      const onUp = () => finish(true)
      const onKey = (event: KeyboardEvent) => event.key === 'Escape' && finish(false)
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('keydown', onKey)
    }

    const onHover = (e: NodeEvent) => {
      const id = spotOfNode(e.node.id)
      if (id) useStore.setState({ pointingAt: id })
      gl.domElement.style.cursor = id ? 'pointer' : ''
    }
    const onLeave = (e: NodeEvent) => {
      if (spotOfNode(e.node.id) === useStore.getState().pointingAt) useStore.setState({ pointingAt: null })
      gl.domElement.style.cursor = ''
    }

    emitter.on('node:click' as never, onClick as never)
    emitter.on('node:pointerdown' as never, onDown as never)
    emitter.on('node:enter' as never, onHover as never)
    emitter.on('node:leave' as never, onLeave as never)
    return () => {
      emitter.off('node:click' as never, onClick as never)
      emitter.off('node:pointerdown' as never, onDown as never)
      emitter.off('node:enter' as never, onHover as never)
      emitter.off('node:leave' as never, onLeave as never)
      gl.domElement.style.cursor = ''
    }
  }, [view, placing, camera, gl, controls, invalidate])
  return null
}
