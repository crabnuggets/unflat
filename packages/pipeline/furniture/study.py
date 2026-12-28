"""Desks, office chairs and things that go on or above a desk."""

import math

import bmesh
from mathutils import Vector

from furniture._joinery import drawers, leg, pot, rect_top, shell, soft_shell, spline, squircle, sweep
from kit import _object, _vec, box, cylinder, furniture, lathe, place, rounded_rect, slab, slot, smooth, tube, uv


def drawer_box(name, width, depth, height, at, frame, fronts, columns=1):
    """A shallow oak case under a desk top. `at` is the bottom centre of its front face."""
    x, y, z = at
    board = 16
    middle = y + depth / 2
    for s in (-1, 1):
        box(f"{name}-side{s}", (board, depth, height), (x + s * (width - board) / 2, middle, z), frame, radius=1.5)
    box(f"{name}-base", (width - 2 * board, depth - 2, board), (x, middle + 1, z), frame, radius=1)
    box(f"{name}-back", (width - 2 * board, board, height - board), (x, y + depth - board / 2, z + board), frame, radius=0)
    drawers(f"{name}-front", (width - 2 * board, height - board), (x, y + 2, z + board), fronts, columns, scoop=(130, 20))


@furniture(
    id="desk-oak",
    name="Oak desk",
    category="Desks",
    size=(1400, 700, 740),
    fits=["desk"],
    surface=740,
    note="One shallow drawer, on the right.",
)
def desk_oak(item):
    w, d, h = item.size
    wood, fronts = slot("frame", "oak-light"), slot("fronts", "lacquer-white")
    top = 25
    rect_top("top", w, d, top, h, wood, corner=22, under=12)
    under = h - top
    x, y = w / 2 - 66, d / 2 - 60
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(f"leg{sx}{sy}", (sx * x, sy * y, under), (sx * (x + 30), sy * (y + 26), 0), 54, 30, wood, end=2)
    rail = 60
    box("back", (2 * x, 20, rail), (0, y, under - rail), wood, radius=3)
    for s in (-1, 1):
        box(f"side{s}", (20, 2 * y, rail), (s * x, 0, under - rail), wood, radius=3)
    drawer = 560
    left = x - 10 - drawer
    box("rail", (left + x, 20, rail), ((left - x) / 2, -y + 6, under - rail), wood, radius=3)
    drawer_box("drawer", drawer, 420, 96, (left + drawer / 2, -y - 14, under - 96), wood, fronts)


@furniture(
    id="desk-oak-long",
    name="Long oak desk",
    category="Desks",
    size=(2000, 600, 740),
    fits=["desk"],
    surface=740,
    note="For two people, each with two drawers.",
)
def desk_oak_long(item):
    w, d, h = item.size
    wood, fronts = slot("frame", "oak-light"), slot("fronts", "lacquer-white")
    top = 28
    rect_top("top", w, d, top, h, wood, corner=22, under=12)
    under = h - top
    x, y = w / 2 - 70, d / 2 - 62
    for sx in (-1, 0, 1):
        for sy in (-1, 1):
            leg(f"leg{sx}{sy}", (sx * x, sy * y, under), (sx * (x + 32), sy * (y + 28), 0), 56, 32, wood, end=2)
    box("back", (2 * x, 20, 70), (0, y, under - 70), wood, radius=3)
    for s in (-1, 1):
        box(f"side{s}", (20, 2 * y, 70), (s * x, 0, under - 70), wood, radius=3)
        drawer_box(f"unit{s}", x - 70, 400, 104, (s * x / 2, -y - 12, under - 104), wood, fronts, columns=2)


