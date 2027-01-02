"""Shared helpers for building Unflat furniture in Blender.

Sizes are millimetres here and metres in Blender and GLB. Every item stands on z = 0, is centred on
the origin and faces -Y in Blender, which is +Z in GLB.

Each paintable part uses one material named `slot_<part>`, which Pascal exposes as a slot, and
carries the name of its default finish. The app supplies the textures, so models hold flat colours
and share textures instead of each embedding a copy. UVs are 1 unit per metre and U runs along the
wood grain.
"""

import json
import math
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path

import bpy  # Must come first: as a plain Python module, bpy provides bmesh and mathutils.

import bmesh
from mathutils import Matrix, Vector

# name: (sRGB hex, roughness, metalness, opacity). Colours match the app's finish library.
FINISHES = {
    "oak-light": ("#dcbf97", 0.48, 0, 1),
    "oak-white": ("#e8dac2", 0.5, 0, 1),
    "ash-pale": ("#ecdfc8", 0.48, 0, 1),
    "lacquer-white": ("#f4f2ed", 0.45, 0, 1),
    "lacquer-warm": ("#e9e2d5", 0.5, 0, 1),
    "linen-white": ("#f6f2ea", 0.95, 0, 1),
    "linen-oatmeal": ("#ebe2d2", 0.95, 0, 1),
    "linen-stone": ("#c4bbad", 0.95, 0, 1),
    "linen-sage": ("#b3baa4", 0.95, 0, 1),
    "linen-clay": ("#cda58a", 0.95, 0, 1),
    "boucle-cream": ("#f3ecdf", 1.0, 0, 1),
    "terry-white": ("#f6f2ea", 1.0, 0, 1),
    "wool-grey": ("#c8c5bf", 1.0, 0, 1),
    "wool-cream": ("#f0e9da", 1.0, 0, 1),
    "jute": ("#d6bd95", 1.0, 0, 1),
    "papercord": ("#e0cba6", 0.9, 0, 1),
    "leather-tan": ("#b98a5e", 0.55, 0, 1),
    "plaster": ("#ece6da", 0.95, 0, 1),
    "ceramic-white": ("#f3f1ec", 0.25, 0, 1),
    "ceramic-stone": ("#b7ab9a", 0.8, 0, 1),
    "stone-light": ("#dcd6cb", 0.4, 0, 1),
    "paper": ("#f7f1e3", 0.9, 0, 1),
    "metal-black": ("#2b2a28", 0.5, 0.6, 1),
    "marble": ("#f2f0ec", 0.25, 0, 1),
    "terrazzo": ("#efebe4", 0.35, 0, 1),
    "steel": ("#c4c5c4", 0.35, 0.4, 1),
    "metal-brushed": ("#c4c5c4", 0.35, 0.4, 1),
    "metal-white": ("#efeeea", 0.45, 0.1, 1),
    "chrome": ("#d5d7d8", 0.12, 1, 1),
    "brass": ("#b59a66", 0.35, 1, 1),
    "plastic-dark": ("#35353a", 0.6, 0, 1),
    "screen": ("#0d0e10", 0.15, 0, 1),
    "glass": ("#dfe8e6", 0.05, 0, 0.25),
    "glass-frosted": ("#eef1ef", 0.6, 0, 0.7),
    "sheer": ("#f8f5ee", 0.95, 0, 1),
    "mirror": ("#e8ecec", 0.02, 1, 1),
    "leaf": ("#7f8f63", 0.7, 0, 1),
    "bark": ("#8d7a63", 0.9, 0, 1),
    "soil": ("#5b4b3c", 1.0, 0, 1),
}


@dataclass
class Item:
    """One furniture item. `size` is the locked width, depth, height in mm."""

    id: str
    name: str
    category: str
    size: tuple[int, int, int]
    # Spots this can fill, such as "sofa". Items sharing one can be swapped for each other.
    fits: list[str]
    mount: str = "floor"  # floor, wall or ceiling
    # Height in mm at which other things can stand on it.
    surface: int | None = None
    # Lamps only: bulb offset in mm from the origin, as (x, y, z) in Blender axes.
    light: tuple[int, int, int] | None = None
    note: str = ""
    slots: dict[str, str] = field(default_factory=dict)


