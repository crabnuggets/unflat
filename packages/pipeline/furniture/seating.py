"""Sofas, armchairs and a pouf."""

import math

from kit import box, cushion, furniture, mirrored, rounded_rect, slab, slot, tube

from furniture._cloth import cover, knead, scatter
from furniture._forms import dome, fit, follow, rod, skin, superellipse


@furniture(
    id="sofa-linen-oak",
    name="Linen sofa, oak base",
    category="Sofas",
    size=(2200, 920, 760),
    fits=["sofa"],
    note="3 seats. Loose linen covers on a low oak plinth.",
)
def sofa_linen_oak(item):
    w, d, h = item.size
    wood, fabric, accent = slot("base", "oak-light"), slot("fabric", "linen-oatmeal"), slot("cushion", "linen-white")
    top = 168  # of the oak base

    # Rails stand between the legs, and the legs run up through them, so each joint shows.
    leg, rail, inset = 58, 26, 34
    x, y = w / 2 - inset - leg / 2, d / 2 - inset - leg / 2
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(f"leg{sx}{sy}", (leg, leg, top), (sx * x, sy * y, 0), wood, radius=3, grain="z")
    for s in (-1, 1):
        box(f"long{s}", (2 * x - leg - 0.8, rail, 74), (0, s * (y + leg / 2 - rail / 2 - 5), top - 74), wood, radius=2.5)
        box(f"short{s}", (rail, 2 * y - leg - 0.8, 74), (s * (x + leg / 2 - rail / 2 - 5), 0, top - 74), wood, radius=2.5)
    box("middle", (leg, 2 * y, 60), (0, 0, top - 74), wood, radius=2.5)
    box("foot", (leg, leg, top - 74), (0, 0, 0), wood, radius=3, grain="z")
    box("deck", (2 * x, 2 * y, 12), (0, 0, top - 13), wood, radius=1)

    # Arms and back are firm, with a cover pulled tight. The seams run round their ends, as on a real one.
    arm, back, tall = 165, 190, 408
    for s in (-1, 1):
        cover(f"arm{s}", (arm, tall, d - 46), (s * (w - arm - 42) / 2, 4, top + tall / 2 - d / 2 + 25), fabric, rot=(90, 0, 0),
              filling=(arm - 2, tall + 70, d - 46), sink=(0, -36, 0), step=13, corner=34, cut=34, crown=0.03, lumps=0.012, loose=0,
              seam_pull=0.004, hang=0.4, seed=4 + s, steps=400, cord=3.2, crease=0.8, pucker=1, pin=lambda at: at.y < 1 - tall / 2,
              limits=[((x * (arm / 2 + 1.5), 0, 0), (-x, 0, 0)) for x in (-1, 1)],
              hide=lambda at: at.y < 1 - tall / 2)
    inner = w - 2 * arm - 6
    cover("back", (back - 16, 485, inner), (0, (d - back) / 2 - 18, top + 485 / 2 - inner / 2 + 4), fabric, rot=(90, 0, 90),
          filling=(back - 21, 550, inner - 8), sink=(0, -36, 0), step=19, corner=50, crown=0.004, lumps=0.002, loose=0.012, seam_pull=0.01,
          hang=0.5, seed=9, steps=300, cord=3.2, crease=1, pucker=1.6, pin=lambda at: at.y < 1 - 485 / 2, hide=lambda at: at.y < 1 - 485 / 2)

    seat = inner / 3
    high, deep = 172, d - back - 48
    front = -d / 2 + deep / 2 + 40
    # Where people sit, and where the loose cushion stands.
    dents = {-1: [(-30, -40, 150, 34), (120, -40, 120, 14)], 0: [(-30, -60, 190, 24)], 1: [(25, -110, 180, 44), (60, 90, 120, 14)]}
    # No two covers are cut, filled or pushed about in quite the same way: how full, how loose, how far it leans.
    rests = {-1: (0.4, 0.0, 76, 34, 0.04), 0: (0.5, 0.004, 73, 46, -0.05), 1: (0.44, 0.0, 78, 42, 0.08)}
    # Where people lean back.
    leans = {-1: [(70, 40, 130, 13)], 0: [(-20, -10, 170, 20), (90, 90, 90, 8)], 1: [(-60, 60, 120, 17)]}
    for i in (-1, 0, 1):
        # Neighbours press against each other.
        walls = [((s * (seat / 2 + 1), 0, 0), (-s, 0, 0)) for s in (-1, 1)]
        cover(f"seat{i}", (seat - 2, deep, high), (i * seat, front, top + 7), fabric, filling=(seat - 6, deep - 5, high - 5),
              step=10, corner=24, cut=22, crown=0.36 - 0.05 * i, dome=2.8, lumps=0.11, sat=0.3 + 0.1 * i, loose=0.014 + 0.004 * i, seam_pull=0.02, seed=20 + i * 3,
              limits=walls, cord=3.2, under=True, crease=2.4, pucker=3, steps=450, press=dents[i],
              hide=lambda at: at.y > deep / 2 - 90 or (at.z < 1 - high / 2 and abs(at.x) < seat / 2 - 40 and at.y > 40 - deep / 2))
        (crown, loose, lean, cut, slump), up = rests[i], 424
        cover(f"rest{i}", (seat - 8, up, 150), (i * seat, d / 2 - back - 104 - abs(i) * 5, top + high + up / 2 - 78), fabric,
              rot=(lean, 0, i * 0.8), filling=(seat - 16, up - 10, 134), step=10, corner=32, cut=cut, crown=crown, dome=(3.4, 5, 2.8)[i + 1], slump=slump,
              lumps=0.15, sat=0.16, loose=loose, seam_pull=0.008, press=leans[i], cord=3.2, crease=2, pucker=2.4, seed=43 + i * 7, steps=450,
              limits=[*walls, ((0, -up / 2 - 2, 0), (0, 1, -0.12))], floor=-96, hide=lambda at: at.z < -40 and at.y < 130)
    scatter("scatter", (430, 430, 250), (-inner / 2 + 246, -190, top + high + 16), accent, rot=(61, 0, 15), seed=5, chop=17)
    fit(item)


