"""Plants, vases, books, wall art, mirrors, a wall shelf and curtains."""

import math
import random

import bmesh
from mathutils import Matrix, Vector, noise

from kit import _object, box, furniture, lathe, mm, place, slab, slot, smooth, tube, uv

from furniture._forms import both_sides, fit, flow, rim, rod, sheet, skin, stretch, superellipse


# --- Pottery ---------------------------------------------------------------------------------


def _pot(name, profile, at, material, sides=56, wobble=1.0, marks=0.6, seed=0, gap=9):
    """A hand-made vessel: a lathe profile with faint throwing marks and an uneven outline.

    Keep `wobble` and `marks` at 0 for slip-cast pieces.
    """
    obj = lathe(name, flow(profile, gap), (0, 0, 0), material, sides=sides)
    if wobble or marks:
        for v in obj.data.vertices:
            r, z = math.hypot(v.co.x, v.co.y) * 1000, v.co.z * 1000
            if r < 1:
                continue
            a = math.atan2(v.co.y, v.co.x)
            push = wobble * (math.sin(2 * a + seed + z * 0.012) + 0.5 * math.sin(3 * a + 2 * seed - z * 0.02))
            push = (push + marks * math.sin(z * 0.26 + a)) * min(1, z / 25)
            v.co.x, v.co.y = v.co.x * (1 + push / r), v.co.y * (1 + push / r)
        obj.data.update()
    return place(obj, at)


# --- Plants ----------------------------------------------------------------------------------


def _leaves(name, spots, material, shape):
    """Many leaves in one mesh. Each spot is (base, direction, up, length, width) in mm.

    `shape` lists (share of length, share of half width, droop share) from base to tip. Leaves fold
    a little along the midrib, which catches the light.
    """
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    for base, direction, up, length, width in spots:
        along = Vector(direction).normalized()
        across = along.cross(Vector(up)).normalized()
        normal = across.cross(along)
        root = Vector(base)
        rows = []
        for t, half, droop in shape:
            middle = root + along * length * t - normal * length * droop
            if half == 0:
                rows.append([(middle, (t, 0))])
                continue
            side = across * width / 2 * half
            lift = normal * width * 0.14 * half
            rows.append([(middle - side + lift, (t, -half)), (middle, (t, 0)), (middle + side + lift, (t, half))])
        made = [[(bm.verts.new(p / 1000), (u * length / 1000, v * width / 2000)) for p, (u, v) in row] for row in rows]
        for a, b in zip(made, made[1:]):
            if len(a) == 1:
                faces = [(a[0], b[1], b[0]), (a[0], b[2], b[1])]
            elif len(b) == 1:
                faces = [(a[0], a[1], b[0]), (a[1], a[2], b[0])]
            else:
                faces = [(a[0], a[1], b[1], b[0]), (a[1], a[2], b[2], b[1])]
            for corners in faces:
                face = bm.faces.new([v for v, _ in corners])
                for loop, (_, spot) in zip(face.loops, corners):
                    loop[layer].uv = spot
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    return both_sides(obj)


def _stick(name, points, r1, r2, material, sides=3):
    """A thin twig with very few triangles, tapering from `r1` to `r2` mm."""
    rings = []
    for i, p in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = along.cross(Vector((0.31, 0.87, 0.38))).normalized()
        other = along.cross(side)
        r = r1 + (r2 - r1) * i / (len(points) - 1)
        turns = [2 * math.pi * k / sides for k in range(sides)]
        rings.append([p + (side * math.cos(t) + other * math.sin(t)) * r for t in turns])
    obj = skin(name, rings, material, caps=False, angle=180)
    # Box-projected UVs would split most of these few vertices, so use one projection all round.
    layer, mesh = obj.data.uv_layers.active, obj.data
    for loop in mesh.loops:
        co = mesh.vertices[loop.vertex_index].co
        layer.data[loop.index].uv = (co.z, co.x + co.y)
    return obj


def _turned(direction, tilt, spin):
    """`direction` bent away by `tilt` degrees, at `spin` degrees around it."""
    axis = Vector(direction).normalized()
    side = Matrix.Rotation(math.radians(spin), 3, axis) @ axis.orthogonal().normalized()
    return (Matrix.Rotation(math.radians(tilt), 3, side) @ axis).normalized()


def _wander(rng, start, direction, length, steps, bend, lift=0.0):
    """Points along a crooked twig. `lift` turns it towards the light as it grows."""
    points, heading = [Vector(start)], Vector(direction).normalized()
    for _ in range(steps):
        jolt = Vector([rng.uniform(-bend, bend) for _ in range(3)])
        heading = (heading + jolt + Vector((0, 0, lift))).normalized()
        points.append(points[-1] + heading * length / steps)
    return points


