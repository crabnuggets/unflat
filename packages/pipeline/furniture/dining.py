"""Dining tables, chairs, a bench and tableware."""

import math

import bmesh
from mathutils import Vector

from furniture._forms import dome, fit, superellipse
from furniture._joinery import leg, loft, pot, rect_top, round_top, shell, soft_shell, spline, squircle, sweep
from kit import _object, _vec, box, cylinder, furniture, lathe, place, slab, slot, smooth, uv


def four_leg_table(item, wood, top, thickness, corner):
    """A top on an inset apron, with rounded legs that lean out a little towards the corners."""
    w, d, h = item.size
    under = h - thickness
    rect_top("top", w, d, thickness, h, top, corner=corner)
    x, y = w / 2 - 78, d / 2 - 74
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(f"leg{sx}{sy}", (sx * x, sy * y, under), (sx * (x + 34), sy * (y + 30), 0), 62, 36, wood, end=2)
    for s in (-1, 1):
        box(f"long{s}", (2 * x, 22, 74), (0, s * (y - 4), under - 74), wood, radius=3)
        box(f"short{s}", (22, 2 * y, 74), (s * (x - 4), 0, under - 74), wood, radius=3)


@furniture(
    id="dining-oak-rect",
    name="Oak dining table",
    category="Tables",
    size=(1600, 850, 740),
    fits=["dining-table"],
    surface=740,
    note="Seats 6. Slim 28 mm top with an under-bevel.",
)
def dining_oak_rect(item):
    wood = slot("frame", "oak-light")
    four_leg_table(item, wood, wood, thickness=28, corner=28)


@furniture(
    id="dining-white-oak",
    name="White dining table, oak legs",
    category="Tables",
    size=(1400, 800, 740),
    fits=["dining-table"],
    surface=740,
    note="Seats 4. Matt white top.",
)
def dining_white_oak(item):
    four_leg_table(item, slot("legs", "oak-light"), slot("top", "lacquer-white"), thickness=26, corner=60)


@furniture(
    id="dining-oak-round",
    name="Round oak dining table",
    category="Tables",
    size=(1200, 1200, 740),
    fits=["dining-table"],
    surface=740,
    note="Seats 4. Fluted pedestal.",
)
def dining_oak_round(item):
    w, _, h = item.size
    top, base = slot("top", "oak-light"), slot("base", "oak-light")
    round_top("top", w / 2, 30, h, top, under=22)
    cylinder("collar", 250, 16, (0, 0, h - 46), base, edge=4, sides=64)
    flutes, points = 30, 6
    rings = []
    for z, r in ((20, 206), (h - 44, 206)):
        ring = []
        for i in range(flutes * points):
            a = 2 * math.pi * i / (flutes * points)
            scallop = abs(math.sin(math.pi * i / points))
            ring.append(((r - 9 + 9 * scallop) * math.cos(a), (r - 9 + 9 * scallop) * math.sin(a), z))
        rings.append(ring)
    loft("pedestal", rings, base, angle=50)
    cylinder("foot", 290, 24, (0, 0, 0), base, edge=8, sides=72)


def woven_seat(name, corners, z, rail, cord, pitch=7.0, sag=9):
    """A papercord seat of four triangles that meet in the middle, wrapped over round rails.

    `corners` are the rail centre lines at front-left, front-right, back-right and back-left.
    """
    fl, fr, br, bl = [Vector((*c, z)) for c in corners]
    middle = (fl + fr + br + bl) / 4
    wrap = [math.radians(a) for a in (215, 160, 115, 70, 25)]
    bm = bmesh.new()
    for a, b in ((fl, fr), (fr, br), (br, bl), (bl, fl)):
        run = b - a
        cords = round(run.length / pitch)
        out = Vector((run.y, -run.x, 0)).normalized()
        columns = []
        for k in range(cords):
            for part, lift in ((0, 0), (0.28, 1.9), (0.72, 1.9)):
                columns.append(((k + part) / cords, lift))
        columns.append((1, 0))
        strips = []
        for t, lift in columns:
            start = a + run * t
            reach = 1 - abs(2 * t - 1)
            stop = (a if t < 0.5 else b).lerp(middle, reach)
            r = rail + 2 + lift
            strip = [start + out * r * math.sin(w) + Vector((0, 0, r * math.cos(w))) for w in wrap]
            for f in (0.12, 0.55, 1):
                p = start.lerp(stop, f)
                p.z += r - sag * (reach * f) ** 0.8 - (1.6 if f == 1 else 0)
                strip.append(p)
            strips.append([bm.verts.new(_vec(p)) for p in strip])
        for s, q in zip(strips, strips[1:]):
            for i in range(len(s) - 1):
                bm.faces.new((s[i], q[i], q[i + 1], s[i + 1]))
    floor = [bm.verts.new(_vec(c - Vector((0, 0, rail * 0.7)))) for c in (fl, bl, br, fr)]
    bm.faces.new(floor)
    obj = _object(name, bm, cord)
    smooth(obj, 80)
    return uv(obj, "x")


