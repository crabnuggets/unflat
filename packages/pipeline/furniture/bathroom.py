"""Toilet, vanities, mirrors, shower fittings and small bathroom storage."""

import math

from mathutils import Vector, noise

from furniture._forms import follow, skin
from furniture._shapes import cell, extrude_x, loft, pipe, rounded
from kit import cylinder, furniture, lathe, place, rounded_rect, slab, slot, tube


def porcelain(part="ceramic"):
    return slot(part, "ceramic-white")


def chrome():
    return slot("metal", "chrome")


# --- Toilet ----------------------------------------------------------------------------------


def pan(width, front, back, z, square=5.0, count=64):
    """A toilet-shaped ring: a rounded front running into a squared-off back.

    `front` and `back` are the y limits. A higher `square` gives tighter back corners.
    """
    # The widest point sits just behind the middle.
    middle = front + (back - front) * 0.56
    ring = []
    for i in range(count):
        a = math.tau * i / count
        c, s = math.cos(a), math.sin(a)
        # A little fuller than a true ellipse at the front, which would look pointed.
        p = 2 / (square if s > 0 else 2.3)
        reach = back - middle if s > 0 else front - middle
        ring.append((width / 2 * math.copysign(abs(c) ** p, c), middle + reach * abs(s) ** p, z))
    return ring


@furniture(
    id="wc-white",
    name="Toilet, close-coupled",
    category="Bathroom",
    size=(370, 680, 780),
    fits=["wc"],
    note="Skirted sides and a soft-close lid.",
)
def wc(item):
    w, d, h = item.size
    white, seat, metal = porcelain(), slot("seat", "lacquer-white"), chrome()
    front, back = -d / 2, d / 2
    rim = 400

    # Outside of the skirt, over the rim and down into the bowl.
    outside = [
        (250, front + 118, back - 6, 0),
        (254, front + 112, back - 4, 5),
        (258, front + 104, back - 4, 60),
        (272, front + 84, back - 4, 140),
        (298, front + 52, back - 4, 220),
        (328, front + 24, back - 4, 290),
        (346, front + 10, back - 4, 340),
        (352, front + 5, back - 4, 375),
        (352, front + 5, back - 4, rim - 6),
        (346, front + 8, back - 7, rim),
    ]
    inside = [
        (262, front + 48, 70, rim),
        (254, front + 53, 64, rim - 8),
        (250, front + 58, 58, rim - 45),
        (226, front + 82, 40, rim - 110),
        (170, front + 126, 4, rim - 180),
        (110, front + 170, -46, rim - 220),
    ]
    loft("bowl", [pan(*r) for r in outside] + [pan(*r, square=2.2) for r in inside], white, angle=60)

    # Seat and lid share the outline of the rim, with a shadow gap under each.
    y0, y1, z = front + 1, 118, rim + 4
    loft(
        "seat",
        [pan(350, y0 + 5, y1 - 2, z, 4), pan(358, y0 + 1, y1, z + 3, 4), pan(358, y0 + 1, y1, z + 14, 4), pan(350, y0 + 5, y1 - 2, z + 18, 4)],
        seat,
        angle=60,
    )
    z += 21
    loft(
        "lid",
        [
            pan(352, y0 + 4, y1, z, 4),
            pan(360, y0, y1 + 2, z + 4, 4),
            pan(360, y0, y1 + 2, z + 12, 4),
            pan(350, y0 + 6, y1 - 2, z + 19, 4),
            pan(310, y0 + 30, y1 - 20, z + 23, 4),
            pan(200, y0 + 100, y1 - 70, z + 25, 4),
        ],
        seat,
        angle=60,
    )
    for s in (-1, 1):
        cylinder(f"hinge{s}", 13, 44, (s * 82, y1 + 14, rim + 14 - 22 + 6), metal, rot=(0, 90, 0), sides=28, edge=3)

    # Cistern
    tank_d, tank_y = 176, back - 88
    at = (0, tank_y)
    loft(
        "cistern",
        [
            rounded(w - 40, tank_d - 14, 34, rim - 4, at),
            rounded(w - 30, tank_d - 8, 36, rim + 30, at),
            rounded(w - 14, tank_d - 4, 38, h - 60, at),
            rounded(w - 12, tank_d - 4, 38, h - 38, at),
        ],
        white,
        angle=50,
    )
    loft(
        "cistern-lid",
        [
            rounded(w - 14, tank_d - 8, 38, h - 36, at),
            rounded(w - 3, tank_d - 1, 42, h - 32, at),
            rounded(w, tank_d, 42, h - 14, at),
            rounded(w - 4, tank_d - 4, 40, h - 6, at),
            rounded(w - 16, tank_d - 16, 34, h - 2, at),
        ],
        white,
        angle=60,
    )
    lathe("button", [(29, -3), (29, 0.4), (27, 2), (0, 2)], (0, tank_y, h - 2), metal, sides=40)
    cell("button-split", (-0.8, 0.8), (tank_y - 26, tank_y + 26), (h - 1, h + 0.4), slot("seat", "lacquer-white"), radius=0)