@furniture(
    id="plant-olive",
    name="Olive tree in a stoneware pot",
    category="Plants",
    size=(750, 750, 1700),
    fits=["plant"],
)
def plant_olive(item):
    w, _, h = item.size
    bark, leaf = slot("trunk", "bark"), slot("leaf", "leaf")
    pale, clay = slot("leaf_pale", "linen-sage"), slot("pot", "ceramic-stone")
    soil_z = 300
    pot = [
        (0, 0), (104, 0), (112, 4), (118, 14), (146, 90), (163, 170), (168, 230), (163, 290), (157, 322),
        (156, 332), (150, 336), (144, 332), (146, 300), (0, 296),
    ]  # fmt: skip
    _pot("pot", pot, (0, 0, 0), clay, sides=44, wobble=2.4, marks=0, gap=24)
    lathe("soil", [(0, soil_z + 10), (80, soil_z + 6), (146, soil_z)], (0, 0, 0), bark, sides=32)
    rng = random.Random(11)
    wood, spots = [], {"dark": [], "pale": []}

    def inside(p):
        """Whether a point is in the loose egg shape the crown is pruned to."""
        return (p.x / 385) ** 2 + (p.y / 385) ** 2 + ((p.z - 1245) / 470) ** 2 < 1

    def grow(start, along, tilt, length, steps, bend, lift):
        """A side shoot that stays in the crown, or None if a few tries all leave it."""
        for _ in range(6):
            heading = _turned(along, rng.uniform(*tilt), rng.uniform(0, 360))
            path = _wander(rng, start, heading, rng.uniform(*length), steps, bend, lift)
            if inside(path[-1]):
                return path
        return None

    def leafy(points, first, gap):
        """Pairs of leaves along a twig, each pair turned from the last."""
        spin, travelled, due = rng.uniform(0, 360), 0, first
        for a, b in zip(points, points[1:]):
            run = (b - a).length
            while due <= travelled + run:
                at = a + (b - a) * ((due - travelled) / run)
                spin += 90 + rng.uniform(-25, 25)
                for half in (0, 180):
                    direction = _turned(b - a, rng.uniform(38, 68), spin + half)
                    up = Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), 1))
                    tone = "pale" if rng.random() < 0.34 else "dark"
                    spots[tone].append((at, direction, up, rng.uniform(54, 82), rng.uniform(14, 20)))
                due += gap * rng.uniform(0.8, 1.25)
            travelled += run
        spots["dark"].append((points[-1], points[-1] - points[-2], (0.2, 0.3, 1), 56, 14))

    trunk = _wander(rng, (0, 0, soil_z - 10), (0.05, 0.02, 1), 540, 7, 0.09, 0.05)
    radii = [17 - 0.8 * i for i in range(len(trunk))]
    wood.append(tube("trunk", [tuple(p) for p in trunk], 17, bark, radii=radii, sides=12))
    # The trunk forks into a few main limbs that spread as they rise.
    for i in range(6):
        start = trunk[-1] if i < 4 else trunk[-2]
        limb = _wander(rng, start, _turned((0, 0, 1), rng.uniform(24, 50), i * 137 + 20), rng.uniform(440, 640), 7, 0.13, 0.09)
        while not inside(limb[-1]):
            limb.pop()
        wood.append(_stick(f"limb{i}", limb, 9.5, 3.4, bark, sides=7))
        for k in range(2, len(limb)):
            for n in range(2):
                branch = grow(limb[k], limb[k] - limb[k - 1], (32, 72), (170, 330), 5, 0.17, 0.02)
                if not branch:
                    continue
                wood.append(_stick(f"branch{i}{k}{n}", branch, 3.4, 1.4, bark, sides=4))
                leafy(branch, 45, 37)
                for j in (2, 3, 4):
                    spray = grow(branch[j], branch[j] - branch[j - 1], (30, 65), (90, 170), 3, 0.2, -0.04)
                    if spray:
                        wood.append(_stick(f"spray{i}{k}{n}{j}", spray, 1.7, 0.8, bark))
                        leafy(spray, 20, 35)
    shape = [(0, 0, 0), (0.45, 1, 0.02), (1, 0, 0.1)]
    canopy = [_leaves("dark", spots["dark"], leaf, shape), _leaves("pale", spots["pale"], pale, shape)]
    stretch([*wood, *canopy], (-w / 2, -w / 2, soil_z - 10), (w / 2, w / 2, h))


@furniture(
    id="plant-rubber",
    name="Rubber plant in a white pot",
    category="Plants",
    size=(550, 550, 1000),
    fits=["plant"],
)
def plant_rubber(item):
    w, _, h = item.size
    leaf, stem = slot("leaf", "leaf"), slot("stem", "bark")
    white, soil = slot("pot", "ceramic-white"), slot("soil", "soil")
    pot = [
        (0, 0), (96, 0), (102, 3), (106, 10), (126, 130), (136, 236), (137, 246), (134, 250),
        (129, 250), (127, 244), (124, 222), (0, 220),
    ]  # fmt: skip
    _pot("pot", pot, (0, 0, 0), white, wobble=0, marks=0, gap=30)
    lathe("soil", [(0, 232), (70, 229), (125, 224)], (0, 0, 0), soil, sides=32)
    rng = random.Random(4)
    parts, spots = [], []
    shape = [(0, 0, 0), (0.1, 0.42, 0), (0.28, 0.86, 0.01), (0.5, 1, 0.04), (0.72, 0.82, 0.1), (0.9, 0.4, 0.19), (1, 0, 0.27)]
    for i, (lean, tall) in enumerate(((5, 640), (17, 500), (15, 390))):
        spin = 60 + i * 125
        start = (18 * math.cos(math.radians(spin)), 18 * math.sin(math.radians(spin)), 224)
        path = _wander(rng, start, _turned((0, 0, 1), lean, spin), tall, 9, 0.05, 0.04)
        parts.append(tube(f"stem{i}", [tuple(p) for p in path], 7.5, stem, radii=[7.5 - 0.45 * k for k in range(10)], sides=10))
        turn = rng.uniform(0, 360)
        count = tall // 38
        for k in range(count):
            t = (0.16 + 0.84 * k / (count - 1)) * 9
            low = min(int(t), 8)
            at = path[low].lerp(path[low + 1], t - low)
            turn += 137.5
            # Young leaves at the top stand up; old ones hang out and down.
            rise = 0.05 + 0.95 * (k / (count - 1)) ** 2.2
            out = Vector((math.cos(math.radians(turn)), math.sin(math.radians(turn)), rise + rng.uniform(-0.1, 0.15))).normalized()
            stalk = at + out * 32
            parts.append(rod(f"stalk{i}-{k}", at, stalk, leaf, 2.4, 2, sides=6, edge=0.4))
            size = rng.uniform(165, 205) * (1 - 0.3 * (k / count) ** 3)
            spots.append((stalk - out * 2, out, (0, 0, 1) if rise < 0.9 else (-out.x, -out.y, 0.4), size, size * 0.52))
        parts.append(rod(f"bud{i}", path[-1], path[-1] + (path[-1] - path[-2]).normalized() * 62, leaf, 4.5, 1.2, sides=8, edge=0.6))
    parts.append(_leaves("leaves", spots, leaf, shape))
    stretch(parts, (-w / 2, -w / 2, 222), (w / 2, w / 2, h))


