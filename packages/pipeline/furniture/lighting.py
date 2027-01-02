"""Floor, table, pendant and ceiling lamps.

`light` is the bulb's position. The app puts its light there, so shades stay open or thin around it.
"""

import math
import random

import bmesh
from mathutils import Vector, noise

from kit import _object, box, cylinder, furniture, lathe, mm, slot, tube

from furniture._forms import fit, flow, rod


def _lantern(name, outline, count, paper, ribs, seed, gores=8, sides=144, steps=6):
    """A lantern of washi over bamboo hoops, made by hand: hoops a little uneven, paper slack between them.

    The paper is glued in upright strips. Where two overlap, and where it lies on a hoop, less light comes
    through, so those faces have a part of their own.
    """
    rng = random.Random(seed)
    stops = [0.0]
    for _ in range(count):
        stops.append(stops[-1] + rng.uniform(0.74, 1.26))
    stops = [s / stops[-1] for s in stops]
    seams = [round(i * sides / gores + rng.uniform(-6, 6)) % sides for i in range(gores)]
    piece_of = [sum(i >= s for s in seams) % gores for i in range(sides)]
    slack = [[rng.uniform(0.8, 4.2) for _ in range(gores)] for _ in range(count)]
    drift = Vector([rng.uniform(-40, 40) for _ in range(3)])
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    rows, highs = [], []
    # Each bay: up over the hoop, then across the paper.
    levels = []
    for n in range(count):
        a, b = stops[n], stops[n + 1]
        hoop = 1.5 / 1060
        levels += [(a - hoop, None, n), (a + hoop, None, n)] if n else [(a, None, 0)]
        levels += [(a + hoop + (b - a - 2 * hoop) * k / steps, k / steps, n) for k in range(1, steps)]
    levels.append((1.0, None, count - 1))
    for t, across, n in levels:
        t = min(max(t, 0), 1)
        r, z = outline(t)
        row = []
        for i in range(sides):
            turn = 2 * math.pi * i / sides
            way = Vector((math.cos(turn), math.sin(turn), 0))
            at = way * 3.1 + Vector((0, 0, z * 0.011)) + drift
            # The whole shade is not quite round, and the paper cockles where it dried.
            out = r * (1 + 0.03 * noise.noise(at * 0.5)) + 6.5 * noise.noise(Vector((way.x * 1.3, way.y * 1.3, z * 0.004 + seed)))
            if across is not None:
                k = i / sides * gores
                sag = slack[n][int(k)] * (0.55 + 0.45 * math.sin(math.pi * (k % 1)))
                out -= sag * math.sin(math.pi * across)
                out += math.sin(math.pi * across) * (2.2 * noise.noise(at * 2.1) + 1.4 * noise.noise(at * 5.3))
            else:
                out += 0.5
            row.append(bm.verts.new((mm(out * way.x), mm(out * way.y), mm(z + (3.4 * noise.noise(at * 0.45 + Vector((0, 0, n * 0.35))) * min(1, 8 * t, 8 - 8 * t) if 0 < t < 1 else 0)))))
        rows.append(row)
        highs.append(z)
    hoops = {j for j, (a, b) in enumerate(zip(levels, levels[1:])) if a[1] is None and b[1] is None}
    long = 0.0
    for j in range(len(rows) - 1):
        r0 = outline(min(max(levels[j][0], 0), 1))[0]
        step = math.dist((r0, highs[j]), (outline(min(max(levels[j + 1][0], 0), 1))[0], highs[j + 1])) / 1000
        for i in range(sides):
            k = (i + 1) % sides
            face = bm.faces.new((rows[j][i], rows[j][k], rows[j + 1][k], rows[j + 1][i]))
            face.material_index = 1 if j in hoops or i in seams else 0
            # Each strip is its own piece of paper.
            piece = piece_of[i]
            for loop, (u, v) in zip(face.loops, ((i, 0), (i + 1, 0), (i + 1, 1), (i, 1))):
                loop[layer].uv = (mm(2 * math.pi * u / sides * r0) + piece * 0.317, long + step * v + piece * 0.571)
        long += step
    obj = _object(name, bm, paper)
    obj.data.materials.append(ribs)
    obj.data.shade_smooth()
    return obj


def _open_shade(name, outside, wall, material, at, sides=64):
    """A shade that is open at the bottom, with a real wall thickness. `outside` runs bottom to top."""
    inside = [(max(r - wall, 0), z - (wall if r <= 0.01 else wall * 0.5)) for r, z in reversed(outside)]
    inside[-1] = (outside[0][0] - wall, outside[0][1])
    return lathe(name, [*outside, *inside, outside[0]], at, material, sides=sides)