# --- Vanities --------------------------------------------------------------------------------


def basin_tap(at, metal, height, reach):
    """A slim single-lever mixer, with its spout towards -Y."""
    x, y, z = at
    lathe("tap-foot", [(0, 0), (24, 0), (24, 4), (19, 6), (19, height - 26), (18, height - 24), (0, height - 24)], at, metal, sides=32)
    pipe("spout", [(x, y - 8, z + height * 0.62), (x, y - reach, z + height * 0.62), (x, y - reach, z + height * 0.62 - 18)], 9.5, metal, corner=14)
    lathe("tap-cap", [(19, height - 22), (19, height - 4), (17, height), (0, height)], at, metal, sides=32)
    pipe("tap-lever", [(x, y - 10, z + height - 11), (x, y - 62, z + height - 6)], 4.5, metal, sides=12)


def basin(width, depth, top, y, material, edge=14, deep=120, back=78):
    """A ceramic top with the bowl moulded in and a ledge for the tap behind it."""
    thick = 26
    bowl_w, bowl_d = width - 2 * 46, depth - 46 - back
    at, dip = (0, y), (0, y + (46 - back) / 2)
    r = 62
    loft(
        "basin",
        [
            # Open underneath, or the slab would close off the bowl.
            rounded(bowl_w, bowl_d, r, top - thick, dip),
            rounded(width - 4, depth - 4, 8, top - thick, at),
            rounded(width, depth, edge, top - thick + 3, at),
            rounded(width, depth, edge, top - 5, at),
            rounded(width - 3, depth - 3, edge, top - 1.5, at),
            rounded(width - 10, depth - 10, edge, top, at),
            rounded(bowl_w, bowl_d, r, top, dip),
            rounded(bowl_w - 7, bowl_d - 7, r, top - 3, dip),
            rounded(bowl_w - 14, bowl_d - 14, r, top - 14, dip),
            rounded(bowl_w - 32, bowl_d - 30, r, top - deep * 0.6, dip),
            rounded(bowl_w - 48, bowl_d - 46, r, top - deep * 0.82, dip),
            rounded(bowl_w - 72, bowl_d - 68, r, top - deep * 0.94, dip),
            rounded(bowl_w - 104, bowl_d - 98, r, top - deep * 0.98, dip),
            rounded(70, 60, 30, top - deep, dip),
        ],
        material,
        caps=(False, True),
        angle=60,
    )
    return dip[1], top - deep


