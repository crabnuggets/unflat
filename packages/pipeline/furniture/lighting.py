"""Floor, table, pendant and ceiling lamps.

`light` is the bulb's position. The app puts its light there, so shades stay open or thin around it.
"""

import math

from kit import cylinder, furniture, lathe, slot, tube

from furniture._forms import fit, flow, rod


def _ribbed(outline, ribs, sink=2.2, steps=4):
    """Lantern profile: paper pulled tight between hoops, dipping by `sink` mm between them.

    `outline(t)` gives (radius, height) in mm from the bottom (t = 0) to the top (t = 1).
    """
    points = []
    for i in range(ribs * steps + 1):
        r, z = outline(i / (ribs * steps))
        points.append((r - sink * math.sin(math.pi * (i % steps) / steps), z))
    return points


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
    paper, wood = slot("shade", "paper"), slot("legs", "oak-light")
    low, r = 440, w / 2

    def outline(t):
        # Narrow at both ends, fullest just above the middle.
        swell = math.sin(math.pi * (0.2 + 0.62 * t**0.95)) ** 0.8
        return 24 + (r - 24) * swell, low + (h - low) * t

    lathe("shade", _ribbed(outline, 44), (0, 0, 0), paper, sides=56)
    for name, t in (("low", 0), ("high", 1)):
        ring, z = outline(t)
        z += 5 if t == 0 else -5
        circle = [(ring * math.cos(a), ring * math.sin(a), z) for a in (2 * math.pi * i / 48 for i in range(48))]
        tube(f"hoop-{name}", circle, 5, wood, closed=True, sides=8, curved=False)
    ring = outline(0)[0]
    # Three legs meet in a hub and carry on up to hold the lower hoop.
    cylinder("hub", 30, 26, (0, 0, 362), wood, edge=5)
    for i in range(3):
        a = math.radians(90 + 120 * i)
        c, s = math.cos(a), math.sin(a)
        rod(f"leg{i}", (205 * c, 205 * s, 0), (22 * c, 22 * s, 380), wood, 9, 14)
        rod(f"arm{i}", (18 * c, 18 * s, 374), ((ring - 2) * c, (ring - 2) * s, low + 6), wood, 7, 6)
    rod("stem", (0, 0, 380), (0, 0, 880), wood, 8)
    _bulb((0, 0, 930), paper, 36)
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
    r, tall = w / 2, 556
    start = math.asin(62 / r)

    def outline(t):
        a = start + (math.pi - 2 * start) * t
        return r * math.sin(a), -h + tall / 2 - tall / 2 * math.cos(a) / math.cos(start)

    lathe("shade", _ribbed(outline, 34, sink=2.6), (0, 0, 0), paper, sides=64)
    ring, top = outline(1)
    for z in (top - 2, -h + 3):
        circle = [(ring * math.cos(a), ring * math.sin(a), z) for a in (2 * math.pi * i / 32 for i in range(32))]
        tube(f"hoop{z}", circle, 2.5, cord, closed=True, sides=8, curved=False)
    # A wire spreader keeps the globe open and hangs it from the cord.
    for s in (-1, 1):
        tube(f"spreader{s}", [(0, 0, top + 34), (s * ring * 0.7, 0, top + 20), (s * ring, 0, top - 2)], 1.6, cord, sides=8)
    rod("cord", (0, 0, -20), (0, 0, -560), cord, 2.8, sides=10, edge=0.5)
    lathe("holder", [(0, 0), (19, 0), (19, 44), (12, 58), (0, 58)], (0, 0, -586), cord, sides=24)
    _bulb_down((0, 0, -620), paper, 38)
    _rose(rose)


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