def mm(value):
    return value / 1000


def _vec(values):
    return Vector([mm(v) for v in values])


# --- Scene and materials ---------------------------------------------------------------------


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _linear(hex_colour):
    out = []
    for i in (1, 3, 5):
        c = int(hex_colour[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def slot(part, finish):
    """Return the material for a paintable part, creating it the first time."""
    name = f"slot_{part}"
    existing = bpy.data.materials.get(name)
    if existing:
        if existing["finish"] != finish:
            raise ValueError(f"{name} already uses {existing['finish']}, not {finish}")
        return existing
    colour, rough, metal, opacity = FINISHES[finish]
    material = bpy.data.materials.new(name)
    material["finish"] = finish
    material.use_nodes = True
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*_linear(colour), 1)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Alpha"].default_value = opacity
    return material


# --- Meshes ----------------------------------------------------------------------------------


def _object(name, bm, material):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def apply_modifiers(obj):
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
    old = obj.data
    obj.modifiers.clear()
    obj.data = mesh
    bpy.data.meshes.remove(old)
    return obj


def smooth(obj, angle=35):
    """Smooth shading that keeps edges sharper than `angle` degrees."""
    mesh = obj.data
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(angle))
    return obj


def bevel(obj, radius, segments=3):
    """Round every hard edge by `radius` mm."""
    if radius > 0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = mm(radius)
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
        mod.harden_normals = False
        apply_modifiers(obj)
    return smooth(obj, 50)


def uv(obj, grain="x"):
    """Box-project UVs at 1 unit per metre with U along `grain` ('x', 'y' or 'z').

    Call it before rotating the object, so the grain follows the part.
    """
    g = "xyz".index(grain)
    mesh = obj.data
    layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    # Shift each part so identical boards do not show identical grain.
    seed = sum(ord(c) * (i + 1) for i, c in enumerate(obj.name))
    du, dv = (seed * 0.137) % 1, (seed * 0.311) % 1
    for poly in mesh.polygons:
        n = [abs(c) for c in poly.normal]
        axis = n.index(max(n))
        rest = [a for a in range(3) if a != axis]
        u, v = (g, next(a for a in rest if a != g)) if g in rest else rest
        for loop in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop].vertex_index].co
            layer.data[loop].uv = (co[u] + du, co[v] + dv)
    return obj


def place(obj, at=(0, 0, 0), rot=(0, 0, 0)):
    """Rotate by degrees about X, Y, Z, then move by mm, and bake it into the mesh."""
    turn = Matrix.Identity(4)
    for axis, degrees in zip("XYZ", rot):
        turn = Matrix.Rotation(math.radians(degrees), 4, axis) @ turn
    obj.data.transform(Matrix.Translation(_vec(at)) @ turn)
    obj.data.update()
    return obj


def box(name, size, at, material, radius=2, grain=None, rot=(0, 0, 0), segments=3):
    """A board or block. `at` is the centre of its bottom face. The grain follows the longest side."""
    w, d, h = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=_vec(size), verts=bm.verts)
    obj = _object(name, bm, material)
    bevel(obj, min(radius, min(size) * 0.49), segments)
    uv(obj, grain or "xyz"[[w, d, h].index(max(size))])
    # Rotate about the centre so `at` stays predictable.
    return place(obj, (at[0], at[1], at[2] + h / 2), rot)


