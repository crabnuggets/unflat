"""Made-up beds: a duvet and throw draped with Blender's cloth solver, and pillows. Sizes are mm."""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise

from furniture._cloth import scatter
from furniture._joinery import padded
from kit import _object, _vec, apply_modifiers, box, cushion, mm


def _sheet(name, points, material):
    """A grid mesh from rows of (x, y, z) points. Vertex order is row by row."""
    bm = bmesh.new()
    grid = [[bm.verts.new(_vec(p)) for p in row] for row in points]
    for a, b in zip(grid, grid[1:]):
        for i in range(len(a) - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    return _object(name, bm, material)


def _walls(limits, top):
    """Planes that close in on the bed, so hanging cloth stays inside its footprint."""
    x, y = limits
    made = []
    for name, size, at, axis, sign in (
        ("left", (40, 4000, top), (-x - 20, 0, 0), 0, -1),
        ("right", (40, 4000, top), (x + 20, 0, 0), 0, 1),
        ("foot", (4000, 40, top), (0, y - 20, 0), 1, -1),
    ):
        wall = box(f"wall-{name}", size, at, bpy.data.materials.get("walls") or bpy.data.materials.new("walls"), radius=0)
        for frame, out in ((1, 260), (17, 260), (36, 0)):
            wall.location[axis] = mm(sign * out)
            wall.keyframe_insert("location", frame=frame)
        made.append(wall)
    return made


def _settle(cloth, obstacles, gap, stiffness, spare, columns, reach, folded=False, frames=50):
    """Drop the sheet onto the obstacles and return the rows of points it settles into, in mm.

    `reach` is the furthest |x| and the lowest y it may end up at.
    """
    for obj in obstacles:
        obj.modifiers.new("hit", "COLLISION")
        obj.collision.thickness_outer = mm(2)
        obj.collision.cloth_friction = 25
    mod = cloth.modifiers.new("cloth", "CLOTH")
    mod.settings.quality = 4
    mod.settings.mass = 0.4
    mod.settings.air_damping = 2
    mod.settings.bending_stiffness = stiffness
    # A negative shrink gives spare fabric, which settles into soft wrinkles.
    mod.settings.shrink_min = -spare
    mod.collision_settings.distance_min = mm(gap)
    mod.collision_settings.use_self_collision = folded
    mod.collision_settings.self_distance_min = mm(gap)
    scene = bpy.context.scene
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    apply_modifiers(cloth)
    for obj in obstacles:
        obj.modifiers.remove(obj.modifiers["hit"])
    points = _relax([v.co * 1000 for v in cloth.data.vertices], columns)
    bpy.data.objects.remove(cloth)
    # Corners can slip out between two walls as they close.
    points = [Vector((max(-reach[0], min(reach[0], p.x)), max(reach[1], p.y), p.z)) for p in points]
    return [points[i : i + columns] for i in range(0, len(points), columns)]


def _relax(points, columns, rounds=5):
    """Even out the solver's fine crumples and leave the broad folds."""
    last_r, last_c = len(points) // columns - 1, columns - 1
    for _ in range(rounds):
        near = []
        for i in range(len(points)):
            r, c = divmod(i, columns)
            ends = [points[(r + d) * columns + c] for d in (-1, 1) if 0 < r < last_r]
            ends += [points[r * columns + c + d] for d in (-1, 1) if 0 < c < last_c]
            near.append(points[i] * 0.5 + sum(ends, Vector()) / len(ends) * 0.5 if ends else points[i])
        points = near
    return points


def _rumple(rows, reach, seed, billow, crease, across, raised=0):
    """Double the grid of a settled cloth and give it what the solver's coarse one cannot: loft and creases.

    `billow` is how far the filling pushes it about in mm, over patches `across` mm wide, and `crease` how
    deep the creases are. `raised` lifts it clear of what it lies on. It stays within `reach`, as in `_settle`.
    """
    grid = np.array([[tuple(p) for p in row] for row in rows])
    for axis in (0, 1):
        g = np.moveaxis(grid, axis, 0)
        before, after = np.concatenate([g[:1], g[:-2]]), np.concatenate([g[2:], g[-1:]])
        between = (g[:-1] + g[1:]) * 0.5625 - (before + after) * 0.0625
        out = np.empty((len(g) * 2 - 1, *g.shape[1:]))
        out[::2], out[1::2] = g, between
        grid = np.moveaxis(out, 0, axis)

    def around(a):
        wide = np.pad(a, ((1, 1), (1, 1), (0, 0)), "edge")
        return (wide[:-2, 1:-1] + wide[2:, 1:-1] + wide[1:-1, :-2] + wide[1:-1, 2:]) / 4

    def facing():
        normal = np.cross(np.gradient(grid, axis=1), np.gradient(grid, axis=0))
        return normal / np.maximum(np.linalg.norm(normal, axis=2, keepdims=True), 1e-9)

    # A duvet cannot fold tighter than it is thick. At the foot the solver's corners do, and the two sides would cross.
    for _ in range(40):
        pull = around(grid) - grid
        tight = np.clip(((pull * facing()).sum(axis=2) - 0.7) / 1.5, 0, 0.8) * (grid[..., 1] < reach[1] + 400)
        grid += pull * tight[..., None]
    normal = facing()
    # Measured along the cloth, so a crease runs over an edge as it would.
    along = np.cumsum(np.linalg.norm(np.diff(grid, axis=0, prepend=grid[:1]), axis=2), axis=0)
    side = np.cumsum(np.linalg.norm(np.diff(grid, axis=1, prepend=grid[:, :1]), axis=2), axis=1)
    drift = Vector((seed * 7.3, seed * 3.1, seed))
    made = []
    for r in range(grid.shape[0]):
        row = []
        for c in range(grid.shape[1]):
            at = Vector((side[r, c], along[r, c], 0))
            bend = noise.noise_vector(at * 0.004 + drift) * 90
            lift = raised + billow * (noise.noise(at / across + drift) + 0.45 * noise.noise(at * 2.3 / across + drift))
            # Creases are ridges that start and stop, some long and some short.
            for scale, share in ((0.0042, 1.0), (0.0085, 0.6), (0.016, 0.3)):
                near = abs(noise.noise(Vector(((at + bend).x * scale, (at + bend).y * scale * 0.55, share * 9)) + drift))
                patch = max(0.0, noise.noise(at * 0.0031 + Vector((share * 5, 3, 1)) + drift) + 0.3)
                lift += crease * share * patch * max(0.0, 1 - near / 0.16) ** 1.6
            p = Vector(grid[r, c]) + Vector(normal[r, c]) * lift
            row.append(Vector((max(-reach[0], min(reach[0], p.x)), max(reach[1], p.y), p.z)))
        made.append(row)
    return made


def soft_pillow(name, size, at, material, lean=0, turn=0):
    """A bed pillow in a loose case. `at` is where the middle of its lower edge rests."""
    seed = sum(map(ord, name)) % 97
    return scatter(name, (size[0], size[1], size[2] * 1.15), (at[0], at[1], at[2] + size[2] * 0.12), material, rot=(lean, 0, turn), seed=seed, chop=7, step=10)


def dress(mattress, top, limits, rail_top, bedding, accent, hang=172, thick=30, pillows=2, small=2, lean=58):
    """Add a mattress, a turned-down duvet, a throw across the foot and pillows.

    `mattress` is (width, length, height, y of its centre) and `top` is the height of its upper face.
    `limits` is the furthest |x| and the lowest y that cloth may reach. `rail_top` is the height of the
    bed frame around the mattress, which the cloth must stay above.
    """
    width, length, height, middle = mattress
    foot, head = middle - length / 2, middle + length / 2
    base = cushion("mattress", (width, length, height), (0, middle, top - height), bedding, radius=45, puff=6, cuts=6)
    ledge = box("ledge", (2 * limits[0], length + 200, rail_top), (0, middle, 0), base.data.materials[0], radius=0)

    step, wool = 32, 9
    reach = limits[0] - thick / 2 - wool - 3, limits[1] + thick / 2 + wool + 3
    walls = _walls(reach, top + 200)
    fold, back, bend = head - 500, 300, 24
    half = round((width / 2 + hang) / step)
    flat = fold - (foot - hang)
    turn = math.pi * bend
    rows = []
    for i in range(round((flat + turn + back) / step) + 1):
        s = i * step
        if s < flat:
            y, z = foot - hang + s, 0
        elif s < flat + turn:
            a = (s - flat) / bend
            y, z = fold + bend * math.sin(a), bend * (1 - math.cos(a))
        else:
            y, z = fold - (s - flat - turn), 2 * bend
        ripple = 5 * noise.noise(Vector((i * 0.21, 3.1, 0)))
        rows.append([(c * step, y, top + 26 + z + ripple) for c in range(-half, half + 1)])
    sheet = _sheet("duvet-sheet", rows, bedding)
    settled = _settle(sheet, [base, ledge, *walls], thick / 2, 3, 0.02, 2 * half + 1, reach, folded=True)
    settled = _rumple(settled, reach, 2, thick * 0.45, thick * 0.55, 260)
    duvet = padded("duvet", settled, thick, bedding, step=step / 2)

    for wall in walls:
        bpy.data.objects.remove(wall)
    reach = limits[0] - wool / 2 - 1, limits[1] + wool / 2 + 1
    walls = _walls(reach, top + 200)
    crown = max(v.co.z for v in duvet.data.vertices if v.co.y < mm(foot + 700)) * 1000
    half = round((width / 2 + hang * 0.8) / step)
    rows = [
        [(c * step, foot + 130 + r * step + 26 * math.sin(c * 0.09), crown + 20) for c in range(-half, half + 1)]
        for r in range(round(430 / step) + 1)
    ]
    sheet = _sheet("throw-sheet", rows, accent)
    settled = _settle(sheet, [duvet, ledge, *walls], wool / 2 + 2, 0.6, 0.02, 2 * half + 1, reach)
    padded("throw", _rumple(settled, reach, 5, 2.5, 4, 190, raised=9), wool, accent, underside=False, step=step / 2)
    for helper in (*walls, ledge):
        bpy.data.objects.remove(helper)

    wide = min(720, width / pillows - 30)
    for i in range(pillows):
        x = (i - (pillows - 1) / 2) * (width / pillows - 10)
        soft_pillow(f"pillow{i}", (wide, 470, 170), (x, head - 285, top), bedding, lean=lean, turn=(-2, 3)[i % 2])
    for i in range(small):
        x = (i - (small - 1) / 2) * width / pillows * 0.72 + 14
        soft_pillow(f"small{i}", (460, 400, 140), (x, head - (452 if pillows > 1 else 480), top), accent if i == small - 1 else bedding, lean=lean - 9, turn=(4, -5)[i % 2])
