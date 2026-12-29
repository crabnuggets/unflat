"""Cushions made the way real ones are: a cover cut from flat panels, sewn, and pulled over a filling.

A small cloth solver settles each cover, so seams pull, corners pucker and loose cloth folds where it
would. Rounded boxes with a bump never looked like fabric. Blender's own cloth was tried first: it treats
the filling as gas, so cushions swell into balloons or fall in. Here the filling is a solid shape that the
cover cannot enter, which is steady, quick and gives the same result every time.

The leading underscore keeps `build.py` from loading this as a catalogue module.
"""

import math
import random

import bmesh
import numpy as np
from mathutils import Euler, Vector, noise
from mathutils.kdtree import KDTree

from kit import _object, mm, place


def _panels(size, step, corner, band=None):
    """A closed box of quads about `step` mm wide, in mm, with UVs laid flat for each panel."""
    w, d, h = size
    count = [max(1, round(s / step)) for s in size]
    count[2] = band or count[2]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    made = {}

    def vert(*n):
        if n not in made:
            x, y, z = [(i / c - 0.5) * s for i, c, s in zip(n, count, size)]
            # Panels are cut with rounded corners, or the filling could not reach into them.
            ax, ay = abs(x) - (w / 2 - corner), abs(y) - (d / 2 - corner)
            if ax > 0 and ay > 0:
                k = max(ax, ay) / math.hypot(ax, ay)
                x, y = math.copysign(w / 2 - corner + ax * k, x), math.copysign(d / 2 - corner + ay * k, y)
            made[n] = bm.verts.new((x, y, z))
        return made[n]

    for n, (axis, end) in enumerate(((2, 1), (2, 0), (1, 0), (1, 1), (0, 0), (0, 1))):
        a, b = [i for i in range(3) if i != axis]
        for p in range(count[a]):
            for q in range(count[b]):
                spots = []
                for dp, dq in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    at = [0, 0, 0]
                    at[axis], at[a], at[b] = end * count[axis], p + dp, q + dq
                    spots.append(tuple(at))
                if (axis == 1) == (end == 1):
                    spots.reverse()
                face = bm.faces.new([vert(*s) for s in spots])
                face.material_index = 0
                for loop, s in zip(face.loops, spots):
                    loop[layer].uv = (
                        mm(s[a] / count[a] * size[a]) + 0.37 * n,
                        mm(s[b] / count[b] * size[b]) + 0.61 * n,
                    )
    bm.verts.index_update()
    bm.normal_update()
    # The top and bottom are sewn to a band that goes round the sides.
    seams = [e for e in bm.edges if (abs(e.link_faces[0].normal.z) > 0.7) != (abs(e.link_faces[1].normal.z) > 0.7)]
    return bm, seams


def _threads(bm, seams, seam_pull, loose):
    """Pairs of points that the cloth holds apart, their distance in mm, and how firmly."""
    seams = set(seams)
    pairs, rest, give = [], [], []

    def hold(a, b, length, softness):
        pairs.append((a.index, b.index))
        rest.append(length)
        give.append(softness)

    for e in bm.edges:
        hold(*e.verts, e.calc_length() * ((1 - seam_pull) if e in seams else 1 + loose), 0)
    for f in bm.faces:
        a, b, c, d = f.verts
        # Woven cloth stretches on the bias.
        hold(a, c, (a.co - c.co).length * (1 + loose), 4e-6)
        hold(b, d, (b.co - d.co).length * (1 + loose), 4e-6)
    for e in bm.edges:
        if e in seams or len(e.link_faces) != 2:
            continue
        for v in e.verts:
            ends = [next(x for x in f.edges if x is not e and v in x.verts).other_vert(v) for f in e.link_faces]
            hold(*ends, sum((v.co - x.co).length for x in ends) * (1 + loose), 6e-4)
    return np.array(pairs), np.array(rest), np.array(give)


def _colours(pairs, count):
    """Split the pairs into groups that share no point, so each group can be moved at once."""
    used = [0] * count
    groups = {}
    for n, (a, b) in enumerate(pairs):
        free = ~(used[a] | used[b])
        colour = (free & -free).bit_length() - 1
        used[a] |= 1 << colour
        used[b] |= 1 << colour
        groups.setdefault(colour, []).append(n)
    return [np.array(g) for g in groups.values()]