@furniture(
    id="sofa-modular-cream",
    name="Low modular sofa, cream boucle",
    category="Sofas",
    size=(2400, 980, 700),
    fits=["sofa"],
    note="Two corner modules pushed together, with deep seats.",
)
def sofa_modular_cream(item):
    w, d, h = item.size
    fabric, accent = slot("fabric", "boucle-cream"), slot("cushion", "linen-oatmeal")
    plinth = slot("plinth", "oak-light")
    arm, back, foot = 230, 230, 40
    seat_w, seat_d = w / 2 - arm, d - back
    front = -back / 2

    for s in (-1, 1):
        box(f"plinth{s}", (w / 2 - 110, d - 110, foot + 10), (s * w / 4, 0, 0), plinth, radius=3)
        # Modules only touch where they are fullest, so the join shows as a seam.
        firm = dict(step=15, corner=52, cut=48, lumps=0.006, loose=0.004, seam_pull=0.006, steps=350, crease=0.6, pucker=2)
        tall = h - foot - 12
        cover(f"back{s}", (back - 8, tall, w / 2 - 6), (s * w / 4, (d - back) / 2, foot + tall / 2 - w / 4 + 3), fabric, rot=(90, 0, 90),
              filling=(back - 14, tall + 60, w / 2 - 12), sink=(0, -36, 0), crown=0.012, hang=0.4, seed=11 + s,
              limits=[*[((k * back / 2, 0, 0), (-k, 0, 0)) for k in (-1, 1)], ((0, 0, w / 4 - 1), (0, 0, -1))],
              pin=lambda at: at.y < 1 - tall / 2, hide=lambda at: at.y < 1 - tall / 2, **firm)
        side = 488
        cover(f"arm{s}", (arm - 10, side, seat_d - 2), (s * (w - arm) / 2, front, foot + side / 2 - seat_d / 2 + 1), fabric, rot=(90, 0, 0),
              filling=(arm - 16, side + 60, seat_d - 8), sink=(0, -36, 0), crown=0.012, hang=0.4, seed=5 + s,
              limits=[*[((k * arm / 2, 0, 0), (-k, 0, 0)) for k in (-1, 1)], ((0, 0, seat_d / 2 + 2), (0, 0, -1))],
              pin=lambda at: at.y < 1 - side / 2, hide=lambda at: at.y < 1 - side / 2, **firm)
        middle = s * (seat_w / 2 + 1)
        cushion(f"base{s}", (seat_w, seat_d - 26, 190), (middle, front + 8, foot), fabric, 26, 3, cuts=6)
        walls = [((k * (seat_w / 2 + 2), 0, 0), (-k, 0, 0)) for k in (-1, 1)]
        high = 178
        cover(f"seat{s}", (seat_w - 4, seat_d - 8, high), (middle, front + 2, 224), fabric, filling=(seat_w - 12, seat_d - 16, high - 6),
              step=13, corner=62, cut=52, crown=0.2 + 0.03 * s, dome=2.8, lumps=0.06, sat=0.14, loose=0.001, seam_pull=0.012, seed=31 + s,
              limits=walls, crease=0.5, pucker=2, steps=420, press=[(-60 * s, -40, 230, 16 + 5 * s)],
              hide=lambda at: at.z < 1 - high / 2 and at.y > 60 - seat_d / 2)
        up = 330
        cover(f"rest{s}", (seat_w - 24, up, 190), (middle, d / 2 - back - 92, 224 + high + up / 2 - 190), fabric, rot=(77 - s, 0, s * 0.8),
              filling=(seat_w - 36, up - 12, 172), step=12, corner=70, cut=60, crown=0.3 - 0.05 * s, dome=2.6, lumps=0.08, sat=0.08, loose=0.002,
              seam_pull=0.012, press=[(80 * s, 30, 190, 12)], crease=0.5, pucker=2, seed=47 + s, steps=420, slump=0.08,
              limits=[*walls, ((0, -up / 2 - 2, 0), (0, 1, -0.2))], floor=-110, hide=lambda at: at.z < -70 and at.y < 90)
    scatter("scatter1", (380, 380, 180), (-w / 2 + arm + 225, -50, 418), accent, rot=(43, 0, 17), seed=8, chop=13)
    scatter("scatter2", (520, 320, 160), (w / 2 - arm - 300, -30, 418), accent, rot=(49, 0, -8), seed=13, chop=8)
    fit(item)