def vanity(item, wood_fronts):
    """Drawer unit on slim legs under a ceramic basin. The tap makes up the full height."""
    w, d, h = item.size
    front_finish = "oak-light" if wood_fronts else "lacquer-white"
    fronts, body = slot("fronts", front_finish), slot("carcass", front_finish)
    metal, white = slot("metal", "metal-brushed"), porcelain("basin")
    tap = 150
    top = h - tap
    face, back = -d / 2 + 10, d / 2
    half = w / 2 - 6
    under, low = top - 26, 170 if wood_fronts else 120
    board = 18

    for s in (-1, 1):
        cell(f"side{s}", sorted((s * half, s * (half - board))), (face, back), (low, under), body, grain="z")
        for y in (face + 40, back - 40):
            cylinder(f"leg{s}{y}", 9, low + 2, (s * (half - 34), y, 0), metal, edge=1, sides=20)
    cell("floor", (-half + board, half - board), (face, back), (low, low + board), body)
    # Set back behind the drawers, leaving room for the bowl above.
    cell("back", (-half + board, half - board), (back - 12, back - 2), (low + board, under), body, radius=0)
    inside = (-half + board, half - board)
    z0, z1, rail = low + board, under, 22
    split = z0 + (z1 - rail - z0) * 0.54
    accent = metal if wood_fronts else slot("wood", "oak-light")
    for i, z in enumerate(((z0, split), (split + rail, z1 - rail))):
        cell(f"drawer{i}", (inside[0] + 1.5, inside[1] - 1.5), (face + 1, face + 19), (z[0] + 1.5, z[1]), fronts, grain="x")
        cell(f"rail{i}", inside, (face + 26, face + 34), (z[1] - 14, z[1] + rail), accent, radius=0, grain="x")
        cell(f"box{i}", (inside[0] + 10, inside[1] - 10), (face + 34, face + 40), (z[0] + 6, z[1] - 4), body, radius=0)

    bowl_y, floor = basin(w, d, top, 0, white, deep=112)
    lathe("drain", [(0, 3), (15, 3), (18, 2), (21, 0), (21, -2)], (0, bowl_y, floor), metal, sides=32)
    basin_tap((0, back - 42, top - 0.5), metal, tap + 0.5, 112)


@furniture(
    id="vanity-oak-600",
    name="Vanity, light oak",
    category="Bathroom",
    size=(600, 460, 860),
    fits=["vanity"],
    note="Two oak drawers under a ceramic basin. The basin rim is at 710 mm and the tap reaches 860 mm.",
)
def vanity_oak(item):
    vanity(item, True)


@furniture(
    id="vanity-white-500",
    name="Vanity, white",
    category="Bathroom",
    size=(500, 420, 860),
    fits=["vanity"],
    note="Narrow, with oak finger rails. The basin rim is at 710 mm and the tap reaches 860 mm.",
)
def vanity_white(item):
    vanity(item, False)


# --- Mirrors ---------------------------------------------------------------------------------

ON_WALL = dict(category="Bathroom", mount="wall")


@furniture(id="mirror-cabinet-600", name="Mirror cabinet", size=(600, 140, 700), fits=["bath-mirror"], note="Two mirrored doors in a thin oak frame.", **ON_WALL)
def mirror_cabinet(item):
    w, d, h = item.size
    wood, glass, body = slot("frame", "oak-light"), slot("mirror", "mirror"), slot("carcass", "lacquer-white")
    half, board, face = w / 2, 14, -d
    for s in (-1, 1):
        cell(f"side{s}", sorted((s * half, s * (half - board))), (face, 0), (0, h), wood, grain="z")
        cell(f"end{s}", (-half + board, half - board), (face, 0), (0, board) if s < 0 else (h - board, h), wood, grain="x")
    cell("body", (-half + board, half - board), (face + 24, -1), (board, h - board), body, radius=0)
    inner = half - board
    for s in (-1, 1):
        x = sorted((s * 1.5, s * (inner - 2)))
        # A gap below the doors leaves room for fingers to pull them open.
        cell(f"door{s}", x, (face + 7, face + 22), (board + 14, h - board - 2), body, radius=1)
        cell(f"mirror{s}", x, (face + 4, face + 8), (board + 14, h - board - 2), glass, radius=1.5)