@furniture(
    id="desk-standing",
    name="Standing desk",
    category="Desks",
    size=(1600, 750, 740),
    fits=["desk"],
    surface=740,
    note="Shown at sitting height. The legs extend.",
)
def desk_standing(item):
    w, d, h = item.size
    wood, frame, dark = slot("top", "oak-light"), slot("legs", "metal-white"), slot("control", "plastic-dark")
    top = 25
    rect_top("top", w, d, top, h, wood, corner=40, under=8)
    under = h - top
    for s in (-1, 1):
        x = s * (w / 2 - 230)
        sweep(f"foot{s}", [(x, -d / 2 + 30, 22), (x, -120, 27), (x, 120, 27), (x, d / 2 - 30, 22)], 72, [20, 32, 32, 20], frame, radius=8, end=8, grain="y")
        for y in (-1, 1):
            cylinder(f"glide{s}{y}", 18, 12, (x, y * (d / 2 - 70), 0), dark, edge=2, sides=20)
        box(f"sleeve{s}", (84, 56, 430), (x, 0, 40), frame, radius=9)
        box(f"inner{s}", (70, 42, under - 470), (x, 0, 468), frame, radius=7)
        box(f"arm{s}", (60, d - 160, 26), (x, 0, under - 26), frame, radius=4)
    box("beam", (w - 460, 60, 38), (0, 0, under - 42), frame, radius=4)
    box("tray", (760, 130, 6), (0, 190, under - 86), frame, radius=2)
    for y in (125, 255):
        box(f"tray-side{y}", (760, 5, 60), (0, y, under - 86), frame, radius=2, segments=1)
    for x in (-340, 340):
        box(f"tray-hook{x}", (20, 110, 5), (x, 190, under - 6), frame, radius=1, segments=1)
        box(f"tray-stem{x}", (20, 5, 40), (x, 250, under - 40), frame, radius=1, segments=1)
    box("control", (118, 60, 18), (w / 2 - 280, -d / 2 + 34, under - 18), dark, radius=5)
    for i in (-1, 0, 1):
        cylinder(f"button{i}", 7, 3, (w / 2 - 280 + i * 28, -d / 2 + 4, under - 9), frame, edge=1, rot=(90, 0, 0), sides=20)


def star_base(radius, hub, metal, wheels=None, rise=92, arms=5):
    """Tapered arms with one pointing forwards, on castors or low glides."""
    for i in range(arms):
        a = math.radians(-90 + 360 / arms * i)
        c, s = math.cos(a), math.sin(a)
        tip = rise - 26 if wheels else 20
        path = [(18 * c, 18 * s, rise), (radius * 0.5 * c, radius * 0.5 * s, rise * 0.55 + tip * 0.45), (radius * c, radius * s, tip)]
        sweep(f"arm{i}", path, [48, 38, 26], [34, 26, 18], metal, radius=8, end=5, per=4)
        x, y = radius * c, radius * s
        if not wheels:
            cylinder(f"glide{i}", 13, 14, (x * 0.965, y * 0.965, 0), metal, edge=3, sides=20)
            continue
        cylinder(f"stem{i}", 6, 24, (x, y, 46), metal, edge=0, sides=12)
        for side in (-1, 1):
            along = 25 * side - (9 if side > 0 else -9)
            # Lay the wheel on its side, then swing it so that it rolls around the base.
            cylinder(f"wheel{i}{side}", 26, 18, (x + c * (along + side * -4), y + s * (along + side * -4), 17), wheels, edge=4, rot=(0, 90, math.degrees(a)), sides=20)
        box(f"hood{i}", (16, 44, 26), (x, y, 28), wheels, radius=6, rot=(0, 0, math.degrees(a)), segments=2)
    cylinder("hub", hub, 44, (0, 0, rise - 24), metal, top=hub * 0.86, edge=5)


@furniture(
    id="office-chair-linen",
    name="Linen task chair",
    category="Chairs",
    size=(640, 640, 1000),
    fits=["office-chair"],
    note="White frame on castors. Seat height 470.",
)
def office_chair_linen(item):
    w, d, h = item.size
    fabric, frame, dark = slot("fabric", "linen-oatmeal"), slot("frame", "metal-white"), slot("castors", "plastic-dark")
    star_base(d / 2 - 21, 38, frame, dark)
    cylinder("sleeve", 27, 150, (0, 0, 100), frame, edge=3, sides=32)
    cylinder("lift", 15, 170, (0, 0, 240), dark, edge=1, sides=24)
    box("mechanism", (190, 250, 44), (0, 10, 385), frame, radius=12)
    sweep("lever", [(90, -30, 402), (170, -40, 404), (228, -44, 398)], [9, 9, 20], [9, 9, 9], dark, end=3)

    def seat(u, v):
        x, y = squircle(u, v, 4.5)
        return x * 226, -30 + y * 220, 442 + 12 * x * x - 16 * max(0, -y) ** 3

    soft_shell("seat", seat, 62, fabric, 20, 20)
    profile = [Vector(p) for p in ((192, 211, 540), (214, 200, 640), (222, 212, 760), (216, 244, 880), (188, d / 2 - 23, h - 24))]

    def back(u, v):
        x, y = squircle(u, v, 3.8)
        half, depth, z = spline(profile, (y + 1) / 2)
        return x * half, depth - 52 * abs(x) ** 2.2, z

    soft_shell("back", back, 46, fabric, 20, 24)
    spine = [(0, 90, 402), (0, 210, 408), (0, 262, 470), (0, 246, 600), (0, 262, 740)]
    sweep("spine", spine, [80, 74, 62, 56, 70], [26, 26, 24, 20, 14], frame, radius=8, up=(0, 1, 0.4), end=5, grain="z")
    for s in (-1, 1):
        x = s * (w / 2 - 34)
        arm = [(s * 80, 40, 404), (s * 216, 40, 402), (x + s * 8, 40, 448), (x + s * 8, 34, 560), (x, 20, 646)]
        tube(f"arm{s}", arm, 12, frame, sides=12)
        sweep(f"pad{s}", [(x, -120, 658), (x, 0, 662), (x, 124, 660)], [56, 68, 58], [22, 26, 22], frame, radius=10, end=10, grain="y")


