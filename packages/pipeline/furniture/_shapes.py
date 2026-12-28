"""Shapes shared by the kitchen, appliance and bathroom modules, in mm like the kit."""

import math

import bmesh
import bpy
from kit import _object, apply_modifiers, box, mm, place, rounded_rect, slab, smooth, tube, uv


def cell(name, x, y, z, material, radius=1.5, grain=None):
    """A block between two limits on each axis, such as `x=(-300, 300)`."""
    size = (x[1] - x[0], y[1] - y[0], z[1] - z[0])
    at = ((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, z[0])
    return box(name, size, at, material, radius=radius, grain=grain, segments=2)


def extrude_x(name, profile, width, material, x=0, radius=0, grain="z"):
    """Run a closed (y, z) profile along X, centred on `x`. The ends stay square unless `radius` is set."""
    return slab(name, profile, width, (x - width / 2, 0, 0), material, radius=radius, grain=grain, rot=(90, 0, 90))


def rounded(width, depth, radius, z, at=(0, 0), steps=6):
    """A ring for `loft`: a rounded rectangle at height `z`. Every one has the same number of points."""
    outline = rounded_rect(width, depth, min(radius, min(width, depth) * 0.498), steps)
    return [(x + at[0], y + at[1], z) for x, y in outline]


def loft(name, rings, material, caps=(True, True), angle=40, grain="x", at=(0, 0, 0), rot=(0, 0, 0)):
    """Skin a stack of closed rings of (x, y, z) points: bowls, basins, soft-cornered housings.

    Run the rings up the outside, over the rim and down the inside to get a real hollow.
    """
    bm = bmesh.new()
    skins = [[bm.verts.new([mm(c) for c in p]) for p in ring] for ring in rings]
    count = len(skins[0])
    for a, b in zip(skins, skins[1:]):
        for i in range(count):
            j = (i + 1) % count
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if caps[0]:
        bm.faces.new(skins[0][::-1])
    if caps[1]:
        bm.faces.new(skins[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _object(name, bm, material)
    smooth(obj, angle)
    uv(obj, grain)
    return place(obj, at, rot)


def cut(obj, cutter):
    """Subtract `cutter` from `obj` and remove the cutter."""
    mod = obj.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    material = obj.data.materials[0]
    apply_modifiers(obj)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    bpy.data.objects.remove(cutter)
    return smooth(obj, 40)


def bend(points, radius, steps=8):
    """Round the inner corners of a path, for bent tube. `radius` is at the centre line."""
    path = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        to_a = [p - q for p, q in zip(a, b)]
        to_c = [p - q for p, q in zip(c, b)]
        la, lc = math.hypot(*to_a), math.hypot(*to_c)
        ua, uc = [v / la for v in to_a], [v / lc for v in to_c]
        half = math.acos(max(-1, min(1, sum(p * q for p, q in zip(ua, uc))))) / 2
        reach = min(radius / math.tan(half), la * 0.499, lc * 0.499)
        r = reach * math.tan(half)
        mid = [p + q for p, q in zip(ua, uc)]
        lm = math.hypot(*mid)
        centre = [q + v / lm * r / math.sin(half) for q, v in zip(b, mid)]
        start = [q + v * reach - k for q, v, k in zip(b, ua, centre)]
        end = [q + v * reach - k for q, v, k in zip(b, uc, centre)]
        sweep = math.pi - 2 * half
        for i in range(steps + 1):
            t = i / steps
            f, g = math.sin((1 - t) * sweep) / math.sin(sweep), math.sin(t * sweep) / math.sin(sweep)
            path.append(tuple(k + f * p + g * q for k, p, q in zip(centre, start, end)))
    path.append(points[-1])
    return path


def pipe(name, points, radius, material, corner=0, sides=16):
    """A straight-sided tube along a path whose corners are rounded by `corner`."""
    return tube(name, bend(points, corner) if corner else points, radius, material, curved=False, sides=sides)