def _filling(size, corner, crown, slump, lumps, sat, dome, seed, flat, sink, press, plan):
    """Returns a function giving how far each point is inside the filling, and which way is out."""
    half = np.array(size) / 2
    r = min(corner, half.min() * 0.95)
    rng = random.Random(seed)
    waves = [(rng.uniform(2, 5), rng.uniform(2, 5), rng.uniform(0, 6.3), rng.uniform(0, 6.3)) for _ in range(5)]

    def swell(p, time):
        """How thick the filling is at each point, against its edge."""
        u, v = p[:, 0] / half[0], p[:, 1] / half[1]
        rise = np.clip(1 - np.abs(u) ** dome, 0, 1) * np.clip(1 - np.abs(v) ** dome, 0, 1)
        bump = sum(np.sin(a * u + c) * np.sin(b * v + e) for a, b, c, e in waves) / len(waves)
        # Someone sits down and gets up again. The filling recovers, but the cloth keeps its creases.
        weight = 1.0 if 0.25 < time < 0.45 else 0.28 if time >= 0.45 else 0.0
        dent = sat * weight * np.exp(-((u / 0.55) ** 2 + ((v - 0.1) / 0.5) ** 2))
        full = 1.35 - 0.35 * min(1, time / 0.6)
        for x, y, radius, deep in press:
            dent = dent + deep / half[2] * np.exp(-((p[:, 0] - x) ** 2 + (p[:, 1] - y) ** 2) / radius**2)
        return 1 + (crown * full * rise + lumps * bump * rise ** 0.5) - slump * np.clip(v, -1, 1) * 0.5 - dent

    def depth(p, time):
        p = p - np.array(sink)
        k = swell(p, time)
        if flat:
            # It lies on a board, so only the top swells.
            k = np.where(p[:, 2] < 0, 1, k)
        q = p.copy()
        q[:, 2] /= k
        # The sides bulge a little too.
        side = np.clip(1 - (q[:, 2] / half[2]) ** 2, 0, 1) * crown * 0.09
        q[:, :2] /= 1 + side[:, None]
        if plan:
            return _round(q, half, min(plan, half[:2].min()), r)
        out = np.abs(q) - (half - r)
        most = np.maximum(out, 0)
        length = np.linalg.norm(most, axis=1)
        inside = out.max(axis=1)
        far = np.where(length > 0, length, inside) - r
        way = np.where(length[:, None] > 0, most / np.maximum(length, 1e-9)[:, None], (out == inside[:, None]).astype(float))
        way *= np.where(q < 0, -1.0, 1.0)
        return far, way

    return depth


def _round(q, half, plan, r):
    """How far points are inside a filling whose outline seen from above has corners of radius `plan`."""
    out = np.abs(q[:, :2]) - (half[:2] - plan)
    most = np.maximum(out, 0)
    length = np.linalg.norm(most, axis=1)
    inside = out.max(axis=1)
    side = np.where(length > 0, most.T / np.maximum(length, 1e-9), (out == inside[:, None]).T.astype(float)).T
    # The same again, between the wall of that outline and the top or bottom.
    edge = np.stack([np.where(length > 0, length, inside) - plan + r, np.abs(q[:, 2]) - (half[2] - r)], axis=1)
    most = np.maximum(edge, 0)
    length = np.linalg.norm(most, axis=1)
    inside = edge.max(axis=1)
    lean = np.where(length > 0, most.T / np.maximum(length, 1e-9), (edge == inside[:, None]).T.astype(float)).T
    way = np.column_stack([side * lean[:, :1], lean[:, 1]]) * np.where(q < 0, -1.0, 1.0)
    return np.where(length > 0, length, inside) - r, way


