"""Parts shared by the dining, bedroom, storage and study furniture. Sizes are millimetres."""

import math

import bmesh
from mathutils import Vector

from furniture._forms import follow
from kit import _object, _vec, bevel, box, lathe, mm, rounded_rect, slab, smooth, uv


def loft(name, rings, material, grain="z", angle=40, loop=False):
    """Skin a run of rings that each hold the same number of (x, y, z) points, and cap the ends."""
    bm = bmesh.new()
    made = [[bm.verts.new(_vec(p)) for p in ring] for ring in rings]
    pairs = list(zip(made, made[1:])) + ([(made[-1], made[0])] if loop else [])
    for a, b in pairs:
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if not loop:
        bm.faces.new(made[0])
        bm.faces.new(made[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _object(name, bm, material)
    smooth(obj, angle)
    return uv(obj, grain)


def spline(values, t):
    """Catmull-Rom through evenly spaced values (numbers or Vectors), with t from 0 to 1."""
    if len(values) == 2:
        return values[0] + (values[1] - values[0]) * t
    at = min(t, 0.999999) * (len(values) - 1)
    i, f = int(at), at - int(at)
    p1, p2 = values[i], values[i + 1]
    p0 = values[i - 1] if i else p1 + (p1 - p2)
    p3 = values[i + 2] if i + 2 < len(values) else p2 + (p2 - p1)
    return (p1 * 2 + (p2 - p0) * f + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * f**2 + (p1 * 3 - p0 - p2 * 3 + p3) * f**3) * 0.5


def _ring(width, depth, radius, steps):
    if radius is None:
        n = 4 * (steps + 1)
        angles = [2 * math.pi * i / n for i in range(n)]
        return [(width / 2 * math.cos(a), depth / 2 * math.sin(a)) for a in angles]
    return rounded_rect(width, depth, min(radius, 0.49 * width, 0.49 * depth), steps)


def sweep(name, points, width, depth, material, radius=None, up=(0, 0, 1), end=3, steps=3, per=6, grain="x"):
    """Run a soft-edged section along a smooth path: legs, bent rails, spindles.

    `width` lies across the path and `depth` lies along `up`. Either can be a list with one value for
    each point. Without a `radius` the section is an ellipse. `end` rounds the two ends.
    """
    path = [Vector(p) for p in points]
    widths = width if isinstance(width, (list, tuple)) else [width] * len(path)
    depths = depth if isinstance(depth, (list, tuple)) else [depth] * len(path)
    count = 1 if len(path) == 2 else per * (len(path) - 1)
    length = sum((b - a).length for a, b in zip(path, path[1:]))
    nip = end / length
    samples = [(nip * (1 - math.cos(a)), end * (1 - math.sin(a))) for a in (0, math.pi / 6, math.pi / 3)]
    middle = [(i / count, 0) for i in range(1, count) if nip < i / count < 1 - nip]
    samples = samples + [(nip, 0)] + middle + [(1 - nip, 0)] + [(1 - t, inset) for t, inset in reversed(samples)]
    rings = []
    for t, inset in samples:
        centre = spline(path, t)
        along = (spline(path, min(1, t + 0.01)) - spline(path, max(0, t - 0.01))).normalized()
        normal = Vector(up)
        normal = (normal - along * normal.dot(along)).normalized()
        side = along.cross(normal)
        w, d = spline(widths, t) - 2 * inset, spline(depths, t) - 2 * inset
        corner = None if radius is None else max(0.5, radius - inset)
        ring = [centre + side * a + normal * b for a, b in _ring(w, d, corner, steps)]
        # Leaning legs are cut level with the floor.
        rings.append([Vector((p.x, p.y, max(p.z, 0))) for p in ring])
    return follow(loft(name, rings, material, grain, 50), rings)


def leg(name, top, foot, size, taper, material, radius=None, end=3):
    """A straight tapered leg between two (x, y, z) points."""
    return sweep(name, [top, foot], [size, taper], [size, taper], material, radius, (0, 1, 0), end, 6, grain="z")


def shell(name, surface, thickness, material, nu=24, nv=24, radius=None, grain="x"):
    """Give thickness to a hard `surface(u, v)`, which maps -1..1 to an (x, y, z) point."""
    bm = bmesh.new()
    grid = [[bm.verts.new(_vec(surface(2 * i / nu - 1, 2 * j / nv - 1))) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    obj = _object(name, bm, material)
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = mm(thickness)
    mod.offset = 0
    bevel(obj, thickness * 0.3 if radius is None else radius, 3)
    smooth(obj, 60)
    return uv(obj, grain)


def squircle(u, v, power=4):
    """Map the square -1..1 onto a rounder outline. A power of 2 gives a circle and 8 a soft square."""
    m = max(abs(u), abs(v))
    if m < 1e-6:
        return 0.0, 0.0
    scale = (abs(u / m) ** power + abs(v / m) ** power) ** (-1 / power)
    return u * scale, v * scale


def padded(name, rows, thickness, material, underside=True, step=None, grain="x"):
    """Give a sheet, held as rows of (x, y, z) points, a soft body with a fully rounded rim.

    The rows are its middle. Without an `underside` only a strip of it is made, for cloth that lies on
    something. `step` is the cloth's grid size, for UVs that follow the cloth.
    """
    rows = [[Vector(p) for p in row] for row in rows]
    last_r, last_c = len(rows) - 1, len(rows[0]) - 1
    half = thickness / 2
    normal, away, outer, flat = {}, {}, {}, {}
    bm = bmesh.new()
    for r in range(last_r + 1):
        for c in range(last_c + 1):
            along = (rows[min(r + 1, last_r)][c] - rows[max(r - 1, 0)][c]).normalized()
            across = (rows[r][min(c + 1, last_c)] - rows[r][max(c - 1, 0)]).normalized()
            normal[r, c] = across.cross(along).normalized()
            away[r, c] = across * ((c == last_c) - (c == 0)) + along * ((r == last_r) - (r == 0))
    # On a rounded outline the corners of the grid lie along the edge, so take them from the next cell in.
    for r, r1 in ((0, 1), (last_r, last_r - 1)):
        for c, c1 in ((0, 1), (last_c, last_c - 1)):
            normal[r, c] = normal[r1, c1]
            out = rows[r][c] - rows[r1][c1]
            away[r, c] = (out - normal[r, c] * out.dot(normal[r, c])).normalized()
    for p in normal:
        outer[p] = bm.verts.new(_vec(rows[p[0]][p[1]] + normal[p] * half))
        flat[outer[p]] = p[::-1]

    edge = [(0, c) for c in range(last_c + 1)] + [(r, last_c) for r in range(1, last_r + 1)]
    edge += [(last_r, c) for c in range(last_c - 1, -1, -1)] + [(r, 0) for r in range(last_r - 1, 0, -1)]
    rings = [[outer[p] for p in edge]]
    for angle in (36, 72, 108, 144):
        turn = math.radians(angle)
        up, out = half * math.cos(turn), half * math.sin(turn)
        rings.append([bm.verts.new(_vec(rows[p[0]][p[1]] + normal[p] * up + away[p] * out)) for p in edge])
    cells = [(r, c) for r in range(last_r) for c in range(last_c)]
    faces = [(outer[r, c], outer[r, c + 1], outer[r + 1, c + 1], outer[r + 1, c]) for r, c in cells]
    if underside:
        under = {p: bm.verts.new(_vec(rows[p[0]][p[1]] - normal[p] * half)) for p in outer}
        flat.update((vert, p[::-1]) for p, vert in under.items())
        rings.append([under[p] for p in edge])
        faces += [(under[r, c], under[r + 1, c], under[r + 1, c + 1], under[r, c + 1]) for r, c in cells]
    else:
        tuck = [(min(max(r, 2), last_r - 2), min(max(c, 2), last_c - 2)) for r, c in edge]
        rings.append([bm.verts.new(_vec(rows[r][c] - normal[r, c] * half)) for r, c in tuck])
    for a, b in zip(rings, rings[1:]):
        for i in range(len(edge)):
            k = (i + 1) % len(edge)
            faces.append((a[k], a[i], b[i], b[k]))
    layer = bm.loops.layers.uv.new("UVMap")
    for ring in rings[1:]:
        for vert, source in zip(ring, rings[0]):
            flat[vert] = flat[source]
    for corners in faces:
        for loop in bm.faces.new(corners).loops:
            if step:
                c, r = flat[loop.vert]
                loop[layer].uv = (c * step / 1000, r * step / 1000)
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    return obj if step else uv(obj, grain)


def soft_shell(name, surface, thickness, material, nu=24, nv=24, **kwargs):
    """`padded` over a surface(u, v) that maps -1..1 to an (x, y, z) point, for upholstery."""
    rows = [[surface(2 * i / nu - 1, 2 * j / nv - 1) for i in range(nu + 1)] for j in range(nv + 1)]
    return padded(name, rows, thickness, material, **kwargs)


def edged_top(name, outline, thickness, z, material, under=14, rise=None, soft=3, grain="x"):
    """A table top with a rounded upper edge and a slim look from an under-bevel.

    `outline(inset)` returns the edge drawn in by `inset` mm. `z` is the height of the upper face.
    """
    rise = thickness * 0.55 if rise is None else rise
    rings = [(under, 0), (under - 1.5, 0.8), (1, rise), (0, rise + 1.5), (0, thickness - soft)]
    rings += [(soft * (1 - math.cos(a)), thickness - soft * (1 - math.sin(a))) for a in (0.52, 1.05, 1.57)]
    base = z - thickness
    return loft(name, [[(x, y, base + dz) for x, y in outline(inset)] for inset, dz in rings], material, grain, 25)


def rect_top(name, width, depth, thickness, z, material, corner=20, **kwargs):
    def outline(inset):
        return rounded_rect(width - 2 * inset, depth - 2 * inset, corner - inset * 0.5, 6)

    return edged_top(name, outline, thickness, z, material, **kwargs)


def round_top(name, radius, thickness, z, material, **kwargs):
    def outline(inset, sides=96):
        turns = [2 * math.pi * i / sides for i in range(sides)]
        return [((radius - inset) * math.cos(a), (radius - inset) * math.sin(a)) for a in turns]

    return edged_top(name, outline, thickness, z, material, **kwargs)


def front(name, width, height, at, material, thickness=20, scoop=None, grain="x", radius=1.5):
    """A door or drawer front facing -Y. `at` is the bottom centre of its back face.

    `scoop` = (width, depth) cuts a finger pull into the top edge.
    """
    points = [(-width / 2, 0), (width / 2, 0), (width / 2, height)]
    if scoop:
        sw, sd = scoop
        for i in range(17):
            t = 1 - i / 8
            points.append((sw / 2 * t, height - sd * (0.5 + 0.5 * math.cos(math.pi * t)) ** 0.7))
    points.append((-width / 2, height))
    return slab(name, points, thickness, at, material, radius=radius, grain=grain, rot=(90, 0, 0))


def carcass(name, size, at, material, board=20, back=None, base=True, inset=0):
    """An open-fronted cabinet: two sides, a top, a bottom and a thin back."""
    w, d, h = size
    x, y, z = at
    for s in (-1, 1):
        box(f"{name}-side{s}", (board, d, h), (x + s * (w - board) / 2, y, z), material, radius=1.5, grain="z", segments=2)
    boards = [("top", z + h - board)] + ([("bottom", z)] if base else [])
    for part, level in boards:
        box(f"{name}-{part}", (w - 2 * board, d - inset, board), (x, y + inset / 2, level), material, radius=1, segments=1)
    box(f"{name}-back", (w - 2 * board, 8, h - 2 * board), (x, y + d / 2 - 12, z + board), back or material, radius=0)


def drawers(name, size, at, material, columns=1, rows=1, gap=3, scoop=(110, 18), grain="x"):
    """A grid of inset drawer fronts. `at` is the bottom centre of the opening, on its front plane."""
    w, h = size
    x, y, z = at
    each_w, each_h = (w - gap * (columns + 1)) / columns, (h - gap * (rows + 1)) / rows
    for c in range(columns):
        for r in range(rows):
            cx = x - w / 2 + gap + each_w / 2 + c * (each_w + gap)
            front(f"{name}{c}{r}", each_w, each_h, (cx, y + 19, z + gap + r * (each_h + gap)), material, 18, scoop, grain)


def books(name, widths, at, material, depth=150, heights=(210, 235, 195, 225), lean=0):
    """A row of upright books from left to right. `at` is the front-left corner on the shelf."""
    x, y, z = at
    for i, w in enumerate(widths):
        h = heights[i % len(heights)]
        d = depth - 9 * (i % 3)
        paint = material[i % len(material)] if isinstance(material, (list, tuple)) else material
        tilt = lean if i == len(widths) - 1 else 0
        shift = h / 2 * math.sin(math.radians(tilt))
        box(f"{name}{i}", (w - 1, d, h), (x + w / 2 + shift, y + d / 2, z), paint, radius=2, grain="z", rot=(0, tilt, 0), segments=1)
        x += w


def pot(name, profile, at, material, wall=5, sides=40):
    """A hollow vessel from an outer profile of (radius, height) points, listed from the foot up."""
    inside = [(max(r - wall, 0), max(z, wall)) for r, z in reversed(profile)]
    lip_r, lip_z = profile[-1]
    lip = [(lip_r - wall * 0.25, lip_z + wall * 0.35), (lip_r - wall * 0.75, lip_z + wall * 0.35)]
    return lathe(name, [(0, profile[0][1]), *profile, *lip, *inside, (0, wall)], at, material, sides)