def cylinder(name, radius, height, at, material, top=None, edge=2, rot=(0, 0, 0), sides=48, grain="z"):
    """A round leg, disc or cone. `at` is the centre of its bottom face; `top` tapers it."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        segments=sides,
        radius1=mm(radius),
        radius2=mm(radius if top is None else top),
        depth=mm(height),
    )
    obj = _object(name, bm, material)
    bevel(obj, min(edge, height * 0.45), 2)
    uv(obj, grain)
    return place(obj, (at[0], at[1], at[2] + height / 2), rot)


def lathe(name, profile, at, material, sides=64, rot=(0, 0, 0)):
    """Spin a profile of (radius, height) points in mm around Z: vases, lamps, bowls, stools."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 0.01:
            rings.append([bm.verts.new((0, 0, mm(z)))])
        else:
            rings.append(
                [
                    bm.verts.new(
                        (
                            mm(r) * math.cos(2 * math.pi * i / sides),
                            mm(r) * math.sin(2 * math.pi * i / sides),
                            mm(z),
                        )
                    )
                    for i in range(sides)
                ]
            )
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            corners = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            unique = list(dict.fromkeys(corners))
            if len(unique) > 2:
                bm.faces.new(unique)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _object(name, bm, material)
    smooth(obj, 40)
    uv(obj, "z")
    return place(obj, at, rot)


def slab(name, outline, height, at, material, radius=3, grain="x", rot=(0, 0, 0)):
    """Extrude a closed outline of (x, y) points in mm: round, pebble or cut-corner tops."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((mm(x), mm(y), 0)) for x, y in outline])
    made = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [v for v in made["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, mm(height)), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _object(name, bm, material)
    bevel(obj, min(radius, height * 0.49), 3)
    uv(obj, grain)
    return place(obj, at, rot)


def rounded_rect(width, depth, radius, steps=10):
    """Outline for `slab`: a rectangle with rounded corners, centred on the origin."""
    radius = min(radius, width / 2, depth / 2)
    points = []
    for cx, cy, start in (
        (width / 2 - radius, depth / 2 - radius, 0),
        (-width / 2 + radius, depth / 2 - radius, 90),
        (-width / 2 + radius, -depth / 2 + radius, 180),
        (width / 2 - radius, -depth / 2 + radius, 270),
    ):
        for i in range(steps + 1):
            a = math.radians(start + 90 * i / steps)
            points.append((cx + radius * math.cos(a), cy + radius * math.sin(a)))
    # Drop repeats where two corners meet, as on a full circle.
    unique = []
    for p in points:
        if not unique or math.dist(p, unique[-1]) > 0.01:
            unique.append(p)
    if math.dist(unique[0], unique[-1]) <= 0.01:
        unique.pop()
    return unique


def tube(name, points, radius, material, closed=False, radii=None, sides=12, curved=True):
    """A rod through (x, y, z) points in mm: bent legs, arms, cables, rims. `radii` tapers it."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = mm(radius)
    curve.bevel_resolution = max(1, sides // 4 - 1)
    curve.use_fill_caps = True
    curve.resolution_u = 10
    line = curve.splines.new("BEZIER" if curved else "POLY")
    if curved:
        line.bezier_points.add(len(points) - 1)
        for i, (p, q) in enumerate(zip(line.bezier_points, points)):
            p.co = _vec(q)
            p.handle_left_type = p.handle_right_type = "AUTO"
            p.radius = radii[i] / radius if radii else 1
    else:
        line.points.add(len(points) - 1)
        for i, (p, q) in enumerate(zip(line.points, points)):
            p.co = (*_vec(q), 1)
            p.radius = radii[i] / radius if radii else 1
    line.use_cyclic_u = closed
    holder = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(holder)
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(holder.evaluated_get(graph))
    bpy.data.objects.remove(holder)
    bpy.data.curves.remove(curve)
    mesh.materials.clear()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    smooth(obj, 50)
    span = [max(p[i] for p in points) - min(p[i] for p in points) for i in range(3)]
    return uv(obj, "xyz"[span.index(max(span))])


def cushion(name, size, at, material, radius=45, puff=14, rot=(0, 0, 0), cuts=14):
    """A boxed seat or back cushion with soft edges. It stays inside `size`.

    `puff` is how much each face swells towards its middle. `at` is the centre of the bottom face.
    """
    w, d, h = size
    inner = [max(s - 2 * puff, s * 0.6) for s in size]
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=_vec(inner), verts=bm.verts)
    obj = _object(name, bm, material)
    bevel(obj, min(radius, min(inner) * 0.48), 5)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # Only the flat faces are big enough to need cutting up before they can swell.
    long_edges = [e for e in bm.edges if e.calc_length() > mm(max(inner)) / cuts]
    bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=cuts, use_grid_fill=True)
    half = [mm(s) / 2 for s in inner]
    for v in bm.verts:
        n = [v.co[i] / half[i] for i in range(3)]
        for i in range(3):
            a, b = [abs(n[k]) for k in range(3) if k != i]
            v.co[i] += math.copysign(mm(size[i] - inner[i]) / 2, n[i]) * abs(n[i]) ** 6 * (
                (1 - a**2.5) * (1 - b**2.5)
            )
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.shade_smooth()
    uv(obj, "x")
    return place(obj, (at[0], at[1], at[2] + h / 2), rot)