def cover(name, size, at, material, *, rot=(0, 0, 0), filling=None, step=11, corner=45, crown=0.22, slump=0.0,
          lumps=0.05, loose=0.02, seam_pull=0.03, limits=(), hang=1.0, steps=700, seed=1, band=None, hide=None, dome=2.4,
          ridge=2.6, sat=0.0, floor=None, pin=None, cord=0.0,
          under=False, cut=None, plan=None, crease=0.0, pucker=0.0, sink=(0, 0, 0), press=()):
    """A cushion. `size` is how the cover is cut, before filling, and `at` is the middle of its underside.

    `filling` is the size of what is inside, `crown` how much it swells in the middle and `dome` how
    flat that swelling is (2 is round), `slump` how much
    settles towards -Y, `sat` how deep someone has sat in it. `loose` is the spare cloth, which is what folds. `limits` are planes the cover
    cannot cross, as (point, normal) in mm in the cushion's own frame, and `floor` is the height of the one below. `hide` picks the faces to leave
    out by their middle as cut, since no one sees the underside. `pin` picks the points stapled to the frame.
    `cord` is the radius of piping sewn into the seams on the +Z side, and `under` adds it on the -Z side
    too; 0 is a plain seam. `cut` is how round the corners of the panels are, if not as round as the filling.
    `plan` rounds the filling too, seen from above, for round seats and bolsters. Give `cut` the same radius.
    `crease` and `pucker` are the depths in mm of the fine marks that washed cloth keeps and of the gathers
    beside a seam. Both are finer than the solver's grid can fold by itself. `sink` moves the filling, so that
    a cover fixed to a frame can run on past its edge. `press` is where something leans on the top, as
    (x, y, radius, depth) in mm.
    """
    bm, seams = _panels(size, step, corner if cut is None else cut, band)
    pairs, rest, give = _threads(bm, seams, seam_pull, loose)
    bm.verts.ensure_lookup_table()
    groups = _colours(pairs, len(bm.verts))
    unseen = [f for f in bm.faces if hide and hide(f.calc_center_median())]
    p = np.array([v.co for v in bm.verts])
    rng = random.Random(seed)
    held = np.array([bool(pin and pin(v.co)) for v in bm.verts])
    still = p[held].copy()
    drift = Vector([rng.uniform(-50, 50) for _ in range(3)])
    # Nothing is sewn perfectly evenly, and an even start would settle into an even shape.
    p += np.array([noise.noise_vector(Vector(v) * 0.011 + drift) for v in p]) * 5
    inner = filling or [s - 6 for s in size]
    depth = _filling(inner, corner, crown, slump, lumps, sat, dome, seed, under, sink, press, plan)
    turn = Euler([math.radians(a) for a in rot]).to_matrix().inverted()
    pull = np.array(turn @ Vector((0, 0, -9810 * hang)))
    planes = [(np.array(o, float), np.array(n, float) / np.linalg.norm(n)) for o, n in limits]
    planes.append((np.array([0, 0, -size[2] / 2 - 4.0 if floor is None else floor]), np.array([0, 0, 1.0])))

    speed = np.zeros_like(p)
    dt = 1 / 500
    for n in range(steps):
        was = p.copy()
        p = p + speed * dt + pull * dt * dt
        for g in groups:
            a, b = pairs[g, 0], pairs[g, 1]
            gap = p[a] - p[b]
            length = np.maximum(np.linalg.norm(gap, axis=1), 1e-6)
            move = (length - rest[g]) / (2 + give[g] / dt**2) / length
            p[a] -= gap * move[:, None]
            p[b] += gap * move[:, None]
        far, way = depth(p, n / steps)
        hit = far < 0
        p[hit] -= way[hit] * far[hit, None]
        for o, normal in planes:
            over = (p - o) @ normal
            out = over < 0
            p[out] -= normal * over[out, None]
            hit |= out
        p[held] = still
        # Cloth grips what it lies on.
        slide = p[hit] - was[hit]
        p[hit] -= slide * 0.35
        speed = (p - was) / dt * (0.985 if n < steps * 0.6 else 0.95)

    # The solver can leave a zigzag from one point to the next where cloth is squeezed. Cloth is stiffer than that.
    links = np.array([(a.index, b.index) for a, b in (e.verts for e in bm.edges)])
    count = np.bincount(links.ravel(), minlength=len(p))[:, None]
    for share in (0.5, -0.52) * 9:
        middle = np.zeros_like(p)
        np.add.at(middle, links[:, 0], p[links[:, 1]])
        np.add.at(middle, links[:, 1], p[links[:, 0]])
        p += (middle / count - p) * share * ~held[:, None]

    front, rear = [[e for e in seams if all(v.co.z * way > 0 for v in e.verts)] for way in (1, -1)]
    for v, co in zip(bm.verts, p):
        v.co = [mm(c) for c in co]
    bm.normal_update()
    if crease or pucker:
        _crumple(bm, seams, crease, pucker, drift)
    if cord:
        _pipe(bm, front, cord)
        if under:
            _pipe(bm, rear, cord)
    if unseen:
        bmesh.ops.delete(bm, geom=unseen, context="FACES")
        seams = [e for e in seams if e.is_valid]
    if not cord:
        _sew(bm, seams, ridge)
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    return place(obj, (at[0], at[1], at[2] + size[2] / 2), rot)