def _bulb(at, material, radius=30):
    """A round bulb with a short collar. `at` is its centre."""
    points = [(radius * math.sin(math.pi * i / 10), -radius * math.cos(math.pi * i / 10)) for i in range(9)]
    lathe("bulb", [*points, (13, radius + 8), (0, radius + 8)], at, material, sides=24)


def _rose(material, radius=52, depth=24):
    """A ceiling cover plate for a pendant, hanging down from z = 0."""
    lathe("rose", [(0, 0), (radius, 0), (radius, -depth + 7), (radius - 7, -depth), (0, -depth)], (0, 0, 0), material, sides=48)


# --- Floor lamps -----------------------------------------------------------------------------


@furniture(
    id="floor-lamp-paper",
    name="Paper lantern floor lamp",
    category="Lighting",
    size=(450, 450, 1500),
    fits=["floor-lamp"],
    light=(0, 0, 930),
)
def floor_lamp_paper(item):
    w, _, h = item.size
    paper, ribs, wood = slot("shade", "paper"), slot("ribs", "paper"), slot("legs", "oak-light")
    low, r = 440, w / 2 - 9

    def outline(t):
        # Narrow at both ends, fullest just above the middle.
        swell = math.sin(math.pi * (0.2 + 0.62 * t**0.95)) ** 0.8
        return 24 + (r - 24) * swell, low + (h - low) * t

    _lantern("shade", outline, 38, paper, ribs, seed=6)
    for name, t in (("low", 0), ("high", 1)):
        ring, z = outline(t)
        z += 5 if t == 0 else -5
        circle = [(ring * math.cos(a), ring * math.sin(a), z) for a in (2 * math.pi * i / 64 for i in range(64))]
        tube(f"hoop-{name}", circle, 5, wood, closed=True, sides=12, curved=False)
    # A cross bar holds the top open, and the flex hangs from its middle.
    ring = outline(1)[0]
    for turn in (0.35, 0.35 + math.pi / 2):
        c, s = ring * math.cos(turn), ring * math.sin(turn)
        rod(f"bar{turn:.1f}", (-c, -s, h - 8), (c, s, h - 8), wood, 3, edge=0.5, sides=10)
    ring = outline(0)[0]
    # Three legs meet in a hub and carry on up to hold the lower hoop.
    lathe("hub", [(0, 0), (25, 0), (30, 4), (31, 13), (30, 22), (25, 26), (0, 26)], (0, 0, 362), wood, sides=40)
    for i in range(3):
        a = math.radians(90 + 120 * i)
        c, s = math.cos(a), math.sin(a)
        rod(f"leg{i}", (205 * c, 205 * s, 0), (22 * c, 22 * s, 380), wood, 8.5, 13, sides=24, edge=2.5)
        rod(f"arm{i}", (18 * c, 18 * s, 374), ((ring - 2) * c, (ring - 2) * s, low + 6), wood, 6.5, 5.5)
    rod("stem", (0, 0, 380), (0, 0, 880), wood, 8)
    cord = slot("cord", "lacquer-warm")
    # It drops from the hub, lies slack on the floor and runs off behind, towards the wall.
    path = [(10, 8, 366), (24, 16, 330), (34, 26, 240), (30, 34, 130), (36, 30, 40), (62, 14, 5), (108, -8, 3.2), (150, 22, 3.2), (150, 82, 3.2), (96, 118, 3.2), (24, 128, 3.2), (-46, 150, 3.2), (-92, 190, 3.2), (-110, 222, 3.2)]
    tube("flex", path, 3, cord, sides=8)
    # A foot switch part of the way along.
    box("switch", (58, 24, 13), (24, 128, 0), cord, radius=5, rot=(0, 0, -4))
    _bulb((0, 0, 930), slot("bulb", "paper"), 34)
    fit(item)