def _split_leaves(name, spots, material):
    """Big leaves cut into fingers, like a monstera's. Each spot is (base, direction, up, length) in mm.

    Every finger is a blade of its own. They are wide enough to run into each other near the midrib.
    """
    # Where a finger leaves the midrib, its angle from it, and its length and width as shares of the leaf's.
    fingers = [(0.03, 128, 0.36, 0.25), (0.08, 98, 0.47, 0.21), (0.2, 78, 0.5, 0.2), (0.34, 63, 0.48, 0.19), (0.48, 50, 0.43, 0.18), (0.61, 36, 0.37, 0.16)]
    outline = [(0, 0.55), (0.25, 0.95), (0.5, 1), (0.75, 0.84), (0.92, 0.48), (1, 0.12)]
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    for base, direction, up, length in spots:
        along = Vector(direction).normalized()
        across = along.cross(Vector(up)).normalized()
        normal = across.cross(along)

        def at(x, y):
            """A point of the flat leaf, folded along its midrib and hanging at the tip and the sides."""
            drop = 0.3 * max(0, x) ** 2 + 0.62 * y * y - 0.2 * abs(y)
            return bm.verts.new((Vector(base) + (along * x + across * y - normal * drop) * length) / 1000)

        blades = [(0.56, 0, 0.44, 0.19, 1)] + [(t, math.radians(a), far, wide, s) for t, a, far, wide in fingers for s in (-1, 1)]
        for t, angle, far, wide, s in blades:
            c, n = math.cos(angle), math.sin(angle) * s
            rows = []
            for run, share in outline:
                x, y, half = t + far * run * c, far * run * n, wide / 2 * share
                # A finger curls a little towards the tip of the leaf.
                x += 0.05 * run * run
                rows.append([(x + n * half, y - c * half), (x, y), (x - n * half, y + c * half)])
            made = [[(at(*p), p) for p in row] for row in rows]
            for a, b in zip(made, made[1:]):
                for k in (0, 1):
                    corners = (a[k], a[k + 1], b[k + 1], b[k])
                    face = bm.faces.new([v for v, _ in corners])
                    for loop, (_, p) in zip(face.loops, corners):
                        loop[layer].uv = (p[0] * length / 1000, p[1] * length / 1000)
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    return both_sides(obj)


@furniture(
    id="plant-monstera",
    name="Monstera in a stoneware pot",
    category="Plants",
    size=(900, 900, 1250),
    fits=["plant"],
)
def plant_monstera(item):
    w, _, h = item.size
    leaf, stem = slot("leaf", "leaf"), slot("stem", "leaf")
    clay, soil = slot("pot", "ceramic-stone"), slot("soil", "soil")
    pot = [
        (0, 0), (118, 0), (126, 4), (134, 14), (160, 130), (172, 240), (174, 300), (171, 306),
        (163, 306), (160, 298), (157, 272), (0, 270),
    ]  # fmt: skip
    _pot("pot", pot, (0, 0, 0), clay, wobble=1.2, marks=0.8, seed=3, gap=24)
    lathe("soil", [(0, 288), (90, 284), (159, 276)], (0, 0, 0), soil, sides=32)
    rng = random.Random(12)
    parts, spots = [], []
    count = 17
    for i in range(count):
        share = i / (count - 1)
        spin = math.radians(i * 137.5 + rng.uniform(-14, 14))
        # Young leaves stand up in the middle. Older ones arch out low.
        reach, rise = 330 - 210 * share + rng.uniform(-30, 30), 330 + 560 * share ** 0.85 + rng.uniform(-40, 40)
        way = Vector((math.cos(spin), math.sin(spin), 0))
        foot = way * rng.uniform(10, 46) + Vector((0, 0, 276))
        tip = foot + way * reach + Vector((0, 0, rise))
        knee = foot + way * reach * 0.34 + Vector((0, 0, rise * 0.68))
        parts.append(tube(f"stalk{i}", [tuple(foot), tuple(knee), tuple(tip)], 6.5, stem, radii=[7.5, 5.5, 3.6], sides=8))
        droop = -0.55 + 0.5 * share + rng.uniform(-0.12, 0.12)
        spots.append((tip, way + Vector((rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), droop)), way * 0.45 + Vector((0, 0, 1)), rng.uniform(235, 320)))
    parts.append(_split_leaves("leaves", spots, leaf))
    stretch(parts, (-w / 2, -w / 2, 274), (w / 2, w / 2, h))