@furniture(id="mirror-round-600", name="Round mirror", size=(600, 40, 600), fits=["bath-mirror"], note="Thin oak edge.", **ON_WALL)
def mirror_round(item):
    w, d, h = item.size
    r = w / 2
    turn = dict(rot=(90, 0, 0), sides=96)
    lathe("frame", [(r - 14, 0), (r - 2, 0), (r, 2), (r, d - 3), (r - 3, d), (r - 9, d), (r - 11, d - 2), (r - 11, d - 14), (r - 14, d - 14), (r - 14, 0)], (0, 0, h / 2), slot("frame", "oak-light"), **turn)
    lathe("glass", [(r - 10, 0), (r - 10, d - 12), (0, d - 12)], (0, 0, h / 2), slot("mirror", "mirror"), **turn)


# --- Shower ----------------------------------------------------------------------------------


@furniture(
    id="shower-screen-800",
    name="Shower screen, 800",
    category="Bathroom",
    size=(800, 40, 2000),
    fits=["shower-screen"],
    note="Fixed glass panel. The wall channel is on its left.",
)
def shower_screen(item):
    w, d, h = item.size
    metal, glass = slot("metal", "metal-brushed"), slot("glass", "glass")
    half, t = w / 2, 8
    cell("glass", (-half + 8, half - 1), (-t / 2, t / 2), (6, h - 4), glass, radius=1.5, grain="z")
    # U channels: a web with a lip on each side of the glass.
    for y in (-1, 1):
        cell(f"wall-lip{y}", (-half, -half + 26), sorted((y * t / 2, y * (t / 2 + 6))), (0, h), metal, radius=1)
        cell(f"floor-lip{y}", (-half + 26, half), sorted((y * t / 2, y * (t / 2 + 5))), (0, 18), metal, radius=1)
    cell("wall-web", (-half, -half + 7), (-t / 2 - 1, t / 2 + 1), (0, h), metal, radius=0.5)
    cell("floor-web", (-half + 26, half), (-t / 2 - 1, t / 2 + 1), (0, 5), metal, radius=0.5)
    # The stay bar runs along the top edge and clamps over the glass.
    cell("stay", (-half + 26, half), (-6, 6), (h - 16, h), metal, radius=2)
    for x in (-half + 60, half - 70):
        cell(f"clamp{x}", (x, x + 40), (-d / 2, d / 2), (h - 48, h - 1), metal, radius=3)