@furniture(
    id="floor-lamp-arc",
    name="Arc floor lamp, white dome",
    category="Lighting",
    size=(900, 350, 1650),
    fits=["floor-lamp"],
    light=(285, 0, 1290),
)
def floor_lamp_arc(item):
    w, d, h = item.size
    metal, shade = slot("stem", "metal-black"), slot("shade", "lacquer-white")
    inner, base = slot("bulb", "paper"), slot("base", "stone-light")
    foot = d / 2
    x0, x1 = -w / 2 + foot, w / 2 - 165
    lathe("base", [(0, 0), (foot - 3, 0), (foot, 4), (foot, 26), (foot - 5, 32), (0, 32)], (x0, 0, 0), base, sides=80)
    lathe("socket", [(0, 0), (22, 0), (22, 5), (12, 8), (12, 46), (0, 46)], (x0, 0, 32), metal, sides=32)
    # A straight stem that turns over at the top and drops to the shade, which hangs higher than
    # the bend starts. Each half of the bend is a quarter ellipse, so both ends stay vertical.
    middle, reach, start, end = (x0 + x1) / 2, (x1 - x0) / 2, 1290, 1424
    line = [(x0, 0, 40), (x0, 0, 700)]
    for i in range(33):
        a = math.pi * (1 - i / 32)
        z = start if i <= 16 else end
        line.append((middle + reach * math.cos(a), 0, z + (h - 8 - z) * math.sin(a)))
    tube("stem", line, 8, metal, sides=16, curved=False)

    top, bottom, r = 1412, 1262, 165
    points = [(r * math.cos(math.pi / 2 * i / 14), bottom + (top - bottom) * math.sin(math.pi / 2 * i / 14)) for i in range(15)]
    points[-1] = (0, top)
    _open_shade("shade", points, 3, shade, (x1, 0, 0))
    lathe("cap", [(0, 0), (20, 0), (19, 14), (11, 26), (0, 26)], (x1, 0, top - 4), metal, sides=32)
    _bulb((x1, 0, 1322), inner, 34)
    lathe("holder", [(0, 0), (17, 0), (17, 46), (0, 46)], (x1, 0, 1360), metal, sides=24)
    fit(item)


# --- Table lamps -----------------------------------------------------------------------------


@furniture(
    id="table-lamp-ceramic",
    name="Rough ceramic table lamp",
    category="Lighting",
    size=(280, 280, 430),
    fits=["table-lamp"],
    light=(0, 0, 320),
)
def table_lamp_ceramic(item):
    w, _, h = item.size
    clay, linen = slot("base", "ceramic-stone"), slot("shade", "linen-white")
    metal, glow = slot("fitting", "brass"), slot("bulb", "paper")
    profile = [
        (0, 0), (52, 0), (58, 3), (63, 10), (78, 40), (87, 72), (90, 100), (86, 128), (74, 154),
        (54, 174), (36, 185), (27, 192), (24, 202), (25, 212), (28, 217), (26, 221), (0, 221),
    ]  # fmt: skip
    body = lathe("base", flow(profile, 7), (0, 0, 0), clay, sides=56)
    # Throwing marks and a hand-shaped wobble. They fade out at the foot so it sits flat.
    for v in body.data.vertices:
        z = v.co.z * 1000
        a = math.atan2(v.co.y, v.co.x)
        fade = min(1, z / 40)
        push = 0.8 * math.sin(z * 0.28 + a) + 1.6 * math.sin(2 * a + z * 0.02) + 0.8 * math.sin(5 * a + z * 0.07)
        k = 1 + fade * push / 90
        v.co.x, v.co.y = v.co.x * k, v.co.y * k
    body.data.update()

    low, r_low, r_high = 222, w / 2, w / 2 - 22
    wall = [(r_low, low), (r_low, low + 5), (r_high, h - 5), (r_high, h)]
    lathe("shade", [*wall, (r_high - 2.5, h), (r_low - 2.5, low), (r_low, low)], (0, 0, 0), linen, sides=72)
    for name, r, z in (("low", r_low - 1.6, low + 4), ("high", r_high - 1.6, h - 4)):
        circle = [(r * math.cos(a), r * math.sin(a), z) for a in (2 * math.pi * i / 60 for i in range(60))]
        tube(f"hem-{name}", circle, 3, linen, closed=True, sides=8, curved=False)
    rod("stem", (0, 0, 218), (0, 0, 276), metal, 6, edge=1)
    for i in range(3):
        a = math.radians(90 + 120 * i)
        rod(f"spoke{i}", (0, 0, 262), ((r_low - 8) * math.cos(a), (r_low - 8) * math.sin(a), 262), metal, 1.8, sides=8, edge=0.5)
    _bulb((0, 0, 318), glow, 28)
    fit(item)