@furniture(
    id="plant-zz",
    name="ZZ plant in a white pot",
    category="Plants",
    size=(560, 560, 720),
    fits=["plant"],
    note="Small enough for a cabinet or a corner.",
)
def plant_zz(item):
    w, _, h = item.size
    leaf, stem = slot("leaf", "leaf"), slot("stem", "leaf")
    pot = [(0, 0), (82, 0), (92, 4), (98, 14), (106, 110), (108, 176), (105, 181), (100, 180), (98, 172), (97, 158), (0, 156)]
    _pot("pot", pot, (0, 0, 0), slot("pot", "ceramic-white"), wobble=0, marks=0, gap=24)
    lathe("soil", [(0, 170), (60, 168), (98, 162)], (0, 0, 0), slot("soil", "soil"), sides=28)
    rng = random.Random(21)
    parts, spots = [], []
    shape = [(0, 0, 0), (0.2, 0.72, 0), (0.48, 1, 0.02), (0.78, 0.66, 0.06), (1, 0, 0.12)]
    for i in range(13):
        spin = i * 137.5 + rng.uniform(-15, 15)
        lean = 8 + 34 * (i / 12) ** 0.8
        way = Vector((math.cos(math.radians(spin)), math.sin(math.radians(spin)), 0))
        points, heading = [way * rng.uniform(8, 48) + Vector((0, 0, 160))], _turned((0, 0, 1), lean * 0.5, 0)
        heading = (way * math.sin(math.radians(lean * 0.5)) + Vector((0, 0, math.cos(math.radians(lean * 0.5))))).normalized()
        long, steps = rng.uniform(400, 560) * (1 - 0.18 * i / 12), 11
        for _ in range(steps):
            # Stems bow outwards under their own weight.
            heading = (heading + way * 0.055 * lean / 30 - Vector((0, 0, 0.02 * lean / 30))).normalized()
            points.append(points[-1] + heading * long / steps)
        parts.append(tube(f"stem{i}", [tuple(p) for p in points], 7, stem, radii=[8.5 - 0.55 * k for k in range(steps + 1)], sides=8))
        aside = heading.cross(way if lean > 12 else Vector((way.y, -way.x, 0))).normalized()
        for k in range(3, steps * 2 + 1):
            t = k / 2
            low = min(int(t), steps - 1)
            at, grow = points[low].lerp(points[low + 1], t - low), (points[low + 1] - points[low]).normalized()
            s = 1 if k % 2 else -1
            size = rng.uniform(62, 82) * (1 - 0.35 * (t / steps) ** 4)
            for side in (s, -s):
                out = aside * side * 0.95 + grow * rng.uniform(0.5, 0.75)
                spots.append((at + grow * (6 if side == s else -6), out, way * -0.3 + Vector((0, 0, 1)) + grow * 0.4, size, size * 0.46))
        spots.append((points[-1], heading, (way.x, way.y, 1), 66, 28))
    parts.append(_leaves("leaves", spots, leaf, shape))
    stretch(parts, (-w / 2, -w / 2, 158), (w / 2, w / 2, h))


@furniture(
    id="plant-pilea",
    name="Small round-leaved plant",
    category="Plants",
    size=(260, 260, 290),
    fits=["decor", "plant"],
    note="For a table, a counter or a shelf.",
)
def plant_pilea(item):
    w, _, h = item.size
    leaf, stem = slot("leaf", "leaf"), slot("stem", "leaf")
    pot = [(0, 0), (44, 0), (49, 3), (52, 9), (59, 62), (61, 98), (59, 102), (55, 101), (54, 94), (53, 86), (0, 85)]
    _pot("pot", pot, (0, 0, 0), slot("pot", "ceramic-stone"), wobble=0.5, marks=0.4, seed=5, gap=14)
    lathe("soil", [(0, 95), (54, 90)], (0, 0, 0), slot("soil", "soil"), sides=24)
    rng = random.Random(3)
    parts, spots = [], []
    shape = [(0, 0, 0), (0.08, 0.55, 0), (0.28, 0.92, 0.01), (0.52, 1, 0.03), (0.76, 0.82, 0.07), (0.93, 0.42, 0.12), (1, 0, 0.15)]
    for i in range(30):
        share = i / 29
        spin = math.radians(i * 137.5)
        way = Vector((math.cos(spin), math.sin(spin), 0))
        foot = Vector((0, 0, 96 + 62 * share))
        tip = foot + way * (92 - 62 * share + rng.uniform(-12, 12)) + Vector((0, 0, 6 + 74 * share + rng.uniform(-10, 14)))
        knee = foot.lerp(tip, 0.5) + Vector((0, 0, 14))
        parts.append(tube(f"stalk{i}", [tuple(foot), tuple(knee), tuple(tip)], 1.5, stem, sides=6))
        size = rng.uniform(44, 66) * (1 - 0.25 * share)
        spots.append((tip - way * size * 0.3, way + Vector((0, 0, -0.35 + 0.5 * share)), Vector((0, 0, 1)) + way * 0.5, size, size * 0.96))
    parts.append(rod("trunk", (0, 0, 90), (0, 0, 166), slot("trunk", "bark"), 4, 3, sides=8, edge=0.5))
    parts.append(_leaves("leaves", spots, leaf, shape))
    stretch(parts, (-w / 2, -w / 2, 88), (w / 2, w / 2, h))