@furniture(
    id="chair-papercord",
    name="Oak chair, papercord seat",
    category="Chairs",
    size=(550, 520, 760),
    fits=["dining-chair"],
    note="Seat height 450.",
)
def chair_papercord(item):
    w, d, h = item.size
    wood, cord = slot("frame", "oak-light"), slot("seat", "papercord")
    z = 432
    front, rear, fy, by = 224, 188, -d / 2 + 40, 176
    for s in (-1, 1):
        sweep(f"front{s}", [(s * (front + 6), fy - 26, 0), (s * front, fy, z - 80), (s * front, fy, z + 14)], [27, 37, 35], [27, 37, 35], wood, up=(0, 1, 0), end=4)
        back = [(s * (rear + 12), d / 2 - 14, 0), (s * rear, by, z - 40), (s * (rear + 6), by + 14, z + 120), (s * (rear + 22), by + 12, h - 52)]
        sweep(f"back{s}", back, [28, 38, 33, 25], [28, 38, 33, 25], wood, up=(0, 1, 0), end=3, per=5)
        sweep(f"side{s}", [(s * front, fy, z), (s * rear, by, z)], 28, 28, wood)
        sweep(f"stretch{s}", [(s * (front + 3), fy - 8, 235), (s * (rear + 5), by + 32, 235)], [15, 15], [21, 21], wood)
    sweep("front-rail", [(-front, fy, z), (front, fy, z)], 28, 28, wood)
    sweep("back-rail", [(-rear, by, z), (rear, by, z)], 28, 28, wood)
    sweep("cross", [(-206, -22, 235), (206, -22, 235)], 15, 21, wood)
    woven_seat("seat", [(-front, fy), (front, fy), (rear, by), (-rear, by)], z, 14, cord)
    # The crest wraps forward at both ends, so it doubles as a short arm rest.
    crest = [(-w / 2 + 11, 62, h - 50), (-w / 2 + 40, 148, h - 43), (-142, 215, h - 37), (0, d / 2 - 19, h - 34)]
    crest += [(-x, y, height) for x, y, height in crest[2::-1]]
    sweep("crest", crest, [23, 24, 23, 22, 23, 24, 23], [34, 48, 62, 68, 62, 48, 34], wood, radius=10.5, end=10, per=6)
    sweep("splat", [(0, by + 2, z + 4), (0, by + 24, z + 130), (0, d / 2 - 20, h - 60)], [74, 88, 128], 11, wood, radius=4, up=(0, 1, 0), grain="z")


@furniture(
    id="chair-spindle",
    name="Oak spindle-back chair",
    category="Chairs",
    size=(480, 520, 800),
    fits=["dining-chair"],
    note="Dished solid seat, 450 high.",
)
def chair_spindle(item):
    w, d, h = item.size
    wood = slot("frame", "oak-light")
    seat, cy = 450, -24

    def saddle(u, v):
        x, y = squircle(u, v, 3.4)
        dip = 15 * (1 - min(1, x * x + (y - 0.1) ** 2)) ** 0.8 * (1 + 0.25 * math.cos(3 * x))
        return x * (225 - 12 * y), cy + y * 208, seat - 15 - dip - 5 * max(0, -y) ** 4

    shell("seat", saddle, 30, wood, 28, 28, radius=11)
    for sx in (-1, 1):
        leg(f"front{sx}", (sx * 158, cy - 140, seat - 34), (sx * 204, -d / 2 + 13, 0), 36, 25, wood, end=3)
        leg(f"back{sx}", (sx * 150, cy + 140, seat - 34), (sx * 196, d / 2 - 17, 0), 36, 25, wood, end=3)
        sweep(f"stretch{sx}", [(sx * 180, -191, 210), (sx * 177, 6, 210), (sx * 174, 183, 210)], [15, 21, 15], [15, 21, 15], wood, grain="y")
    sweep("cross", [(-177, 6, 210), (0, 6, 210), (177, 6, 210)], [15, 21, 15], [15, 21, 15], wood)
    top = h - 30

    def crest_y(x):
        return d / 2 - 14 - 74 * (x / 240) ** 2

    path = [(x, crest_y(x), top - 7 * (x / 240) ** 2) for x in (-w / 2 + 2, -165, -80, 0, 80, 165, w / 2 - 2)]
    sweep("crest", path, [21, 24, 25, 25, 25, 24, 21], [44, 54, 59, 60, 59, 54, 44], wood, radius=10, end=9, per=5)
    count = 8
    for i in range(count):
        t = 2 * i / (count - 1) - 1
        foot = (t * 172, cy + 172 - 44 * t * t, seat - 24)
        head = (t * 206, crest_y(t * 206), top - 18)
        waist = [(a * 0.6 + b * 0.4) for a, b in zip(foot, head)]
        thick = 5 if abs(t) == 1 else 0
        sizes = [11 + thick, 15 + thick, 9 + thick]
        sweep(f"spindle{i}", [foot, waist, head], sizes, sizes, wood, up=(0, 1, 0), end=1, steps=2, grain="z")