@furniture(
    id="table-lamp-mushroom",
    name="White and oak dome lamp",
    category="Lighting",
    size=(260, 260, 320),
    fits=["table-lamp"],
    light=(0, 0, 205),
)
def table_lamp_mushroom(item):
    w, _, h = item.size
    shade, wood, glow = slot("shade", "lacquer-white"), slot("base", "oak-light"), slot("bulb", "paper")
    r, low = w / 2, 176
    points = [(r - 5, low), (r - 1, low + 4)]
    for i in range(1, 15):
        a = math.pi / 2 * i / 14
        points.append((r * math.cos(a) ** 0.86 if i < 14 else 0, low + 8 + (h - 14 - low) * math.sin(a)))
    _open_shade("shade", points, 3, shade, (0, 0, 0), sides=72)
    base = [
        (0, 0), (70, 0), (76, 3), (78, 9), (76, 15), (64, 22), (44, 34), (31, 54),
        (25, 84), (23, 120), (23, 150), (27, 158), (27, 166), (0, 166),
    ]  # fmt: skip
    lathe("base", flow(base, 9), (0, 0, 0), wood, sides=56)
    _bulb((0, 0, 205), glow, 32)
    rod("stem", (0, 0, 160), (0, 0, h - 8), wood, 6, edge=1)
    lathe("finial", [(0, 0), (13, 0), (13, 4), (9, 8), (0, 8)], (0, 0, h - 8), wood, sides=32)


# --- Ceiling lamps ---------------------------------------------------------------------------


@furniture(
    id="pendant-paper-globe",
    name="Paper globe pendant",
    category="Lighting",
    size=(600, 600, 900),
    fits=["pendant"],
    mount="ceiling",
    light=(0, 0, -620),
)
def pendant_paper_globe(item):
    w, _, h = item.size
    paper, cord, rose = slot("shade", "paper"), slot("cord", "metal-black"), slot("rose", "lacquer-white")
    r, tall = w / 2 - 8, 556
    start = math.asin(62 / r)

    def outline(t):
        a = start + (math.pi - 2 * start) * t
        return r * math.sin(a), -h + tall / 2 - tall / 2 * math.cos(a) / math.cos(start)

    _lantern("shade", outline, 30, paper, slot("ribs", "paper"), seed=11, gores=10, sides=120, steps=5)
    ring, top = outline(1)
    for z in (top - 2, -h + 3):
        circle = [(ring * math.cos(a), ring * math.sin(a), z) for a in (2 * math.pi * i / 32 for i in range(32))]
        tube(f"hoop{z}", circle, 2.5, cord, closed=True, sides=8, curved=False)
    # A wire spreader keeps the globe open and hangs it from the cord.
    for s in (-1, 1):
        tube(f"spreader{s}", [(0, 0, top + 34), (s * ring * 0.7, 0, top + 20), (s * ring, 0, top - 2)], 1.6, cord, sides=8)
    rod("cord", (0, 0, -20), (0, 0, -560), cord, 2.8, sides=10, edge=0.5)
    lathe("holder", [(0, 0), (19, 0), (19, 44), (12, 58), (0, 58)], (0, 0, -586), cord, sides=24)
    _bulb_down((0, 0, -620), slot("bulb", "paper"), 38)
    _rose(rose)
    fit(item)


def _bulb_down(at, material, radius):
    """A bulb hanging under its holder, reaching up from its centre by `radius` mm."""
    points = [(radius * math.sin(math.pi * i / 12), -radius * math.cos(math.pi * i / 12)) for i in range(13)]
    lathe("bulb", [(r if 0 < i < 12 else 0, z) for i, (r, z) in enumerate(points)], at, material, sides=28)


@furniture(
    id="pendant-oak-dome",
    name="White dome pendant, oak neck",
    category="Lighting",
    size=(450, 450, 850),
    fits=["pendant"],
    mount="ceiling",
    light=(0, 0, -800),
)
def pendant_oak_dome(item):
    w, _, h = item.size
    shade, wood = slot("shade", "lacquer-white"), slot("neck", "oak-light")
    cord, glow = slot("cord", "metal-black"), slot("bulb", "paper")
    r, tall = w / 2, 118
    points = [(r, -h), (r, -h + 5)]
    for i in range(1, 15):
        a = math.pi / 2 * i / 14
        points.append((r * math.cos(a) ** 0.9 if i < 14 else 0, -h + 5 + (tall - 5) * math.sin(a)))
    _open_shade("shade", points, 3, shade, (0, 0, 0), sides=80)
    neck = [(0, -3), (42, -3), (44, -1), (41, 6), (34, 26), (29, 52), (27, 78), (24, 90), (17, 96), (0, 96)]
    lathe("neck", neck, (0, 0, -h + tall), wood, sides=48)
    rod("cord", (0, 0, -16), (0, 0, -h + tall + 90), cord, 2.8, sides=10, edge=0.5)
    lathe("holder", [(0, 0), (20, 0), (20, 40), (0, 40)], (0, 0, -h + tall - 46), cord, sides=24)
    _bulb_down((0, 0, -800), glow, 36)
    _rose(shade)