@furniture(
    id="plant-pothos-hanging",
    name="Trailing pothos, hung from the ceiling",
    category="Plants",
    size=(480, 480, 1350),
    fits=["hanging-plant"],
    mount="ceiling",
)
def plant_pothos_hanging(item):
    w, _, h = item.size
    leaf, stem, cord = slot("leaf", "leaf"), slot("stem", "leaf"), slot("cord", "linen-oatmeal")
    rim_z, r = -620, 118
    pot = [(0, 0), (66, 0), (76, 4), (88, 16), (108, 70), (r, 130), (r + 1, 158), (r - 2, 163), (r - 7, 162), (r - 9, 152), (r - 10, 140), (0, 138)]
    _pot("pot", pot, (0, 0, rim_z - 163), slot("pot", "ceramic-white"), wobble=0.6, marks=0.5, seed=9, gap=20)
    lathe("soil", [(0, -14), (r - 9, -20)], (0, 0, rim_z), slot("soil", "soil"), sides=28)
    lathe("hook", [(0, 0), (22, 0), (22, -6), (8, -14), (0, -14)], (0, 0, 0), slot("hook", "brass"), sides=24)
    for i in range(3):
        a = math.radians(40 + 120 * i)
        c, s = math.cos(a), math.sin(a)
        line = [(0, 0, -12), (0, 0, -150), ((r + 3) * c, (r + 3) * s, rim_z - 6), ((r - 4) * c, (r - 4) * s, rim_z - 74), (70 * c, 70 * s, rim_z - 163), (0, 0, rim_z - 167)]
        tube(f"cord{i}", line, 2.6, cord, sides=8, curved=False)
    rng = random.Random(17)
    spots = []
    shape = [(0, 0, 0), (0.06, 0.6, -0.01), (0.22, 1, 0), (0.45, 0.94, 0.03), (0.72, 0.58, 0.09), (1, 0, 0.18)]
    vines = [(620, 0.0), (560, 0.5), (470, 0.3), (520, 0.8), (380, 0.1), (300, 0.6), (430, 0.9), (240, 0.4), (330, 0.2), (180, 0.7), (210, 0.0), (140, 0.5)]
    for i, (hang, sway) in enumerate(vines):
        spin = math.radians(i * 137.5 + 20)
        way = Vector((math.cos(spin), math.sin(spin), 0))
        line = [way * 40 + Vector((0, 0, rim_z - 14)), way * (r - 12) + Vector((0, 0, rim_z + 26)), way * (r + 26) + Vector((0, 0, rim_z - 22))]
        aside = Vector((-way.y, way.x, 0))
        steps = max(3, round(hang / 48))
        for k in range(1, steps + 1):
            drift = 14 * math.sin(k * 0.8 + sway * 6)
            line.append(way * (r + 30 + 10 * math.sin(k * 0.6 + sway * 4)) + aside * drift + Vector((0, 0, rim_z - 22 - hang * k / steps)))
        tube(f"vine{i}", [tuple(p) for p in line], 2.2, stem, sides=6)
        for k, (a, b) in enumerate(zip(line[1:], line[2:])):
            for n in (0.2, 0.7):
                at = a.lerp(b, n)
                side = aside * (1 if (k * 2 + round(n)) % 2 else -1)
                out = way * rng.uniform(0.25, 0.7) + side * rng.uniform(0.5, 1) + Vector((0, 0, rng.uniform(-0.9, -0.35)))
                size = rng.uniform(62, 92) * (1 - 0.3 * k / len(line))
                spots.append((at, out, way + Vector((0, 0, 0.8)), size, size * 0.78))
    for i in range(20):
        spin = math.radians(i * 137.5)
        way = Vector((math.cos(spin), math.sin(spin), 0))
        size = rng.uniform(72, 96)
        spots.append((way * rng.uniform(25, 95) + Vector((0, 0, rim_z + rng.uniform(0, 70))), way + Vector((0, 0, rng.uniform(-0.1, 0.6))), Vector((0, 0, 1)) - way * 0.3, size, size * 0.8))
    _leaves("leaves", spots, leaf, shape)
    fit(item, most=0.3)


# --- Tabletop decor --------------------------------------------------------------------------


@furniture(
    id="vase-branches",
    name="Stoneware vase with budding branches",
    category="Decor",
    size=(400, 400, 850),
    fits=["decor"],
)
def vase_branches(item):
    w, _, h = item.size
    clay, bark, bud = slot("vase", "ceramic-stone"), slot("branch", "bark"), slot("bud", "linen-white")
    vase = [
        (0, 0), (50, 0), (56, 3), (62, 12), (82, 60), (92, 108), (90, 150), (74, 190), (50, 216), (35, 230),
        (31, 246), (32, 262), (37, 274), (35, 278), (30, 276), (26, 262), (25, 244), (30, 224), (60, 190), (0, 150),
    ]  # fmt: skip
    _pot("vase", vase, (0, 0, 0), clay, wobble=1.8, marks=1.0, seed=2)
    rng = random.Random(8)
    parts, buds = [], []

    def twig(points, r1, r2, sides):
        radii = [r1 + (r2 - r1) * i / (len(points) - 1) for i in range(len(points))]
        parts.append(tube(f"twig{len(parts)}", [tuple(p) for p in points], r1, bark, radii=radii, sides=sides, curved=False))

    def bloom(at, direction, size):
        buds.append((at, Vector(direction).normalized(), size))

    for i in range(4):
        spin = 35 + i * 97
        lean = (12, 24, 18, 30)[i]
        # Every branch passes through the neck before it spreads.
        foot = Vector((-10 * math.cos(math.radians(spin)), -10 * math.sin(math.radians(spin)), 200))
        path = _wander(rng, foot, _turned((0, 0, 1), lean * 0.35, spin), 90, 2, 0.01)
        path += _wander(rng, path[-1], _turned((0, 0, 1), lean, spin), (560, 460, 500, 380)[i], 9, 0.13, 0.02)[1:]
        twig(path, 4.4, 1.5, 8)
        for k in range(4, len(path)):
            heading = _turned(path[k] - path[k - 1], rng.uniform(28, 55), rng.uniform(0, 360))
            side = _wander(rng, path[k], heading, rng.uniform(60, 170), 4, 0.16, 0.05)
            twig(side, 2.3, 1.1, 6)
            for a, b in zip(side, side[1:]):
                bloom(b, _turned(b - a, rng.uniform(20, 60), rng.uniform(0, 360)), rng.uniform(6.5, 11))
        bloom(path[-1], path[-1] - path[-2], 9)
    bm = bmesh.new()
    for at, direction, size in buds:
        turn = direction.to_track_quat("Z", "Y").to_matrix().to_4x4()
        egg = Matrix.Diagonal((0.62, 0.62, 1, 1))
        spot = Matrix.Translation((at + direction * size * 0.7) / 1000)
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=mm(size), matrix=spot @ turn @ egg)
    parts.append(uv(smooth(_object("buds", bm, bud), 180)))
    stretch(parts, (-w / 2, -w / 2, 195), (w / 2, w / 2, h))