@furniture(
    id="chair-linen",
    name="Linen dining chair",
    category="Chairs",
    size=(500, 560, 790),
    fits=["dining-chair"],
    note="Upholstered shell on oak legs. Seat height 470.",
)
def chair_linen(item):
    w, d, h = item.size
    fabric, wood = slot("fabric", "linen-oatmeal"), slot("legs", "oak-light")
    thick = 44
    # Side profile from the front lip to the top of the back, as (half width, y, z).
    profile = [(214, -d / 2 + 22, 424), (222, -165, 436), (226, -50, 430), (228, 70, 428), (228, 160, 450)]
    profile += [(228, 208, 520), (224, 226, 610), (214, 242, 700), (196, d / 2 - 22, h - 23)]
    profile = [Vector(p) for p in profile]

    def surface(u, v):
        u, v = squircle(u, v, 5)
        half, y, z = spline(profile, (v + 1) / 2)
        hug = abs(u) ** 2.4
        up = max(0, min(1, (v + 0.15) / 0.5))
        return u * half, y - 78 * hug * up * (1.15 - 0.5 * up), z + 26 * hug * (1 - up)

    soft_shell("shell", surface, thick, fabric, 24, 36)

    def seat(u, v):
        x, y = squircle(u, v, 3.5)
        return x * 184, -58 + y * 172, 459 + 6 * (1 - x * x) * (1 - y * y)

    soft_shell("pad", seat, 26, fabric, 16, 16)
    for sx in (-1, 1):
        leg(f"front{sx}", (sx * 150, -150, 420), (sx * 237, -d / 2 + 30, 0), 38, 24, wood, end=3)
        leg(f"back{sx}", (sx * 145, 120, 420), (sx * 228, d / 2 - 40, 0), 38, 24, wood, end=3)
    for y in (-150, 120):
        box(f"bearer{y}", (330, 40, 22), (0, y, 392), wood, radius=4)