@furniture(id="shower-set", name="Shower set", size=(260, 450, 1150), fits=["shower"], note="Rain head, hand shower and bar mixer on one rail.", **ON_WALL)
def shower_set(item):
    w, d, h = item.size
    metal, dark = chrome(), slot("nozzles", "plastic-dark")
    rail_y, bar_z = -62, 62

    # Bar mixer, with a dial at each end that fills the width.
    cylinder("mixer", 21, w - 84, (0, rail_y, bar_z - (w - 84) / 2), metal, rot=(0, 90, 0), edge=3, sides=40)
    for s in (-1, 1):
        lathe(f"dial{s}", [(0, 0), (22, 0), (24, 2), (24, 32), (21, 36), (0, 36)], (s * (w / 2 - 36), rail_y, bar_z), metal, sides=40, rot=(0, s * 90, 0))
        cell(f"dial-pin{s}", sorted((s * (w / 2 - 24), s * (w / 2 - 10))), (rail_y - 30, rail_y - 20), (bar_z - 4, bar_z + 4), metal, radius=2)
        lathe(f"inlet{s}", [(31, 0), (31, 5), (27, 8), (15, 9), (15, 48), (0, 48)], (s * 75, 0, bar_z), metal, sides=36, rot=(90, 0, 0))

    # Riser, arm and rain head
    r, head_r = 11, w / 2 - 12
    head_y, arm_z = -d + head_r, h - r
    pipe("riser", [(0, rail_y, bar_z + 15), (0, rail_y, arm_z), (0, head_y, arm_z), (0, head_y, arm_z - 52)], r, metal, corner=55)
    top = arm_z - 50
    lathe("head-joint", [(0, 14), (17, 14), (17, -4), (26, -14), (0, -14)], (0, head_y, top), metal, sides=32)
    lathe("head", [(0, -10), (40, -11), (head_r - 4, -19), (head_r, -21), (head_r, -26), (head_r - 3, -28), (0, -28)], (0, head_y, top), metal, sides=72)
    for ring, count in ((22, 6), (44, 12), (66, 18), (88, 24), (106, 30)):
        for i in range(count):
            a = math.tau * i / count
            cylinder(f"jet{ring}{i}", 2.6, 3, (ring * math.cos(a), head_y + ring * math.sin(a), top - 30.5), dark, edge=0, sides=6)
    for z in (330, h - 170):
        lathe(f"bracket{z}", [(22, 0), (22, 5), (9, 8), (9, -rail_y), (0, -rail_y)], (0, 0, z), metal, sides=28, rot=(90, 0, 0))
        cylinder(f"collar{z}", 16, 26, (0, rail_y, z - 13), metal, sides=28)

    # Hand shower in its slider, and the hose looping back to the mixer.
    grip_z = 700
    cylinder("slider", 18, 46, (0, rail_y, grip_z - 23), metal, sides=32, edge=3)
    cylinder("holder", 15, 40, (0, rail_y - 34, grip_z - 20), metal, sides=28, edge=3, rot=(-14, 0, 0))
    tail, neck = (0, rail_y - 14, grip_z - 82), (0, rail_y - 78, grip_z + 148)
    tube("handset", [tail, (0, rail_y - 34, grip_z), neck], 11, metal, radii=[9, 11.5, 12.5], sides=20)
    lathe("rose", [(0, 18), (16, 18), (40, 8), (52, 0), (53, -6), (50, -9), (0, -9)], (neck[0], neck[1] - 12, neck[2] + 14), metal, sides=48, rot=(-64, 0, 0))
    lathe("rose-face", [(43, -9), (43, -10.5), (0, -10.5)], (neck[0], neck[1] - 12, neck[2] + 14), dark, sides=40, rot=(-64, 0, 0))
    hose = [(0, rail_y - 14, grip_z - 80), (-14, rail_y - 4, grip_z - 180), (-62, rail_y - 6, 330), (-66, rail_y - 8, 130), (-30, rail_y - 10, 18), (12, rail_y - 6, 10), (26, rail_y, bar_z - 18)]
    tube("hose", hose, 6.5, metal, sides=12)
    # The hose hangs lowest, at the foot of the set.
    lathe("outlet", [(0, 0), (10, 0), (10, 22), (0, 22)], (26, rail_y, bar_z - 38), metal, sides=24)


# --- Storage ---------------------------------------------------------------------------------