@furniture(
    id="vase-trio",
    name="Three small ceramic vessels",
    category="Decor",
    size=(420, 250, 300),
    fits=["decor"],
)
def vase_trio(item):
    w, d, h = item.size
    white, stone, clay = slot("tall", "plaster"), slot("round", "ceramic-stone"), slot("low", "linen-clay")
    tall = [
        (0, 0), (46, 0), (52, 3), (56, 10), (62, 50), (62, 100), (54, 142), (36, 176), (23, 200), (18, 226),
        (18, 262), (23, 288), (27, 298), (25, 300), (20, 296), (14, 262), (14, 220), (0, 200),
    ]  # fmt: skip
    _pot("tall", tall, (-w / 2 + 64, d / 2 - 66, 0), white, sides=48, wobble=1.0, marks=0.5, seed=1)
    moon = [
        (0, 0), (40, 0), (45, 4), (62, 18), (80, 46), (87, 80), (82, 112), (64, 140), (42, 154), (34, 158),
        (33, 166), (37, 171), (35, 173), (29, 170), (27, 158), (0, 130),
    ]  # fmt: skip
    _pot("round", moon, (w / 2 - 90, d / 2 - 92, 0), stone, sides=52, wobble=1.4, marks=0.8, seed=3)
    low = [
        (0, 0), (30, 0), (34, 3), (50, 14), (60, 32), (62, 50), (58, 66), (54, 71), (50, 70), (52, 60),
        (54, 46), (44, 22), (0, 14),
    ]  # fmt: skip
    _pot("low", low, (-10, -d / 2 + 64, 0), clay, sides=48, wobble=1.2, marks=0.5, seed=5)
    fit(item)


@furniture(
    id="books-stack",
    name="Stacked books and a small bowl",
    category="Decor",
    size=(280, 220, 110),
    fits=["decor"],
)
def books_stack(item):
    w, d, h = item.size
    linen, sage = slot("cover", "linen-oatmeal"), slot("cover_accent", "linen-sage")
    paper, clay = slot("pages", "paper"), slot("bowl", "ceramic-white")

    def book(name, size, z, turn, cover, shift=(0, 0)):
        """A hardback lying flat, spine to the front."""
        bw, bd, bt = size
        board = 2.6
        parts = [
            box(f"{name}-low", (bw, bd, board), (0, 0, 0), cover, radius=0.9, segments=2),
            box(f"{name}-high", (bw, bd, board), (0, 0, bt - board), cover, radius=0.9, segments=2),
            box(f"{name}-pages", (bw - 9, bd - 9, bt - 2 * board), (0, 1.5, board), paper, radius=0),
        ]
        # The spine bulges, with a groove where the boards hinge.
        curve = [(-bd / 2 + 7, 0.2), (-bd / 2 + 3, 0), (-bd / 2 - 1, bt * 0.16), (-bd / 2 - 2.4, bt * 0.5)]
        curve += [(-bd / 2 - 1, bt * 0.84), (-bd / 2 + 3, bt), (-bd / 2 + 7, bt - 0.2)]
        parts.append(skin(f"{name}-spine", [[(x, y, t) for y, t in curve] for x in (-bw / 2, bw / 2)], cover, grain="x"))
        for part in parts:
            place(part, (*shift, z), (0, 0, turn))

    book("first", (278, 212, 30), 0, 0, linen, (0, 1))
    book("second", (246, 184, 22), 30, -3, sage, (-6, 4))
    book("third", (214, 158, 18), 52, 4, linen, (4, 2))
    bowl = [
        (0, 0), (20, 0), (22, 3), (34, 10), (46, 24), (50, 38), (49, 40), (46.5, 39), (42, 25), (30, 13), (0, 7),
    ]  # fmt: skip
    _pot("bowl", bowl, (22, 6, 70), clay, sides=40, wobble=0.7, marks=0.2, seed=4)
    fit(item)


# --- On the wall -----------------------------------------------------------------------------


def _picture_frame(name, width, height, depth, wood, centre=0, bar=16):
    """An oak frame with its back on the wall. Its lower edge is on z = 0."""
    outer = [(-width / 2, 0), (width / 2, 0), (width / 2, height), (-width / 2, height)]
    inner = [(-width / 2 + bar, bar), (width / 2 - bar, bar), (width / 2 - bar, height - bar), (-width / 2 + bar, height - bar)]
    rim(name, outer, inner, depth, wood, radius=2, at=(centre, 0, 0), rot=(90, 0, 0))