def scatter(name, size, at, material, *, rot=(0, 0, 0), seed=1, chop=24, step=6):
    """A loose square cushion: full in the middle, thin at the seam, with a dent pressed into its top edge.

    `size` is width, height and thickness, and `at` is the middle of its lower edge. It is drawn, not settled by the solver,
    which cannot fold cloth as finely as the gathers along a knife-edge seam and left torn-looking flaps there.
    """
    w, d, h = size
    n, m = round(w / step), round(d / step)
    rng = random.Random(seed)
    drift = Vector([rng.uniform(-50, 50) for _ in range(3)])
    # Creases that run in from the corners, each its own length and depth.
    folds = [(sx, sy, math.radians(45 + rng.uniform(-24, 24)), rng.uniform(80, 170), rng.uniform(3.5, 8)) for sx in (-1, 1) for sy in (-1, 1) for _ in range(3)]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    spots, flat = {}, {}

    def spot(side, i, j):
        rim = i in (0, n) or j in (0, m)
        key = (0 if rim else side, i, j)
        if key in spots:
            return spots[key]
        # Closer together near the seam, where it curves most.
        u, v = [math.sin(math.pi / 2 * (2 * k / c - 1)) * 0.55 + (2 * k / c - 1) * 0.45 for k, c in ((i, n), (j, m))]
        x, y = u * w / 2, v * d / 2
        near = min(w / 2 - abs(x), d / 2 - abs(y))
        # Filling draws the sides in between the corners, and never fills a corner right out.
        tip = 1 - 0.03 * abs(u * v) ** 6
        x *= (1 - 0.085 * (1 - v * v) * abs(u) ** 3) * tip
        y *= (1 - 0.085 * (1 - u * u) * abs(v) ** 3) * tip
        full = (max(0, 1 - u * u) * max(0, 1 - v * v)) ** 0.46
        wave = noise.noise(Vector((u * 1.3, v * 1.3, side * 2.0)) + drift)
        z = h / 2 * full * (1 - 0.2 * v + 0.16 * wave)
        if side > 0:
            z -= chop * 0.9 * math.exp(-((u - 0.08) / 0.34) ** 2 - ((v - 0.62) / 0.42) ** 2) * min(1, near / 60)
            z -= 0.32 * chop * math.exp(-((u + 0.2) / 0.5) ** 2 - ((v + 0.15) / 0.4) ** 2)
        # Gathers stand square to the seam and die out within a hand's width.
        along = y if w / 2 - abs(u * w / 2) < d / 2 - abs(v * d / 2) else x
        gather = noise.noise(Vector((along * 0.042, near * 0.004, side * 3 + (3 if along == x else 7))) + drift)
        z += 4.6 * gather * min(1, near / 9) * math.exp(-near / 38)
        for sx, sy, turn, far, deep in folds:
            a, b = (1 - sx * u) * w / 2, (1 - sy * v) * d / 2
            out, across = a * math.cos(turn) + b * math.sin(turn), -a * math.sin(turn) + b * math.cos(turn)
            if out > 0:
                z -= deep * math.exp(-(across / (4 + out * 0.07)) ** 2 - ((out - far * 0.55) / far) ** 2 * 2.4) * min(1, near / 14)
        z += 1.5 * noise.noise(Vector((x, y, side * 90)) * 0.021 + drift)
        y -= chop * math.exp(-((u - 0.08) / 0.36) ** 2) * max(0, v) ** 5
        # The lower edge has settled on the seat.
        y = max(y, -d / 2 + 5 + 2 * noise.noise(Vector((x * 0.02, 5, 1)) + drift))
        sway = 16 * noise.noise(Vector((u * 0.9, v * 0.9, 4)) + drift)
        spots[key] = bm.verts.new((mm(x), mm(y), mm((0 if rim else side * z) + sway)))
        flat[spots[key]] = (mm(u * w / 2), mm(v * d / 2))
        return spots[key]

    for side in (1, -1):
        for i in range(n):
            for j in range(m):
                quad = [spot(side, i, j), spot(side, i + 1, j), spot(side, i + 1, j + 1), spot(side, i, j + 1)]
                face = bm.faces.new(quad if side > 0 else quad[::-1])
                for loop in face.loops:
                    loop[layer].uv = [c + 0.3 * side for c in flat[loop.vert]]
    bm.normal_update()
    rim = {v for (side, _, _), v in spots.items() if side == 0}
    _pipe(bm, [e for e in bm.edges if e.verts[0] in rim and e.verts[1] in rim], 2.6)
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    # Turned about its lower edge.
    for v in obj.data.vertices:
        v.co.y += mm(d / 2)
    return place(obj, at, rot)


def knead(obj, deep, seed=1, across=170):
    """Push firm upholstery in and out by up to about `deep` mm, as hand-packed stuffing sits."""
    drift = Vector([random.Random(seed).uniform(-50, 50) for _ in range(3)])
    obj.data.update()
    moves = [v.normal * mm(deep) * (noise.noise(v.co * 1000 / across + drift) + 0.35 * noise.noise(v.co * 3000 / across + drift)) for v in obj.data.vertices]
    for v, move in zip(obj.data.vertices, moves):
        v.co += move
    obj.data.update()
    return obj


