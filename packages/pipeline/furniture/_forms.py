"""Extra shapes shared by the seating, living, lighting and decor modules.

The leading underscore keeps `build.py` from loading this as a catalogue module.
"""

import math

import bmesh
import bpy
from mathutils import Vector

import kit
from kit import _object, mm, place, smooth, uv


def skin(name, rings, material, caps=True, grain="z", angle=50):
    """Join closed rings of (x, y, z) points in mm, each with the same number of points."""
    bm = bmesh.new()
    made = [[bm.verts.new([mm(c) for c in p]) for p in ring] for ring in rings]
    count = len(rings[0])
    for a, b in zip(made, made[1:]):
        for i in range(count):
            j = (i + 1) % count
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if caps:
        bm.faces.new(made[0][::-1])
        bm.faces.new(made[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return uv(smooth(_object(name, bm, material), angle), grain)


def follow(obj, rings):
    """Run the grain along a part made of `rings`, whichever way it bends. Projected grain would cross it in hoops."""
    mesh, layer = obj.data, obj.data.uv_layers.active
    count = len(rings[0])
    middles = [sum((Vector(p) for p in ring), Vector()) / count for ring in rings]
    along = [0.0]
    for a, b in zip(middles, middles[1:]):
        along.append(along[-1] + (b - a).length)
    widest = max(rings, key=lambda ring: math.dist(ring[0], ring[count // 2]))
    around = [0.0]
    for i in range(count):
        around.append(around[-1] + math.dist(widest[i], widest[(i + 1) % count]))
    seed = sum(ord(c) * (i + 1) for i, c in enumerate(obj.name))
    du, dv = (seed * 0.137) % 1, (seed * 0.311) % 1
    for poly in mesh.polygons:
        if len(poly.vertices) != 4:
            continue
        spots = [divmod(v, count) for v in poly.vertices]
        wraps = max(k for _, k in spots) - min(k for _, k in spots) > 1
        for loop, (ring, k) in zip(poly.loop_indices, spots):
            layer.data[loop].uv = (mm(along[ring]) + du, mm(around[count if wraps and k == 0 else k]) + dv)
    return obj


def sheet(name, rows, material):
    """An open surface through rows of (x, y, z) points in mm, seen only from its front.

    U and V follow the surface, so a weave does not stretch where the sheet folds.
    """
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    grid = [[bm.verts.new([mm(c) for c in p]) for p in row] for row in rows]
    across = [0]
    for p, q in zip(rows[0], rows[0][1:]):
        across.append(across[-1] + math.dist(p, q) / 1000)
    down = [0]
    for a, b in zip(rows, rows[1:]):
        down.append(down[-1] + math.dist(a[0], b[0]) / 1000)
    for i in range(len(rows) - 1):
        for j in range(len(rows[0]) - 1):
            spots = ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))
            face = bm.faces.new([grid[r][c] for r, c in spots])
            for loop, (r, c) in zip(face.loops, spots):
                loop[layer].uv = (across[c], down[r])
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    return obj


def both_sides(obj):
    """Give an open surface a back. The app only draws the front of a face, so cloth and leaves need one."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    back = bmesh.ops.duplicate(bm, geom=[*bm.verts, *bm.edges, *bm.faces])["geom"]
    bmesh.ops.reverse_faces(bm, faces=[g for g in back if isinstance(g, bmesh.types.BMFace)])
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def rod(name, a, b, material, r1, r2=None, sides=18, edge=2):
    """A straight round bar from `a` to `b` in mm, tapering from radius `r1` to `r2`."""
    r2 = r1 if r2 is None else r2
    start, end = Vector(a), Vector(b)
    axis = (end - start).normalized()
    length = (end - start).length
    side = axis.orthogonal().normalized()
    other = axis.cross(side)
    stops = [(0, r1 - edge), (edge, r1), (length - edge, r2), (length, r2 - edge)]
    rings = []
    for along, r in stops:
        middle = start + axis * along
        turns = [2 * math.pi * i / sides for i in range(sides)]
        rings.append([middle + (side * math.cos(t) + other * math.sin(t)) * r for t in turns])
    return follow(skin(name, rings, material), rings)


def rim(name, outer, inner, depth, material, radius=2, at=(0, 0, 0), rot=(0, 0, 0), grain="y"):
    """A flat frame between two outlines with the same number of (x, y) points, `depth` mm thick."""
    r = min(radius, depth * 0.45)

    def between(k):
        return [(x + (u - x) * k, y + (v - y) * k) for (x, y), (u, v) in zip(outer, inner)]

    # Bevel by stepping in from each edge by a share of the frame's own width.
    share = r / max(math.dist(p, q) for p, q in zip(outer, inner))
    edge_in, edge_out = between(share), between(1 - share)
    loop = [(outer, r), (outer, depth - r), (edge_in, depth), (edge_out, depth)]
    loop += [(inner, depth - r), (inner, r), (edge_out, 0), (edge_in, 0), (outer, r)]
    rings = [[(x, y, z) for x, y in outline] for outline, z in loop]
    obj = skin(name, rings, material, caps=False, grain=grain, angle=30)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return place(obj, at, rot)


def reeds(name, width, height, material, at, pitch=16, depth=8, steps=5):
    """A tambour panel of half-round vertical strips facing -Y. `at` is the bottom middle of its back."""
    count = max(1, round(width / pitch))
    pitch = width / count
    line = []
    for i in range(count):
        for k in range(steps + 1):
            t = math.pi * k / steps
            x = -width / 2 + pitch * (i + 0.5 - 0.46 * math.cos(t))
            line.append((x, -depth * (0.25 + 0.75 * math.sin(t) ** 0.8)))
    line = [(-width / 2, 0), *line, (width / 2, 0)]
    rings = [[(x, y, z) for x, y in line] for z in (0, height)]
    return place(skin(name, rings, material, angle=50), at)


def superellipse(rx, ry, power=2.6, sides=64):
    """An outline between an ellipse (2) and a rounded rectangle (4 and up)."""
    points = []
    for i in range(sides):
        c, s = math.cos(2 * math.pi * i / sides), math.sin(2 * math.pi * i / sides)
        points.append(
            (
                rx * math.copysign(abs(c) ** (2 / power), c),
                ry * math.copysign(abs(s) ** (2 / power), s),
            )
        )
    return points


def dome(outline, height, name, material, at, edge=30, puff=12, grain="x", steps=5):
    """A cushion or thick top with any convex outline, soft edges and a swelling top face."""
    edge = min(edge, height * 0.48)
    rings = []
    for k in range(steps + 1):
        t = math.pi / 2 * k / steps
        rings.append((edge * (1 - math.sin(t)), edge * (1 - math.cos(t))))
    lower = [(inset, z) for inset, z in rings]
    upper = [(inset, height - puff - z) for inset, z in reversed(rings)]
    # Close the top with shrinking rings so it can swell.
    reach = min(math.hypot(x, y) for x, y in outline)
    for k in range(1, 5):
        t = k / 5
        upper.append((edge + (reach - edge) * t, height - puff + puff * (1 - (1 - t) ** 2.2)))
    loops = []
    for inset, z in lower + upper:
        loops.append([(x * (1 - inset / math.hypot(x, y)), y * (1 - inset / math.hypot(x, y)), z) for x, y in outline])
    return place(skin(name, loops, material, grain=grain, angle=60), at)


def flow(profile, gap):
    """Turn a rough (radius, height) profile into a smooth curve through the same points.

    Points set close together still make a crisp corner, such as a foot or a lip. `gap` is the
    longest step in mm.
    """
    out = [profile[0]]
    for i, (b, c) in enumerate(zip(profile, profile[1:])):
        run = math.dist(b, c)
        steps = max(1, math.ceil(run / gap)) if min(b[0], c[0]) > 0 else 1
        a = profile[i - 1] if i else b
        d = profile[i + 2] if i + 2 < len(profile) else c
        # Slopes are scaled to this step's length, so uneven spacing cannot overshoot.
        into = [(c[k] - a[k]) / (math.dist(a, b) + run) * run for k in (0, 1)]
        away = [(d[k] - b[k]) / (run + math.dist(c, d)) * run for k in (0, 1)]
        for n in range(1, steps + 1):
            t = n / steps
            h1, h2 = 2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t
            h3, h4 = 1 - h1, t**3 - t**2
            out.append(tuple(max(0, h1 * b[k] + h2 * into[k] + h3 * c[k] + h4 * away[k]) for k in (0, 1)))
    return out


def stretch(objects, low, high):
    """Scale parts about the origin so they reach exactly from `low` to `high` in mm.

    Each direction scales on its own, so a trunk or stem at the origin stays put. Parts must start
    on z = `low[2]`.
    """
    points = [v.co for o in objects for v in o.data.vertices]
    least = [min(p[i] for p in points) * 1000 for i in range(3)]
    most = [max(p[i] for p in points) * 1000 for i in range(3)]
    for co in points:
        for i in (0, 1):
            co[i] *= high[i] / most[i] if co[i] > 0 else low[i] / least[i]
        co[2] = mm(low[2]) + (co[2] - mm(least[2])) * (high[2] - low[2]) / (most[2] - least[2])
    for o in objects:
        o.data.update()


def fit(item, most=0.04):
    """Take up the last few millimetres left by tilted or curved parts, so the locked size is exact."""
    low, high = kit._bounds()
    base = {"floor": 0, "wall": 0, "ceiling": -item.size[2]}[item.mount]
    want = [-item.size[0] / 2, -item.size[1] if item.mount == "wall" else -item.size[1] / 2, base]
    scale = [size / (b - a) for size, a, b in zip(item.size, low, high)]
    if any(abs(s - 1) > most for s in scale):
        got = [round(b - a) for a, b in zip(low, high)]
        raise SystemExit(f"{item.id}: {got} is too far from {list(item.size)} to nudge")
    for obj in bpy.context.scene.objects:
        for v in obj.data.vertices:
            for i in range(3):
                v.co[i] = mm(want[i]) + (v.co[i] - mm(low[i])) * scale[i]
        obj.data.update()