def pillow(name, size, at, material, rot=(0, 0, 0), cuts=24, sag=0.0):
    """A scatter or bed pillow with pinched seams. `size` is width, depth, thickness when flat."""
    w, d, h = [mm(s) for s in size]
    bm = bmesh.new()
    grid = {}
    for side in (1, -1):
        for i in range(cuts + 1):
            for j in range(cuts + 1):
                u, v = 2 * i / cuts - 1, 2 * j / cuts - 1
                rim = i in (0, cuts) or j in (0, cuts)
                if rim and side < 0:
                    grid[side, i, j] = grid[1, i, j]
                    continue
                swell = (max(0, 1 - u**2) * max(0, 1 - v**2)) ** 0.42
                # Pull the edges in between the corners, as stuffing does.
                x = u * w / 2 * (1 - 0.06 * (1 - v**2) * abs(u) ** 3)
                y = v * d / 2 * (1 - 0.06 * (1 - u**2) * abs(v) ** 3)
                z = side * h / 2 * swell * (1 - sag * v)
                grid[side, i, j] = bm.verts.new((x, y, z))
        for i in range(cuts):
            for j in range(cuts):
                quad = [grid[side, i, j], grid[side, i + 1, j], grid[side, i + 1, j + 1], grid[side, i, j + 1]]
                bm.faces.new(quad if side > 0 else quad[::-1])
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    uv(obj, "x")
    return place(obj, (at[0], at[1], at[2] + size[2] / 2), rot)


def mirrored(build, *args, **kwargs):
    """Call `build(sign, ...)` for the left (-1) and right (+1) side."""
    return [build(sign, *args, **kwargs) for sign in (-1, 1)]


# --- Finishing -------------------------------------------------------------------------------


def _bounds():
    points = [
        obj.matrix_world @ v.co
        for obj in bpy.context.scene.objects
        if obj.type == "MESH"
        for v in obj.data.vertices
    ]
    low = [min(p[i] for p in points) * 1000 for i in range(3)]
    high = [max(p[i] for p in points) * 1000 for i in range(3)]
    return low, high


def check(item, tolerance=3):
    """Stop if the model does not fill its locked size, or is not centred on the origin."""
    low, high = _bounds()
    if "ceiling-fan" in item.fits:
        # A fan's size is the circle its blades sweep, which they cannot fill standing still.
        reach = 1000 * max(math.hypot(*v.co.xy) for o in bpy.context.scene.objects for v in o.data.vertices)
        low[:2], high[:2] = [-reach] * 2, [reach] * 2
    base = {"floor": 0, "wall": 0, "ceiling": -item.size[2]}[item.mount]
    want_low = [-item.size[0] / 2, -item.size[1] / 2, base]
    if item.mount == "wall":
        # Wall items have their back on y = 0 and come out towards -Y.
        want_low[1] = -item.size[1]
    want_high = [a + b for a, b in zip(want_low, item.size)]
    off = max(abs(a - b) for a, b in zip([*low, *high], [*want_low, *want_high]))
    if off > tolerance:
        raise SystemExit(
            f"{item.id}: off by {off:.0f} mm.\n"
            f"  wanted {[round(v) for v in want_low]} to {[round(v) for v in want_high]}\n"
            f"  got    {[round(v) for v in low]} to {[round(v) for v in high]}"
        )