@furniture(
    id="office-chair-oak",
    name="Oak swivel chair",
    category="Chairs",
    size=(600, 600, 880),
    fits=["office-chair"],
    note="Moulded oak shell with a linen cushion. Seat height 470.",
)
def office_chair_oak(item):
    w, d, h = item.size
    wood, fabric, metal = slot("shell", "oak-light"), slot("cushion", "linen-white"), slot("base", "metal-white")
    star_base(d / 2 - 1, 30, metal, rise=74, arms=4)
    cylinder("column", 21, 340, (0, 0, 80), metal, edge=2, sides=32)
    cylinder("plate", 105, 12, (0, 0, 414), metal, top=120, edge=3)
    profile = [(222, -236, 432), (232, -180, 446), (238, -60, 438), (240, 70, 436), (240, 168, 462)]
    profile += [(238, 222, 540), (230, 246, 640), (218, 266, 750), (196, d / 2 - 8, h - 1)]
    profile = [Vector(p) for p in profile]

    def surface(u, v):
        x, y = squircle(u, v, 4.5)
        half, depth, z = spline(profile, (y + 1) / 2)
        hug = abs(x) ** 2.3
        up = max(0, min(1, (y + 0.2) / 0.5))
        return x * half * 1.02, depth - 92 * hug * up * (1.2 - 0.55 * up), z + 34 * hug * (1 - up)

    shell("shell", surface, 13, wood, 26, 40, radius=3, grain="z")

    def seat(u, v):
        x, y = squircle(u, v, 3.6)
        return x * 192, -46 + y * 178, 466 + 12 * x * x

    soft_shell("cushion", seat, 34, fabric, 18, 18)