def _crumple(bm, seams, crease, pucker, drift):
    """Press the marks of washing and sewing into a settled cover."""
    tree = KDTree(max(1, len(seams)))
    for i, e in enumerate(seams):
        tree.insert((e.verts[0].co + e.verts[1].co) / 2, i)
    tree.balance()
    moves = []
    for v in bm.verts:
        at = v.co * 1000 + drift * 20
        # Creases are narrow lines that fade in and out, bent by a slower wave.
        bend = noise.noise_vector(at * 0.006) * 45
        lines = 0.0
        for scale, share in ((0.0075, 1.0), (0.014, 0.6)):
            near = abs(noise.noise((at + bend) * scale + Vector((share * 9, 0, 0))))
            lines += share * max(0.0, 1 - near / 0.13) ** 1.5
        patch = max(0.0, noise.noise(at * 0.005 + Vector((7, 3, 1))) + 0.35)
        move = crease * (lines * patch - 0.25 + 0.7 * noise.noise(at * 0.02))
        if pucker and seams:
            _, i, far = tree.find(v.co)
            far *= 1000
            along = (seams[i].verts[0].co - seams[i].verts[1].co).normalized()
            s = v.co.dot(along) * 1000
            deep = 0.5 + noise.noise(at * 0.012 + Vector((1, 8, 4)))
            move += pucker * deep * noise.noise(Vector((s * 0.045, far * 0.006, i * 0.0007)) + drift) * min(1, far / 6) * math.exp(-far / 42) * 2
        moves.append(v.normal * mm(move))
    for v, move in zip(bm.verts, moves):
        v.co += move
    bm.normal_update()


def _pipe(bm, seams, radius, sides=7):
    """Run a covered cord along a closed seam. Its own cloth is cut on the bias, so the weave runs slantwise."""
    after = {}
    for e in seams:
        for v in e.verts:
            after.setdefault(v, []).append(e.other_vert(v))
    start = next(iter(after))
    loop, last = [start], None
    while True:
        here = loop[-1]
        ahead = next((v for v in after[here] if v is not last), None)
        if ahead is None or ahead is start:
            break
        last = here
        loop.append(ahead)
    bm.normal_update()
    middle = [v.co + v.normal * mm(radius * 0.55) for v in loop]
    count = len(middle)
    # A cord is stiffer than the cloth, so it runs smoother than the seam it follows.
    for _ in range(5):
        middle = [(middle[i - 1] + middle[i] * 2 + middle[(i + 1) % count]) / 4 for i in range(count)]
    layer = bm.loops.layers.uv.active
    rings, along = [], [0.0]
    for i, at in enumerate(middle):
        way = (middle[(i + 1) % count] - middle[i - 1]).normalized()
        out = loop[i].normal
        out = (out - way * out.dot(way)).normalized()
        side = way.cross(out)
        rings.append([bm.verts.new(at + (out * math.cos(a) + side * math.sin(a)) * mm(radius)) for a in (2 * math.pi * k / sides for k in range(sides))])
        along.append(along[-1] + (middle[(i + 1) % count] - at).length)
    made = []
    for i in range(count):
        a, b = rings[i], rings[(i + 1) % count]
        for k in range(sides):
            face = bm.faces.new((a[k], b[k], b[(k + 1) % sides], a[(k + 1) % sides]))
            made.append(face)
            for spot, (n, m) in zip(face.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))):
                s, t = along[n], mm(radius) * 2 * math.pi * m / sides
                spot[layer].uv = ((s - t) * 0.707, (s + t) * 0.707)
    bmesh.ops.recalc_face_normals(bm, faces=made)


def _sew(bm, seams, ridge):
    """Turn each seam into a narrow ridge of folded cloth with a groove along it, as a needle leaves it."""
    if not seams:
        return
    made = bmesh.ops.bevel(bm, geom=seams, offset=mm(3.4), segments=4, profile=0.5, affect="EDGES", clamp_overlap=True)
    bm.normal_update()
    # The middle of the bevel is drawn in and the lines beside it stand out a little.
    strip = set(made["faces"])
    for v in {v for f in made["faces"] for v in f.verts}:
        edge = sum(f not in strip for f in v.link_faces)
        if edge == 0 and all(len([g for g in e.link_faces if g in strip]) == 2 for e in v.link_edges):
            v.co += v.normal * mm(ridge * 0.35)