@furniture(
    id="ceiling-disc",
    name="Flush ceiling light, oak ring",
    category="Lighting",
    size=(450, 450, 90),
    fits=["ceiling-light"],
    mount="ceiling",
    light=(0, 0, -100),
    note="The light sits just below the closed diffuser.",
)
def ceiling_disc(item):
    w, _, h = item.size
    ring, opal, plate = slot("ring", "oak-light"), slot("diffuser", "ceramic-white"), slot("plate", "metal-white")
    r, deep = w / 2, 58
    lathe("plate", [(0, 0), (r - 14, 0), (r - 14, -20), (0, -20)], (0, 0, 0), plate, sides=80)
    # The ring stops 6 mm short of the ceiling, which leaves a shadow line.
    hoop = [(r - 16, -6), (r - 2, -6), (r, -8), (r, -deep + 3), (r - 3, -deep), (r - 13, -deep), (r - 16, -deep + 3), (r - 16, -6)]
    lathe("ring", hoop, (0, 0, 0), ring, sides=96)
    inner = r - 18
    glass = [(0, -h)]
    for i in range(1, 13):
        a = math.pi / 2 * i / 12
        glass.append((inner * math.sin(a) ** 0.8, -deep + 10 - (h - deep + 10) * math.cos(a) ** 0.75))
    lathe("diffuser", [*glass, (inner, -24), (0, -24)], (0, 0, 0), opal, sides=80)


# --- Opal globes -----------------------------------------------------------------------------


def _globe(name, at, radius, material):
    points = [(radius * math.sin(math.pi * i / 24), -radius * math.cos(math.pi * i / 24)) for i in range(25)]
    lathe(name, [(r if 0 < i < 24 else 0, z) for i, (r, z) in enumerate(points)], at, material, sides=48)


@furniture(
    id="pendant-globe-row",
    name="Three globes on a wooden bar",
    category="Lighting",
    size=(1000, 150, 850),
    fits=["pendant"],
    mount="ceiling",
    light=(0, 0, -775),
    note="The globes are `bulb`, so they glow. The light is in the middle one.",
)
def pendant_globe_row(item):
    w, _, h = item.size
    wood, metal, opal = slot("bar", "oak-light"), slot("metal", "brass"), slot("bulb", "paper")
    r = 75
    bar = -h + 2 * r + 42
    rod("bar", (-w / 2, 0, bar), (w / 2, 0, bar), wood, 13, sides=28, edge=4)
    for i in (-1, 0, 1):
        x = i * (w / 2 - r)
        _globe(f"globe{i}", (x, 0, -h + r), r, opal)
        lathe(f"cap{i}", [(0, 0), (27, 0), (27, 10), (12, 18), (9, 34), (0, 34)], (x, 0, -h + 2 * r - 5), metal, sides=32)
    for s in (-1, 1):
        rod(f"drop{s}", (s * 215, 0, bar), (s * 215, 0, -18), metal, 4, sides=14, edge=0.5)
        rod(f"collar{s}", (s * 215 - 9, 0, bar), (s * 215 + 9, 0, bar), metal, 15.5, sides=28, edge=1.5)
    box("plate", (520, 60, 22), (0, 0, -22), slot("plate", "lacquer-white"), radius=9)


@furniture(
    id="wall-light-globe",
    name="Globe wall light",
    category="Lighting",
    size=(150, 190, 150),
    fits=["wall-light"],
    mount="wall",
    light=(0, -115, 75),
    note="The globe is `bulb`, so it glows around its light.",
)
def wall_light_globe(item):
    w, d, h = item.size
    r = w / 2
    plate = [(0, 0), (57, 0), (60, 3), (60, 15), (56, 19), (0, 19)]
    lathe("plate", plate, (0, 0, h / 2), slot("plate", "oak-light"), sides=64, rot=(90, 0, 0))
    lathe("neck", [(0, 17), (30, 17), (30, 30), (26, 50), (0, 50)], (0, 0, h / 2), slot("metal", "brass"), sides=40, rot=(90, 0, 0))
    _globe("globe", (0, -d + r, h / 2), r, slot("bulb", "paper"))