@furniture(
    id="desk-setup",
    name="Monitor, laptop and keyboard",
    category="Electronics",
    size=(1100, 350, 520),
    fits=["desk-setup"],
    note="27 inch monitor. Stands on a desk.",
)
def desk_setup(item):
    w, d, h = item.size
    body, screen = slot("body", "metal-white"), slot("screen", "screen")
    keys, wood = slot("keys", "lacquer-warm"), slot("stand", "oak-light")
    mw, mh = 612, 362
    mx, my = -w / 2 + mw / 2, 60
    box("monitor", (mw, 22, mh), (mx, my + 11, h - mh), body, radius=6)
    box("panel", (mw - 12, 2, mh - 22), (mx, my - 0.4, h - mh + 15), screen, radius=0.5, segments=1)
    box("bulge", (260, 26, 200), (mx, my + 32, h - 290), body, radius=11)
    sweep("neck", [(mx, my + 74, 8), (mx, my + 62, 210), (mx, my + 48, 330)], [64, 54, 60], [12, 12, 12], body, radius=5, up=(0, 1, 0), end=3, grain="z")
    slab("foot", rounded_rect(230, 180, 24, 6), 8, (mx, d / 2 - 90, 0), body, radius=3)

    kx, ky = mx - 6, -d / 2 + 60
    box("board", (372, 120, 12), (kx, ky, 0), body, radius=5)
    pitch = 19.4
    for r in range(5):
        # Bottom row: a space bar between two groups of keys.
        spans = [1] * 18 if r else [1.25, 1.25, 1.25, 6.5, 1.25, 1.25, 1, 1, 1, 1, 1.25]
        x = kx - sum(spans) * pitch / 2
        for i, span in enumerate(spans):
            box(f"key{r}{i}", (span * pitch - 3, 16.5, 5), (x + span * pitch / 2, ky - 40 + r * 20, 10.5), keys, radius=1.4, segments=1)
            x += span * pitch

    def mouse(u, v):
        x, y = squircle(u, v, 2.6)
        rim = max(0, 1 - max(abs(u), abs(v)) ** 4)
        return kx + 262 + x * 31, ky + y * 54, 6 + 27 * rim**0.5 * (1 - 0.25 * y)

    soft_shell("mouse", mouse, 10, keys, 14, 16)

    lx, ly = w / 2 - 160, -4
    lift = 150
    for s in (-1, 1):
        sweep(f"stand{s}", [(lx + s * 90, ly - 96, 9), (lx + s * 90, ly + 96, 9)], 24, 18, wood, radius=4, grain="y")
        sweep(f"prop{s}", [(lx + s * 90, ly + 82, 12), (lx + s * 90, ly - 20, lift - 12)], 24, 14, wood, radius=4, up=(0, 1, 0), grain="z")
        sweep(f"rest{s}", [(lx + s * 90, ly - 104, lift - 26), (lx + s * 90, ly + 100, lift + 4)], 24, 14, wood, radius=4, grain="y")
        box(f"stop{s}", (24, 10, 26), (lx + s * 90, ly - 104, lift - 28), wood, radius=3, segments=1)
    tilt = math.degrees(math.atan2(30, 204))
    box("laptop", (320, 216, 13), (lx, ly, lift - 5), body, radius=5, rot=(tilt, 0, 0))
    box("laptop-keys", (270, 92, 1.5), (lx, ly + 26, lift + 11), keys, radius=0.5, rot=(tilt, 0, 0), segments=1)
    lean = 18
    box("lid", (320, 7, 214), (lx, ly + 142, lift + 17), body, radius=3, rot=(-lean, 0, 0))
    box("lid-screen", (306, 1.5, 198), (lx, ly + 137.6, lift + 26), screen, radius=0.4, rot=(-lean, 0, 0), segments=1)


@furniture(
    id="desk-lamp",
    name="Oak and white task lamp",
    category="Lighting",
    size=(200, 450, 480),
    fits=["table-lamp"],
    light=(0, -139, 345),
    note="Two-part arm.",
)
def desk_lamp(item):
    w, d, h = item.size
    white, wood, metal = slot("shade", "metal-white"), slot("arm", "oak-light"), slot("joints", "metal-black")
    r = w / 2
    by = d / 2 - r
    lathe("base", [(0, 0), (r - 3, 0), (r, 3), (r, 13), (r - 3, 17), (0, 18)], (0, by, 0), white)
    cylinder("socket", 15, 26, (0, by + 34, 17), metal, edge=3, sides=28)
    foot, elbow = (0, by + 34, 36), (0, by + 72, 268)
    neck = (0, -139, 472)
    for s in (-1, 1):
        x = 9 * s
        sweep(f"lower{s}", [(x, foot[1], foot[2]), (x, elbow[1], elbow[2])], 7, 20, wood, radius=3, up=(0, 1, 0), grain="z")
    sweep("upper", [(0, elbow[1] + 21, elbow[2] - 12.5), neck], 9, 20, wood, radius=3.5, up=(0, 0, 1), grain="y")
    for name, (_, y, z), long in (("low", foot, 32), ("elbow", elbow, 34), ("neck", neck, 26)):
        cylinder(f"{name}-pin", 7, long, (0, y, z - long / 2), metal, edge=1.5, rot=(0, 90, 0), sides=20)
    sy = -d / 2 + 86
    shade = [(12, 100), (20, 98), (30, 86), (56, 50), (84, 6), (86, 0), (83.5, 0), (53, 48), (27, 84), (0, 88)]
    lathe("shade", [(0, 101), *shade], (0, sy, h - 152), white, sides=56)
    cylinder("cap", 11, 20, (0, sy, h - 54), metal, edge=3, sides=28)
    cylinder("hanger", 4.5, neck[2] - h + 38, (0, sy, h - 38), metal, edge=0, sides=16)
    lathe("bulb", [(0, 0), (18, 4), (26, 18), (24, 34), (14, 52), (12, 64)], (0, sy, h - 140), white, sides=28)