@furniture(
    id="stool-bar-round-back",
    name="Bar stool, round back",
    category="Chairs",
    size=(460, 470, 830),
    fits=["dining-chair"],
    note="Seat height 650, for a 900 mm counter.",
)
def stool_bar_round_back(item):
    w, d, h = item.size
    wood, cloth = slot("frame", "oak-light"), slot("seat", "linen-oatmeal")
    seat, fy, by = 650, -142, 146
    under = seat - 62
    outline = superellipse(208, 200, 2.7)
    slab("apron", [(x * 0.94, y * 0.94) for x, y in outline], 26, (0, 0, under - 8), wood, radius=6)
    dome(outline, 54, "seat", cloth, (0, 0, seat - 50), edge=22, puff=9)
    # The back legs run on up to the rail. Front legs lean out a little.
    foot_f, foot_b = (184, -d / 2 + 14), (178, d / 2 - 13)
    for s in (-1, 1):
        sweep(f"front{s}", [(s * foot_f[0], foot_f[1], 0), (s * 152, fy, under + 8)], [25, 34], [25, 34], wood, up=(0, 1, 0), end=3)
        back = [(s * foot_b[0], foot_b[1], 0), (s * 167, by + 14, under), (s * 169, by + 20, seat + 60), (s * 173, by + 27, h - 44)]
        sweep(f"back{s}", back, [25, 34, 30, 22], [25, 34, 30, 22], wood, up=(0, 1, 0), end=3, per=5)

    def at(s, z, rear):
        """The middle of a leg at height `z`."""
        t = z / under
        x, y = (foot_b if rear else foot_f)
        return (s * (x + ((167 if rear else 152) - x) * t), y + ((by + 14 if rear else fy) - y) * t, z)

    for s in (-1, 1):
        sweep(f"side{s}", [at(s, 300, False), at(s, 300, True)], [15, 15], [22, 22], wood)
    sweep("footrest", [at(-1, 215, False), at(1, 215, False)], [20, 20], [28, 28], wood, radius=6)
    sweep("rear", [at(-1, 340, True), at(1, 340, True)], [15, 15], [22, 22], wood)
    # A low rail that wraps round the sitter.
    wrap = [(-w / 2 + 12, 24), (-w / 2 + 20, 104), (-158, 180), (-82, 212), (0, d / 2 - 14)]
    wrap += [(-x, y) for x, y in wrap[3::-1]]
    rail = [(x, y, h - 34 - 5 * abs(x) / 230) for x, y in wrap]
    sweep("rail", rail, [20, 22, 23, 24, 24, 24, 23, 22, 20], [36, 48, 58, 64, 66, 64, 58, 48, 36], wood, radius=10, end=9, per=5)
    fit(item)


@furniture(
    id="bench-oak",
    name="Oak bench",
    category="Chairs",
    size=(1300, 350, 450),
    fits=["dining-bench"],
    surface=450,
    note="Solid oak with through-tenons.",
)
def bench_oak(item):
    w, d, h = item.size
    wood = slot("frame", "oak-light")
    top, x = 34, w / 2 - 190
    rect_top("seat", w, d, top, h, wood, corner=24, under=6, soft=4)
    for s in (-1, 1):
        sweep(f"panel{s}", [(s * (x + 24), 0, 0), (s * x, 0, h - top)], [d - 34, d - 70], 32, wood, radius=6, up=(1, 0, 0), grain="z")
        for y in (-1, 1):
            box(f"tenon{s}{y}", (28, 62, 8), (s * x, y * 82, h - 7.6), wood, radius=0.8, grain="y")
        box(f"key{s}", (26, 15, 62), (s * (x + 46), 0, 243), wood, radius=3, grain="z")
    box("stretcher", (2 * x + 150, 26, 82), (0, 0, 232), wood, radius=5)


@furniture(
    id="tableware",
    name="Stoneware for two",
    category="Decor",
    size=(900, 350, 160),
    fits=["decor"],
    note="Two place settings and a carafe.",
)
def tableware(item):
    w, d, h = item.size
    linen, stone = slot("mats", "linen-oatmeal"), slot("plates", "ceramic-stone")
    white, wood = slot("bowls", "ceramic-white"), slot("chopsticks", "oak-light")
    mat = 390
    for s in (-1, 1):
        x = s * (w - mat) / 2
        place(rect_top(f"mat{s}", mat, d, 3, 3, linen, corner=10, under=0.6, soft=0.8), (x, 0, 0))
        plate = [(0, 3), (74, 3), (78, 6), (112, 13), (126, 21), (127, 23.5), (124, 24), (108, 17.5), (76, 12), (0, 11)]
        lathe(f"plate{s}", plate, (x, -18, 0), stone, sides=56)
        pot(f"bowl{s}", [(30, 0), (33, 5), (56, 24), (69, 48), (71, 58)], (x + 4, -14, 11.5), white, wall=5, sides=44)
        pot(f"cup{s}", [(29, 0), (34, 6), (36, 34), (35, 72)], (x + s * 142, 112, 3), white, wall=4, sides=32)
        for i in (0, 1):
            sweep(f"stick{s}{i}", [(x - 105, -150 + i * 11, 13), (x + 118, -147 + i * 9, 10)], [7, 4.5], [7, 4.5], wood, end=1, steps=1)
        box(f"rest{s}", (16, 34, 8), (x - 78, -144, 3), stone, radius=3)
    carafe = [(40, 0), (45, 8), (47, 40), (42, 72), (25, 104), (20, 122), (22, 145), (26, h - 1.6)]
    pot("carafe", carafe, (0, 60, 0), stone, wall=4)