def hung_towel(name, width, at, rod, hang, material):
    """A terry towel folded in half lengthwise and hung over a rod along X. `at` is the middle of the rod.

    `hang` is the drop in front and behind. The fold is on the left, so both layers show on the right.
    """
    pile, band, hem = 2.9, 1.9, 2.1  # half the thickness of the cloth
    apart = pile + 0.1
    bend = rod + apart + pile

    def wander(a, b, c=0):
        return noise.noise(Vector((a + 7.3, b + 12.4, c + 4.4)))

    def half(d):
        """Half the thickness `d` mm from a hem: a flat hem with a round edge, pile, a woven band, and pile again."""
        for end, before, after in ((7.5, hem, pile), (18.5, pile, band), (31, band, pile)):
            if d < end + 0.5:
                thick = before + (after - before) * max(0, d - end + 0.5)
                return thick if d >= hem else thick * math.sqrt(1 - (1 - d / hem) ** 2)
        return pile

    # Once round both layers, as (place along the cloth, point, way out): in from the right, round the fold and back.
    flat = width - apart
    turn = math.pi * apart
    full = 2 * flat + turn
    # The open edges are round. The two sides that lie on each other are never seen, so they need fewer points.
    path = [(full * i / 140, 0) for i in range(141)] + [(full, math.pi * i / 6) for i in range(1, 6)]
    hidden = [flat * i / 18 for i in range(19)]
    hidden = [*hidden, *(flat + turn * i / 6 for i in range(1, 6)), *(full - u for u in hidden[::-1])]
    path += [(u, math.pi) for u in hidden[::-1]] + [(0, math.pi * i / 6) for i in range(7, 12)]
    section = []
    for u, lean in path:
        a = min(max(u - flat, 0), turn) / apart
        point = (flat - u if u < flat else max(0, u - flat - turn) - apart * math.sin(a), apart * math.cos(a))
        section.append((u, point, (-math.sin(a + lean), math.cos(a + lean))))

    # Down the cloth, as distances from the front hem, closer together where its thickness changes.
    front, back = hang
    over = front + math.pi * bend
    steps = [0, 0.1, 0.4, 1, 2.1, 4.5, 7, 7.5, 8, 10.5, 13, 15.5, 18, 18.5, 19, 22, 25, 28, 30.5, 31, 31.5]
    down = [*steps, *(34 + (front - 34) * i / 20 for i in range(20)), *(front + (over - front) * i / 18 for i in range(19))]
    down += [over + back - d for d in (*(34 + (back - 34) * i / 14 for i in range(13, -1, -1)), *steps[::-1])]

    rings, flat_rings, thread, last = [], [], 0, 0
    for s in down:
        side = -1 if s < front else 1 if s > over else 0
        d = {-1: s, 0: front, 1: over + back - s}[side]
        drop = front if side < 0 else back
        angle = (min(max(s, front), over) - front) / bend
        fall = 1 - d / drop if side else 0
        thick = half(d)
        # Loops squeezed this close together look like the fine ribs of a woven band.
        thread += (s - last) * (4 if thick < 2.5 else 1 if side else 1 + (apart + pile) / bend)
        last = s
        ring = []
        for u, (x, deep), way in section:
            inner, share = u > full / 2, max(0, x / flat)
            body = thick * (1 + 0.16 * wander(u / 5.5, s / 5.5)) if thick == pile else thick
            x += body * way[0]
            deep += body * way[1]
            # No edge hangs quite straight, and the layers do not quite meet.
            x += (1 - share) * 3 * wander(s / 38, 11) + share * (3 * wander(s / 38, 23 + 9 * inner) - 3.5 * inner)
            deep += (-1 if inner else 1) * share**2 * fall * 1.6 * (1 + wander(s / 30, 5))
            # Thick cloth stands off the rod below the fold, then sways further out towards the hem.
            deep += 2.2 * math.sin(math.pi * fall**0.7) ** 2
            deep += 11 * fall * wander(x / 58, fall * 0.7, side) + 2.4 * min(1, 0.35 + 2 * fall) * wander(x / 23, s / 27, 3)
            deep += (2 if inner else 5) * fall**2.5 * math.exp(-max(0, flat - x) / 20)
            # The hems hang a little askew, and the layer inside shows below the one in front of it.
            slip = (u / full - 0.5) * 9 + 4 * wander(u / 41, side * 4)
            low = (drop - side * slip) * fall
            ring.append((x - width / 2, -(bend + deep) * math.cos(angle), (bend + deep) * math.sin(angle) - low))
        rings.append(ring)
        flat_rings.append([(thread, x + pile * out, deep + pile * up) for _, (x, deep), (out, up) in section])
    return place(follow(skin(name, rings, material, caps=False, angle=180), flat_rings), at)


@furniture(id="towel-rail-oak", name="Towel rail, oak", size=(600, 90, 120), fits=["towel-rail"], note="Oak rail with a small folded towel.", **ON_WALL)
def towel_rail(item):
    w, d, h = item.size
    wood, cloth, metal = slot("rail", "oak-light"), slot("towel", "terry-white"), slot("metal", "metal-black")
    r = 11
    y, z = -d + 29, h - 23.3
    cylinder("rail", r, w, (0, y, z - w / 2), wood, rot=(0, 90, 0), edge=3, sides=32, grain="z")
    for s in (-1, 1):
        x = s * (w / 2 - 50)
        lathe(f"rose{s}", [(17, 0), (17, 4), (15, 6), (7, 7), (7, -y), (0, -y)], (x, 0, z), metal, sides=32, rot=(90, 0, 0))
        lathe(f"collar{s}", [(r, -7), (r + 3, -6), (r + 3, 6), (r, 7)], (x, y, z), metal, sides=32, rot=(0, 90, 0))
    hung_towel("towel", 210, (-70, y, z), r, (90.5, 74), cloth)