def perforated(name, size, at, holes, radius, material):
    """An upright board with a grid of real holes. `at` is the bottom centre of its back face."""
    w, t, h = size
    columns, rows = holes
    px, pz = w / columns, h / rows
    bm = bmesh.new()
    arc = 4
    for c in range(columns):
        for r in range(rows):
            cx, cz = -w / 2 + (c + 0.5) * px, (r + 0.5) * pz
            for q in range(4):
                turns = [math.pi / 2 * (q + i / arc) for i in range(arc + 1)]
                rim = [(cx + radius * math.cos(a), cz + radius * math.sin(a)) for a in turns]
                e0, e1 = [(round(math.cos(a)), round(math.sin(a))) for a in (turns[0], turns[-1])]
                outer = [(cx + ex * px / 2, cz + ez * pz / 2) for ex, ez in (e1, (e0[0] + e1[0], e0[1] + e1[1]), e0)]
                for y, loop in ((-t, rim[::-1] + outer[::-1]), (0, outer + rim)):
                    bm.faces.new([bm.verts.new(_vec((px_, y, pz_))) for px_, pz_ in loop])
                for a, b in zip(rim, rim[1:]):
                    bm.faces.new([bm.verts.new(_vec(p)) for p in ((a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], -t, b[1]), (a[0], -t, a[1]))])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _object(name, bm, material)
    smooth(obj, 40)
    uv(obj, "x")
    return place(obj, at)


@furniture(
    id="pegboard-oak",
    name="Oak pegboard",
    category="Shelves",
    size=(900, 120, 600),
    fits=["wall-shelf"],
    mount="wall",
    note="Two small shelves, pegs and a cup.",
)
def pegboard_oak(item):
    w, d, h = item.size
    wood, white, stone = slot("board", "oak-light"), slot("shelves", "lacquer-white"), slot("cups", "ceramic-stone")
    edge, face = 18, 26
    for s in (-1, 1):
        box(f"stile{s}", (edge, face, h), (s * (w - edge) / 2, -face / 2, 0), wood, radius=3, grain="z", segments=2)
        box(f"rail{s}", (w - 2 * edge, face, edge), (0, -face / 2, 0 if s < 0 else h - edge), wood, radius=3, segments=2)
    clear_w, clear_h = w - 2 * edge, h - 2 * edge
    columns, rows = 12, 8
    perforated("panel", (clear_w, 12, clear_h), (0, -8, edge), (columns, rows), 6, wood)
    px, pz = clear_w / columns, clear_h / rows

    def hole(c, r):
        return -clear_w / 2 + (c + 0.5) * px, edge + (r + 0.5) * pz

    def peg(c, r, long):
        x, z = hole(c, r)
        cylinder(f"peg{c}{r}", 5.8, long, (x, -8 - long / 2, z - long / 2), wood, edge=2, rot=(90, 0, 0), sides=16)

    for left, right, r in ((1, 5, 4), (6, 9, 2)):
        for c in (left, right):
            peg(c, r, 98)
        (x0, z), (x1, _) = hole(left, r), hole(right, r)
        box(f"shelf{r}", (x1 - x0 + 68, 94, 14), ((x0 + x1) / 2, -d + 52, z + 5.5), white, radius=1, segments=1)
        box(f"shelf-lip{r}", (x1 - x0 + 70, 10, 25), ((x0 + x1) / 2, -d + 5, z + 4.5), white, radius=3, segments=2)
    for c, r in ((2, 1), (3, 1), (4, 1), (8, 6), (9, 6), (10, 5)):
        peg(c, r, 62)
    x, z = hole(1, 4)
    pot("cup", [(28, 0), (32, 5), (34, 60), (34, 84)], (x + 20, -68, z + 19.5), stone, wall=4, sides=32)
    for i, (dx, dy, tall) in enumerate(((-10, 6, 150), (8, -8, 138), (12, 9, 160))):
        sweep(f"pencil{i}", [(x + 20 + dx * 0.4, -68 + dy * 0.4, z + 26), (x + 20 + dx * 1.7, -68 + dy * 1.7, z + 26 + tall)], 7, 7, wood, end=2, steps=1, grain="z")
    x, z = hole(4, 4)
    pot("vase", [(18, 0), (30, 12), (32, 36), (20, 62), (10, 78), (12, 92)], (x + 10, -66, z + 19.5), stone, wall=3, sides=36)
    x, z = hole(7, 2)
    for i, (bw, bd, bh) in enumerate(((150, 78, 18), (132, 72, 14))):
        box(f"note{i}", (bw, bd, bh), (x + 20, -66, z + 19.5 + i * 18), white, radius=2, rot=(0, 0, i * 4), segments=1)