@furniture(
    id="sofa-oak-frame",
    name="Oak frame sofa, linen cushions",
    category="Sofas",
    size=(1950, 820, 780),
    fits=["sofa"],
    note="2 seats. Open spindle back, so it can stand away from a wall.",
)
def sofa_oak_frame(item):
    w, d, h = item.size
    wood, fabric = slot("frame", "oak-light"), slot("cushions", "linen-white")
    side = w / 2 - 31
    front, rear = -d / 2 + 62, d / 2 - 66
    arm_z = 575

    def end(s):
        rod(f"front{s}", (s * side, front, 0), (s * side, front, arm_z + 8), wood, 14, 20)
        rod(f"rear{s}", (s * side, rear + 40, 0), (s * side, rear - 60, arm_z + 4), wood, 14, 20)
        # The arm is a soft-ended plank, a little wider at the front.
        plank = [
            (x * (1 - 0.0002 * (y + 320)), y) for x, y in rounded_rect(62, d - 80, 30, steps=8)
        ]
        slab(f"arm{s}", plank, 26, (s * side, -40, arm_z), wood, radius=10, grain="y")
        box(f"rail{s}", (24, rear - front - 20, 58), (s * side, (front + rear) / 2, 218), wood, radius=8)

    mirrored(end)
    inner = w - 100
    box("rail-front", (inner, 28, 62), (0, front + 4, 214), wood, radius=8)
    box("rail-rear", (inner, 28, 62), (0, rear - 80, 214), wood, radius=8)
    for i in range(11):
        box(f"slat{i}", (70, rear - front - 90, 14), ((i - 5) * inner / 11.4, (front + rear) / 2 - 38, 258), wood, 3, segments=1)

    # The back leans, and everything on it follows this line.
    low, high = (d / 2 - 170, 262), (d / 2 - 18, h - 18)
    lean = math.degrees(math.atan2(high[0] - low[0], high[1] - low[1]))
    post = w / 2 - 78
    mirrored(lambda s: rod(f"post{s}", (s * post, *low), (s * post, *high), wood, 16, 15))
    rod("top", (-post - 26, *high), (post + 26, *high), wood, 18, edge=6)
    rod("low", (-post, *low), (post, *low), wood, 14)
    for i in range(1, 20):
        x = -post + 2 * post * i / 20
        rod(f"spindle{i}", (x, *low), (x, *high), wood, 6.5, sides=8, edge=1)

    seat = (w - 150) / 2
    for s in (-1, 1):
        walls = [((k * (seat / 2 + 1), 0, 0), (-k, 0, 0)) for k in (-1, 1)]
        cover(f"seat{s}", (seat - 4, 612, 130), (s * seat / 2, front + 304, 272), fabric, filling=(seat - 10, 604, 124), step=11, corner=22, cut=22,
              crown=0.34 + 0.05 * s, dome=2.8, lumps=0.1, sat=0.3, loose=0.014, seam_pull=0.02, seed=60 + s * 3, limits=walls, cord=3, under=True,
              crease=2.4, pucker=3, steps=420, press=[(50 * s, -50, 170, 30 - 6 * s)], hide=lambda at: at.z < 1 - 65 and at.y > -240 and abs(at.x) < seat / 2 - 40)
        up = 400
        cover(f"rest{s}", (seat - 10, up, 130), (s * seat / 2, d / 2 - 180, 272 + 130 + up / 2 - 76), fabric, rot=(90 - lean - 1.5 * s, 0, 0.7 * s),
              filling=(seat - 18, up - 10, 116), step=11, corner=30, cut=(40, 48)[s > 0], crown=0.42, dome=3, lumps=0.14, sat=0.14, loose=0.004,
              seam_pull=0.008, press=[(-70 * s, 30, 140, 16)], cord=3, under=True, crease=2, pucker=2.4, seed=71 + s * 4, steps=420, limits=walls)
    fit(item)