@furniture(
    id="art-plaster",
    name="Plaster relief in an oak frame",
    category="Wall decor",
    size=(700, 40, 900),
    fits=["wall-art"],
    mount="wall",
)
def art_plaster(item):
    w, d, h = item.size
    wood, plaster = slot("frame", "oak-light"), slot("relief", "plaster")
    _picture_frame("frame", w, h, d, wood)
    box("panel", (w - 24, 8, h - 24), (0, -7, 12), plaster, radius=0)

    def height(x, z):
        """Overlapping fans of soft ridges, plus one raised disc."""
        for cx, cz, reach, pitch in ((-330, 60, 520, 62), (340, 380, 330, 55)):
            # Below its centre an arc runs on straight down, like an arch.
            r = math.hypot(x - cx, max(0, z - cz)) if cx > 0 else math.hypot(x - cx, z - cz)
            fade = max(0, min(1, (reach - r) / 14))
            if fade:
                return 3 + 9 * fade * abs(math.sin(math.pi * r / pitch)) ** 0.7
        r = math.hypot(x + 90, z - 700)
        disc = 10 * min(1, (92 - r) / 16) ** 0.6 if r < 92 else 0
        return disc + 3 + 0.7 * math.sin(x * 0.045 + 1.6 * math.sin(z * 0.02)) * math.sin(z * 0.038)

    across, up = 72, 94
    rows = []
    for j in range(up + 1):
        z = 14 + (h - 28) * j / up
        line = [(-w / 2 + 14 + (w - 28) * i / across, z) for i in range(across + 1)]
        # The plaster thins out where it meets the frame, or every ridge would show as a tooth along the oak.
        rows.append([(x, -11.2 - height(x, z) * min(1, (min(w / 2 - 14 - abs(x), z - 14, h - 14 - z) + 6) / 40), z) for x, z in line])
    sheet("relief", rows, plaster)


@furniture(
    id="art-line-pair",
    name="Pair of abstract prints",
    category="Wall decor",
    size=(1100, 30, 700),
    fits=["wall-art"],
    mount="wall",
)
def art_line_pair(item):
    w, d, h = item.size
    wood, paper = slot("frame", "oak-light"), slot("paper", "paper")
    warm, cool = slot("shape_warm", "linen-clay"), slot("shape_cool", "linen-sage")
    one = (w - 60) / 2
    face = -d + 14

    def shape(name, outline, material, centre, lift):
        """A printed shape, raised by a fraction of a millimetre so nothing flickers."""
        slab(name, outline, 0.4, (centre, face - lift, 0), material, radius=0, rot=(90, 0, 0))

    def disc(cx, cz, r, start=0, stop=360, steps=48):
        turns = [math.radians(start + (stop - start) * i / steps) for i in range(steps + (stop - start < 360))]
        return [(cx + r * math.cos(a), cz + r * math.sin(a)) for a in turns]

    def stroke(name, points, material, centre, width=2.2):
        tube(name, [(centre + x, face - 1, z) for x, z in points], width, material, sides=6)

    for s in (-1, 1):
        centre = s * (w - one) / 2
        _picture_frame(f"frame{s}", one, h, d, wood, centre, bar=14)
        box(f"paper{s}", (one - 20, -face - 2, h - 20), (centre, (face - 2) / 2 + 1, 10), paper, radius=0)

    left, right = -(w - one) / 2, (w - one) / 2
    shape("sun", disc(48, 455, 82), warm, left, 0.1)
    shape("hill", disc(-30, 175, 130, 0, 180), cool, left, 0.5)
    stroke("horizon", [(-185, 172), (-60, 170), (70, 173), (185, 171)], warm, left, 1.6)
    stroke("line", [(-150, 330), (-85, 395), (-20, 345), (45, 300), (110, 345), (160, 320)], cool, left)

    shape("arch", [(-40, 130), (110, 130), *disc(35, 330, 75, 0, 180, 32)], cool, right, 0.1)
    shape("stone", [(x - 62, z + 210) for x, z in superellipse(74, 52, 2.3, 48)], warm, right, 0.5)
    shape("pebble", [(x - 70, z + 306) for x, z in superellipse(50, 34, 2.2, 40)], warm, right, 0.5)
    for i in range(3):
        r = 96 + i * 15
        points = [(35 + r * math.cos(a), 330 + r * math.sin(a)) for a in (math.pi * k / 12 for k in range(13))]
        stroke(f"ripple{i}", [(35 + r, 131), *points, (35 - r, 330 - 26 + i * 8)], cool if i % 2 else warm, right, 1.5)


@furniture(
    id="mirror-arch",
    name="Arched mirror, thin oak frame",
    category="Wall decor",
    size=(700, 40, 1700),
    fits=["mirror"],
    mount="wall",
    note="Hung flat on the wall, or stood against it.",
)
def mirror_arch(item):
    w, d, h = item.size
    wood, glass, back = slot("frame", "oak-light"), slot("mirror", "mirror"), slot("back", "oak-white")

    def arch(inset, steps=48):
        r = w / 2 - inset
        turns = [math.pi * i / steps for i in range(steps + 1)]
        return [(-r, inset), (r, inset), *((r * math.cos(a), h - w / 2 + r * math.sin(a)) for a in turns)]

    bar = 18
    rim("frame", arch(0), arch(bar), d, wood, radius=3, rot=(90, 0, 0), grain="y")
    slab("back", arch(bar - 4), 8, (0, -6, 0), back, radius=0, grain="y", rot=(90, 0, 0))
    slab("mirror", arch(bar - 4), 4, (0, -d + 14, 0), glass, radius=0, grain="y", rot=(90, 0, 0))