def _join(item):
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = item.id
    return obj


def _use_gpu(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "HIP", "CUDA", "METAL"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        found = [d for d in prefs.devices if d.type == kind]
        if found:
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            return


def render(item, path, view=(-0.75, -1.0, 0.5), size=(900, 675), samples=48, backdrop=True):
    """Render the finished model. `view` is the direction from the model to the camera."""
    scene = bpy.context.scene
    bpy.ops.preferences.addon_enable(module="cycles")
    scene.render.engine = "CYCLES"
    _use_gpu(scene)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.film_transparent = not backdrop
    scene.render.image_settings.file_format = "WEBP" if str(path).endswith(".webp") else "PNG"
    scene.render.image_settings.color_mode = "RGB" if backdrop else "RGBA"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.35
    low, high = [Vector([mm(v) for v in side]) for side in _bounds()]
    centre, reach = (low + high) / 2, (high - low).length / 2
    extras = []

    world = bpy.data.worlds.new("studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 0.98, 0.95, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.7
    scene.world = world

    sun = bpy.data.lights.new("key", "AREA")
    sun.energy = 90 * reach**2
    sun.size = 2.2 * reach
    key = bpy.data.objects.new("key", sun)
    key.location = centre + Vector((-1.6, -1.4, 2.2)) * reach
    key.rotation_euler = (centre - key.location).to_track_quat("-Z", "Y").to_euler()

    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens = 70
    camera.data.clip_end = 100
    camera.location = centre + Vector(view).normalized() * reach * 4.9
    camera.rotation_euler = (centre - camera.location).to_track_quat("-Z", "Y").to_euler()
    for obj in (key, camera):
        scene.collection.objects.link(obj)
        extras.append(obj)
    scene.camera = camera
    if backdrop:
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, size=40 * reach)
        floor = _object("backdrop", bm, bpy.data.materials.new("backdrop"))
        floor.location.z = low.z - 0.001
        extras.append(floor)
    path = Path(path).resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    for obj in extras:
        bpy.data.objects.remove(obj)


def export(item, folder):
    """Check, join and save `<folder>/<id>.glb` and `<id>.json`. Returns the item's metadata."""
    check(item)
    obj = _join(item)
    item.slots = {
        m.name.removeprefix("slot_"): m["finish"] for m in obj.data.materials if m.name.startswith("slot_")
    }
    folder = Path(folder).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{item.id}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_extras=True,
        export_apply=True,
        export_yup=True,
        export_animations=False,
        export_materials="EXPORT",
    )
    data = asdict(item)
    data["triangles"] = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    data["bytes"] = path.stat().st_size
    about = folder / f"{item.id}.json"
    if about.exists():
        # The shop link and price are typed in the app, so rebuilding a piece must keep them.
        before = json.loads(about.read_text(encoding="utf-8"))
        data |= {key: before[key] for key in ("link", "price") if key in before}
    about.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"{item.id}: {data['triangles']} triangles, {data['bytes'] // 1024} KB")
    return data


# Filled by @furniture. Maps an item ID to (item, build function).
CATALOGUE = {}


def furniture(**fields):
    """Register a function that builds one item: `@furniture(id=..., name=..., ...)`."""

    def register(build):
        item = Item(**fields)
        if item.id in CATALOGUE:
            raise ValueError(f"Two items use the ID {item.id}")
        CATALOGUE[item.id] = (item, build)
        return build

    return register


def script_args():
    """Arguments after `--` under Blender, or all of them under plain Python."""
    return sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