@furniture(
    id="armchair-oak-lounge",
    name="Oak lounge chair, papercord back",
    category="Armchairs",
    size=(700, 760, 740),
    fits=["armchair"],
)
def armchair_oak_lounge(item):
    w, d, h = item.size
    wood, cord, fabric = slot("frame", "oak-light"), slot("cord", "papercord"), slot("cushion", "linen-white")
    side = w / 2 - 30
    front, rear = -d / 2 + 70, d / 2 - 14
    arm_z = 530

    def end(s):
        rod(f"front{s}", (s * side, front - 12, 0), (s * side, front, arm_z + 14), wood, 13, 19)
        rod(f"rear{s}", (s * side, rear, 0), (s * side, rear - 170, arm_z - 6), wood, 13, 19)
        plank = [(x * (1 - 0.0005 * (y + 300)), y) for x, y in rounded_rect(58, d - 130, 29, steps=8)]
        slab(f"arm{s}", plank, 24, (s * side, -64, arm_z - 2), wood, radius=10, grain="y", rot=(-2, 0, 0))
        box(f"rail{s}", (24, 560, 52), (s * (side - 2), -20, 262), wood, radius=8, rot=(-7, 0, 0))

    mirrored(end)
    inner = 2 * side - 20
    box("rail-front", (inner, 26, 56), (0, front + 6, 296), wood, radius=8)
    box("rail-rear", (inner, 26, 50), (0, 222, 226), wood, radius=8)
    for i in range(7):
        box(f"slat{i}", (inner, 46, 12), (0, front + 60 + i * 76, 322 - i * 9.3), wood, 3, rot=(-7, 0, 0), segments=1)

    low, high = (190, 270), (d / 2 - 14, h - 16)
    post = side - 40
    mirrored(lambda s: rod(f"post{s}", (s * post, *low), (s * post, *high), wood, 15, 14))
    rod("top", (-post - 20, *high), (post + 20, *high), wood, 15, edge=5)
    # Cord wraps the posts, so it shows as one layer in front and one behind.
    count = 40
    lean = math.atan2(high[0] - low[0], high[1] - low[1])
    for i in range(count):
        t = 0.2 + 0.72 * i / (count - 1)
        y, z = low[0] + (high[0] - low[0]) * t, low[1] + (high[1] - low[1]) * t
        ny, nz = 17 * math.cos(lean), -17 * math.sin(lean)
        loop = [(post + 17, 0), (post, -1), (-post, -1), (-post - 17, 0), (-post, 1), (post, 1)]
        tube(f"cord{i}", [(x, y + k * ny, z + k * nz) for x, k in loop], 3.7, cord, True, sides=8, curved=False)

    cover("seat", (inner - 26, 570, 104), (0, -50, 312), fabric, rot=(-7, 0, 0), filling=(inner - 32, 562, 98), step=11, corner=22, cut=30,
          crown=0.4, dome=2.7, lumps=0.1, sat=0.3, loose=0.014, seam_pull=0.02, seed=81, cord=3, under=True, crease=2.4, pucker=3, steps=450,
          press=[(20, 30, 170, 26)], hide=lambda at: at.z < 1 - 52 and abs(at.x) < inner / 2 - 70 and abs(at.y) < 220)
    fit(item)