def rolled_towel(name, at, radius, length, material):
    """A towel rolled along X, showing its spiral at both ends."""
    thick, turns, steps = 7, 4, 90
    grow = (radius - 10) / (turns * math.tau)
    inner, outer = [], []
    for i in range(steps + 1):
        a = turns * math.tau * i / steps
        for side, line in ((-thick / 2, inner), (thick / 2, outer)):
            r = 10 - thick / 2 + grow * a + side
            line.append((r * math.cos(a), r * math.sin(a)))
    x, y, z = at
    extrude_x(name, [(y + p, z + radius + q) for p, q in outer + inner[::-1]], length, material, x=x, radius=1.5)


def bottle(name, at, material, cap, radius=26, height=120):
    """A pump bottle whose spout points towards -Y."""
    x, y, z = at
    lathe(name, [(0, 0), (radius - 3, 0), (radius, 3), (radius, height - 10), (radius - 4, height - 3), (radius * 0.45, height), (0, height)], at, material, sides=32)
    lathe(f"{name}-neck", [(11, 0), (11, 14), (4, 15), (4, 28), (0, 28)], (x, y, z + height - 1), cap, sides=20)
    pipe(f"{name}-spout", [(x, y + 7, z + height + 30), (x, y - 26, z + height + 30), (x, y - 26, z + height + 22)], 4.5, cap, corner=5, sides=10)


@furniture(id="bath-shelf", name="Bathroom shelf", size=(500, 140, 300), fits=["decor"], note="Two oak tiers with bottles and a rolled towel.", **ON_WALL)
def bath_shelf(item):
    w, d, h = item.size
    wood, metal = slot("shelves", "oak-light"), slot("metal", "metal-black")
    ceramic, stoneware, cloth = porcelain(), slot("stoneware", "ceramic-stone"), slot("towel", "linen-white")
    half, board, r = w / 2, 16, 4
    low, high = 12, 178
    for i, z in enumerate((low, high)):
        cell(f"shelf{i}", (-half + 2 * r, half - 2 * r), (-d + 2 * r, -2), (z, z + board), wood, radius=2)
    # A bent rod at each end carries both shelves and rails them in at the front.
    for s in (-1, 1):
        x = s * (half - r)
        pipe(f"frame{s}", [(x, -r, h), (x, -r, r), (x, -d + r, r), (x, -d + r, high + 52), (x, -r, high + 52)], r, metal, corner=14, sides=12)
        cylinder(f"screw{s}", 9, 5, (x - s * 6, -2.5, h - 26), metal, rot=(90, 0, 0), sides=20, edge=1)
    for i, z in enumerate((low + board + 22, high + 52)):
        cylinder(f"guard{i}", 3, w - 2 * r, (0, -d + r, z - half + r), metal, rot=(0, 90, 0), edge=0, sides=12)

    floor = low + board
    rolled_towel("towel", (-118, -72, floor), 47, 190, cloth)
    bottle("bottle0", (70, -70, floor), stoneware, metal, radius=27, height=88)
    bottle("bottle1", (146, -72, floor), ceramic, metal, radius=27, height=88)
    lathe("dish", [(0, 0), (26, 0), (42, 14), (44, 18), (41, 18), (25, 5), (0, 4)], (-160, -70, high + board), ceramic, sides=36)
    slab("soap", rounded_rect(48, 32, 13, 6), 16, (-160, -70, high + board + 6), cloth, radius=6)
    lathe("beaker", [(0, 0), (28, 0), (31, 3), (33, 72), (31, 74), (29, 72), (27, 8), (0, 7)], (30, -72, high + board), stoneware, sides=36)
    lathe("pot", [(0, 0), (30, 0), (34, 4), (34, 44), (0, 44)], (140, -72, high + board), ceramic, sides=36)
    cylinder("pot-lid", 35, 9, (140, -72, high + board + 44), wood, edge=2, sides=36)