@furniture(
    id="wall-shelf-oak",
    name="Floating oak shelf with ceramics",
    category="Wall decor",
    size=(900, 220, 240),
    fits=["wall-shelf"],
    mount="wall",
    surface=36,
)
def wall_shelf_oak(item):
    w, d, h = item.size
    wood, white = slot("shelf", "oak-light"), slot("vase", "ceramic-white")
    stone, sage = slot("jar", "ceramic-stone"), slot("cup", "linen-sage")
    thick = 36
    box("shelf", (w, d, thick), (0, -d / 2, 0), wood, radius=5)
    tall = h - thick
    bottle = [
        (0, 0), (32, 0), (37, 3), (42, 14), (46, 48), (42, 84), (28, 112), (15, 134), (12, 156), (13, 186),
        (17, tall - 2), (15, tall), (11, tall - 4), (9, 156), (0, 140),
    ]  # fmt: skip
    _pot("bottle", bottle, (-300, -112, thick), white, sides=44, wobble=0.8, marks=0.3, seed=1)
    jar = [
        (0, 0), (36, 0), (42, 4), (56, 24), (61, 50), (56, 78), (42, 96), (37, 100), (37, 106), (34, 107),
        (31, 102), (0, 84),
    ]  # fmt: skip
    _pot("jar", jar, (-182, -122, thick), stone, sides=48, wobble=1.2, marks=0.7, seed=6)
    cup = [(0, 0), (24, 0), (28, 4), (34, 26), (37, 58), (35.5, 60), (33, 58), (30, 26), (0, 8)]
    _pot("cup", cup, (268, -104, thick), sage, sides=40, wobble=0.8, marks=0.4, seed=9)


# --- Curtains --------------------------------------------------------------------------------


def _cloth(name, x0, x1, y, low, high, pitch, depth, material, seed, rows=9, steps=10):
    """Hanging cloth from x0 to x1 with folds `pitch` mm apart, reaching `depth` mm either side of y.

    Folds are even at the heading tape and loosen towards the hem.
    """
    rng = random.Random(seed)
    waves = max(2, round((x1 - x0) / pitch))
    size = [rng.uniform(0.45, 1) for _ in range(waves + 1)]
    # Where each fold starts by the time it reaches the hem, as a share of the width.
    starts = [0]
    for _ in range(waves):
        starts.append(starts[-1] + rng.uniform(0.6, 1.4))
    starts = [s / starts[-1] for s in starts]
    grid = []
    for j in range(rows + 1):
        fall = j / rows
        loose = 0.15 + 0.85 * math.sin(math.pi / 2 * fall)
        row = []
        for i in range(waves * steps + 1):
            k = min(i // steps, waves - 1)
            t = i / steps - k
            blend = t * t * (3 - 2 * t)
            swing = 1 - loose * (1 - (size[k] + (size[k + 1] - size[k]) * blend))
            a = 2 * math.pi * t
            # Leaning the wave over makes round folds instead of a plain sine.
            even = (k + t) / waves
            hung = starts[k] + (starts[k + 1] - starts[k]) * t
            x = x0 + (x1 - x0) * (even + (hung - even) * loose + 0.1 * math.sin(2 * a) / waves)
            # No fold hangs dead straight: each wanders, and swells and thins on its way down.
            u = k + t
            x += pitch * 0.34 * fall**0.7 * noise.noise(Vector((u * 0.55, fall * 2.1, seed)))
            reach = depth * (0.62 + 0.38 * fall) * swing * (1.14 + 0.42 * fall**0.5 * noise.noise(Vector((u * 0.8 + 40, fall * 2.6, seed))))
            reach = min(reach, depth)
            row.append((min(max(x, x0), x1), y + reach * math.cos(a), high + (low - high) * fall))
        grid.append(row)
    return both_sides(sheet(name, grid, material))


def _curtain(item):
    """Sheers drawn part way back, behind linen drapes gathered at each side."""
    w, d, h = item.size
    track, sheer, drape = slot("track", "metal-white"), slot("sheer", "sheer"), slot("drape", "linen-oatmeal")
    rail = 26
    sheer_y, drape_y = -40, -d + 48
    for y in (sheer_y, drape_y):
        box(f"track{y}", (w, 24, rail), (0, y, h - rail), track, radius=3)
    # One bracket plate ties both tracks to the wall.
    count = max(3, round(w / 900) + 1)
    for i in range(count):
        x = (i - (count - 1) / 2) * (w - 160) / (count - 1)
        box(f"bracket{i}", (30, d - 36, 5), (x, -(d - 36) / 2, h - 5), track, radius=1)
    top = h - rail - 7
    side = w * 0.14
    for s in (-1, 1):
        x0, x1 = sorted((s * (w / 2 - 4), s * w * 0.24))
        _cloth(f"sheer{s}", x0, x1, sheer_y, 0, top, 78, 30, sheer, seed=w * s, rows=18, steps=10)
        x0, x1 = sorted((s * w / 2, s * (w / 2 - side)))
        folds = max(4, round(side / 66))
        _cloth(f"drape{s}", x0, x1, drape_y, 0, top, side / folds, 47, drape, seed=w + s, rows=24, steps=14)
        box(f"tape{s}", (side - 8, 5, 24), ((x0 + x1) / 2, drape_y, top - 24), drape, radius=1, segments=1)
        for k in range(folds * 2):
            x = x0 + side * (k + 0.5) / (folds * 2)
            box(f"glider{s}{k}", (5, 8, 14), (x, drape_y, top - 4), track, radius=0)
    fit(item)


for _width in (3000, 2600, 1700):
    furniture(
        id=f"curtain-{_width}",
        name=f"Sheer and linen curtains, {_width / 1000:g} m",
        category="Curtains",
        size=(_width, 160, 2520),
        fits=["curtain"],
        mount="wall",
    )(_curtain)