@furniture(
    id="armchair-boucle-round",
    name="Round tub chair, cream boucle",
    category="Armchairs",
    size=(800, 780, 720),
    fits=["armchair"],
)
def armchair_boucle_round(item):
    w, d, h = item.size
    fabric, wood = slot("fabric", "boucle-cream"), slot("legs", "oak-light")
    half, foot = 74, 95
    rx, ry = w / 2 - half, d / 2 - half

    def path(degrees):
        c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
        return rx * math.copysign(abs(c) ** 0.84, c), ry * math.copysign(abs(s) ** 0.84, s)

    # One padded wall sweeps from the right arm round the back to the left arm.
    first, last, steps = -46, 226, 56
    rings = []
    ends = [(k, math.sin(math.pi / 2 * k / 5)) for k in range(6)]
    stations = [(first, (1 - math.cos(math.asin(size))), size) for _, size in ends]
    stations += [(first + (last - first) * i / steps, 0, 1) for i in range(1, steps)]
    stations += [(last, (1 - math.cos(math.asin(size))), size) for _, size in reversed(ends)]
    for degrees, back_off, size in stations:
        x, y = path(degrees)
        ax, ay = path(degrees - 0.5)
        bx, by = path(degrees + 0.5)
        length = math.hypot(bx - ax, by - ay)
        nx, ny = (by - ay) / length, -(bx - ax) / length
        towards = -1 if degrees < 90 else 1
        x -= towards * (1 - back_off) * -half * 0.8 * (bx - ax) / length if degrees in (first, last) else 0
        y -= towards * (1 - back_off) * -half * 0.8 * (by - ay) / length if degrees in (first, last) else 0
        rise = (1 - math.cos(math.radians((degrees - first) / (last - first) * 360))) / 2
        top = 545 + (h - 545) * rise**1.3
        size = max(size, 0.05)
        middle, tall = (top + foot) / 2, (top - foot) / 2 * (0.86 + 0.14 * size)
        ring = []
        for i in range(24):
            c, s = math.cos(2 * math.pi * i / 24), math.sin(2 * math.pi * i / 24)
            out = half * size * math.copysign(abs(c) ** 0.7, c)
            up = tall * math.copysign(abs(s) ** (0.32 if s > 0 else 0.2), s)
            ring.append((x + nx * out, y + ny * out, middle + up))
        rings.append(ring)
    wall = skin("wall", rings, fabric, angle=80)
    follow(wall, rings)
    knead(wall, 5, seed=3)

    base = [(x, y - 62) for x, y in superellipse(w / 2 - 128, d / 2 - 72, 2.9, 56)]
    dome(base, 200, "base", fabric, (0, 0, foot + 6), edge=30, puff=1)
    across, deep = 2 * (w / 2 - 128) + 6, 2 * (d / 2 - 72) + 2
    cover("seat", (across, deep, 150), (0, -64, 292), fabric, filling=(across - 6, deep - 6, 144), step=12, corner=58, cut=235, plan=235, crown=0.3, dome=2.4,
          lumps=0.08, sat=0.16, loose=0.002, seam_pull=0.012, crease=0.5, pucker=2, seed=91, steps=420, press=[(10, -20, 200, 14)],
          hide=lambda at: at.z < -74 or at.y > 235)
    for x in (-1, 1):
        for y in (-1, 1):
            at = (x * 235, y * 225 - 10)
            rod(f"leg{x}{y}", (at[0] * 1.05, at[1] * 1.05, 0), (*at, foot + 30), wood, 19, 27)
    fit(item)


@furniture(
    id="pouf-boucle",
    name="Round boucle pouf",
    category="Armchairs",
    size=(450, 450, 400),
    fits=["side-table", "armchair"],
    surface=390,
)
def pouf_boucle(item):
    w, _, h = item.size
    fabric, trim = slot("fabric", "boucle-cream"), slot("piping", "linen-oatmeal")
    # Two round panels and a band, over a filling that has sunk a little where feet and people rest.
    r = w - 14
    body = dict(filling=(r - 6, r - 6, h - 18), corner=52, cut=r / 2, plan=r / 2, step=12, crown=0.05, dome=2.2, lumps=0.02, loose=0.001, seam_pull=0.012,
                sat=0.05, hang=0.6, steps=420, crease=0.5, pucker=2, seed=7)
    cover("body", (r, r, h - 12), (0, 0, 3), fabric, press=[(30, -20, 120, 9)], hide=lambda at: at.z < 18 - h / 2 and math.hypot(at.x, at.y) < r / 2 - 60, **body)
    for z in (62, h - 74):
        ring = [((r / 2 + 3 + 1.2 * math.sin(3 * a)) * math.cos(a), (r / 2 + 3 + 1.2 * math.sin(3 * a)) * math.sin(a), z + 1.6 * math.sin(2 * a + z)) for a in (math.pi * i / 48 for i in range(96))]
        tube(f"piping{z}", ring, 4.5, trim, closed=True, sides=8, curved=False)
    fit(item)
