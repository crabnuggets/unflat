"""Beds, bedside tables, a dresser and a dressing table."""

import math

from furniture._bedding import dress
from furniture._cloth import cover, knead, scatter
from furniture._joinery import carcass, drawers, leg, pot, rect_top, round_top, sweep
from kit import box, cushion, cylinder, furniture, lathe, slot, tube


def slatted_headboard(width, height, y, low, wood, slats):
    """Two posts, two rails and upright slats. `y` is the back face and `low` the lower rail's height."""
    post = 46
    for s in (-1, 1):
        box(f"post{s}", (post, 40, height), (s * (width - post) / 2, y - 20, 0), wood, radius=9, grain="z")
    clear = width - 2 * post
    box("crest", (clear + 6, 30, 58), (0, y - 20, height - 74), wood, radius=9)
    box("low-rail", (clear + 6, 26, 50), (0, y - 20, low), wood, radius=5)
    rise = height - 74 - low - 50
    step = clear / (slats + 1)
    for i in range(slats):
        x = -clear / 2 + step * (i + 1)
        box(f"slat{i}", (30, 14, rise + 6), (x, y - 20, low + 47), wood, radius=4, grain="z", segments=2)


def oak_bed(item, mattress_width, throw_finish="linen-sage", **bedding_options):
    """A low platform bed with a slatted headboard, made up with a duvet, a throw and pillows."""
    w, d, h = item.size
    wood, bedding, throw = slot("frame", "oak-light"), slot("bedding", "linen-white"), slot("throw", throw_finish)
    rail_top, rail = 250, 115
    slatted_headboard(w, h, d / 2, 330, wood, slats=round(w / 105))
    length = d - 40
    for s in (-1, 1):
        box(f"side{s}", (28, length, rail), (s * (w / 2 - 14), -20, rail_top - rail), wood, radius=6)
        leg(f"leg{s}", (s * (w / 2 - 90), -d / 2 + 95, 200), (s * (w / 2 - 80), -d / 2 + 82, 0), 60, 40, wood)
    box("foot", (w - 50, 28, rail), (0, -d / 2 + 14, rail_top - rail), wood, radius=6)
    box("platform", (w - 56, length - 28, 18), (0, -10, 200), wood, radius=0)
    mattress = (mattress_width, 1900, 225, d / 2 - 46 - 950)
    dress(mattress, 443, (w / 2, -d / 2), rail_top, bedding, throw, **bedding_options)


@furniture(
    id="bed-queen-oak",
    name="Queen bed, oak",
    category="Beds",
    size=(1640, 2100, 900),
    fits=["bed-queen"],
    note="For a 1520 x 1900 mattress. Slatted headboard.",
)
def bed_queen_oak(item):
    oak_bed(item, 1520)


@furniture(
    id="bed-king-oak",
    name="King bed, oak",
    category="Beds",
    size=(1960, 2100, 900),
    fits=["bed-queen", "bed-king"],
    note="For an 1820 x 1900 mattress. Slatted headboard.",
)
def bed_king_oak(item):
    oak_bed(item, 1820, "linen-oatmeal")


@furniture(
    id="bed-single-oak",
    name="Single bed, oak",
    category="Beds",
    size=(1000, 2000, 850),
    fits=["bed-single"],
    note="For a 910 x 1900 mattress.",
)
def bed_single_oak(item):
    oak_bed(item, 910, "linen-clay", thick=22, pillows=1, small=1, lean=47)


@furniture(
    id="bed-queen-linen",
    name="Queen bed, linen",
    category="Beds",
    size=(1680, 2120, 1050),
    fits=["bed-queen"],
    note="For a 1520 x 1900 mattress. Padded headboard.",
)
def bed_queen_linen(item):
    w, d, h = item.size
    fabric, wood = slot("fabric", "linen-oatmeal"), slot("legs", "oak-light")
    bedding, throw = slot("bedding", "linen-white"), slot("throw", "linen-stone")
    foot, rail_top = 70, 285
    back = d / 2
    box("board", (w, 62, h - foot - 30), (0, back - 31, foot), fabric, radius=26, segments=5)
    panels = 6
    each = w / panels
    for i in range(panels):
        x = (i - (panels - 1) / 2) * each
        panel = cushion(f"panel{i}", (each + 2, 74, h - 270), (x, back - 77, 270), fabric, radius=30, puff=11, cuts=9)
        knead(panel, 2.5, seed=i + 1, across=140)
    rail = 66
    for s in (-1, 1):
        box(f"side{s}", (rail, d - 114, rail_top - foot), (s * (w - rail) / 2, -5, foot), fabric, radius=22, segments=5)
        for y in (-d / 2 + 110, d / 2 - 110):
            cylinder(f"leg{s}{y}", 22, foot + 6, (s * (w / 2 - 90), y, 0), wood, top=30, sides=28)
    box("foot", (w, rail, rail_top - foot), (0, -d / 2 + rail / 2, foot), fabric, radius=22, segments=5)
    box("platform", (w - 100, d - 140, 18), (0, -20, 215), wood, radius=0)
    mattress = (1520, 1900, 240, back - 112 - 950)
    dress(mattress, 473, (w / 2, -d / 2), rail_top, bedding, throw)


@furniture(
    id="daybed-oak",
    name="Oak daybed",
    category="Beds",
    size=(1980, 960, 700),
    fits=["bed-single"],
    note="For a 910 x 1900 mattress. Works as a sofa.",
)
def daybed_oak(item):
    w, d, h = item.size
    wood, fabric, accent = slot("frame", "oak-light"), slot("fabric", "linen-oatmeal"), slot("cushions", "linen-white")
    base, rail = 150, 100
    y_front, y_back = -d / 2 + 11, d / 2 - 15
    post = 40
    for s in (-1, 1):
        x = s * (w - post) / 2
        box(f"post{s}", (post, 30, h), (x, y_back, 0), wood, radius=8, grain="z")
        leg(f"leg{s}", (s * (w / 2 - 60), y_front + 62, base + 6), (s * (w / 2 - 42), y_front + 26, 0), 54, 34, wood)
        box(f"side{s}", (28, d - 34, rail), (s * (w / 2 - 14), -6, base), wood, radius=6)
        box(f"arm{s}", (24, d - 60, 40), (s * (w / 2 - 20), 10, 520), wood, radius=8)
        box(f"arm-post{s}", (28, 40, 520 - base), (s * (w / 2 - 20), y_front + 28, base), wood, radius=8)
        for i in range(5):
            y = y_front + 28 + (i + 1) * (d - 85) / 6
            cylinder(f"arm-spindle{s}{i}", 7, 290, (s * (w / 2 - 20), y, base + rail - 8), wood, edge=0, sides=14)
    box("front", (w - 50, 22, rail), (0, y_front, base), wood, radius=6)
    box("back-rail", (w - 2 * post, 24, rail), (0, y_back, base), wood, radius=5)
    box("crest", (w - 2 * post + 6, 26, 56), (0, y_back, h - 72), wood, radius=9)
    count = 17
    for i in range(count):
        x = (i + 1) * (w - 2 * post) / (count + 1) - (w - 2 * post) / 2
        box(f"slat{i}", (26, 12, h - 72 - base - rail + 8), (x, y_back, base + rail - 4), wood, radius=4, grain="z", segments=1)
    box("deck", (w - 56, d - 52, 18), (0, -4, base + 60), wood, radius=0)
    top = 400
    high = top - base - 78
    cover("mattress", (1888, 888, high), (0, -5, base + 78), fabric, filling=(1882, 882, high - 5), step=17, corner=24, cut=30, crown=0.12, dome=4, lumps=0.05,
          loose=0.004, seam_pull=0.008, sat=0.1, cord=3.2, under=True, crease=1.6, pucker=2.4, seed=15, steps=350, press=[(-260, -120, 260, 9), (420, -90, 220, 7)],
          limits=[*[((s * 947, 0, 0), (-s, 0, 0)) for s in (-1, 1)], *[((0, s * 447, 0), (0, -s, 0)) for s in (-1, 1)]], hide=lambda at: at.z < 1 - high / 2 and abs(at.x) < 880 and abs(at.y) < 390)
    for i in (-1, 0, 1):
        up = 284
        cover(f"back{i}", (598, up, 130), (i * 610, y_back - 102, top + 10 + up / 2 - 65), fabric, rot=(81 - i, 0, i * 1.2), filling=(590, up - 8, 118), step=12, corner=34,
              cut=(40, 46, 36)[i + 1], crown=0.42 + 0.05 * i, dome=2.8, lumps=0.13, sat=0.12, loose=0.003, seam_pull=0.008, press=[(60 * i - 30, 20, 130, 14)], cord=3.2,
              under=True, crease=2, pucker=2.6, seed=23 + i * 4, steps=400, floor=-78,
              limits=[*[((s * 304, 0, 0), (-s, 0, 0)) for s in (-1, 1)], ((0, -up / 2 - 2, 0), (0, 1, 0)), ((0, up / 2 + 4, 0), (0, -1, 0))])
    for s in (-1, 1):
        r, long = 92, 640
        cover(f"bolster{s}", (2 * r, 2 * r, long), (s * (946 - r), -112, top + r - long / 2 + 2), accent, rot=(90, 0, s * 1.5), filling=(2 * r - 4, 2 * r - 4, long - 6),
              step=11, corner=22, cut=r, plan=r, crown=0.02, lumps=0.02, sat=0, loose=0.006, seam_pull=0.01, hang=0.5, cord=3, under=True, crease=1.8, pucker=3, seed=33 + s,
              steps=350, limits=[((0, -r, 0), (0, 1, 0)), ((0, 0, long / 2 + 6), (0, 0, -1))])
    scatter("scatter", (480, 310, 150), (-520, 60, top + 14), accent, rot=(56, 0, 12), seed=4, chop=9)


@furniture(
    id="bedside-oak-drawer",
    name="Oak bedside table",
    category="Tables",
    size=(450, 400, 480),
    fits=["bedside-table"],
    surface=480,
    note="One drawer over an open niche.",
)
def bedside_oak_drawer(item):
    w, d, h = item.size
    wood, fronts, paper = slot("frame", "oak-light"), slot("fronts", "oak-light"), slot("books", "paper")
    foot, board, drawer = 130, 20, 130
    carcass("case", (w, d, h - foot), (0, 0, foot), wood, board)
    split = h - board - drawer - 16
    box("shelf", (w - 2 * board, d - 14, 16), (0, 0, split), wood, radius=1, segments=1)
    drawers("drawer", (w - 2 * board, drawer), (0, -d / 2 + 1, split + 16), fronts, scoop=(110, 20))
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(f"leg{sx}{sy}", (sx * (w / 2 - 46), sy * (d / 2 - 46), foot), (sx * (w / 2 - 30), sy * (d / 2 - 30), 0), 36, 24, wood)
    for i, (bw, bd, bh, turn) in enumerate(((230, 165, 24, 4), (205, 150, 18, -5))):
        box(f"book{i}", (bw, bd, bh), (-30, -50, foot + board + i * 24), paper, radius=2, rot=(0, 0, turn), segments=1)


@furniture(
    id="bedside-white-round",
    name="Round white side table",
    category="Tables",
    size=(400, 400, 500),
    fits=["bedside-table"],
    surface=500,
    note="Oak top on a white frame.",
)
def bedside_white_round(item):
    w, _, h = item.size
    top, frame = slot("top", "oak-light"), slot("frame", "lacquer-white")
    round_top("top", w / 2, 22, h, top, under=10)
    cylinder("collar", 150, 26, (0, 0, h - 48), frame, edge=3)
    tray = [(0, 0), (146, 0), (153, 4), (155, 14), (155, 30), (153, 33), (150, 32), (148, 14), (0, 12)]
    lathe("tray", tray, (0, 0, 150), frame)
    for i in range(3):
        a = math.radians(90 + 120 * i)
        c, s = math.cos(a), math.sin(a)
        leg(f"leg{i}", (132 * c, 132 * s, h - 24), (172 * c, 172 * s, 0), 30, 20, frame)


@furniture(
    id="dresser-oak-white",
    name="Oak dresser, white drawers",
    category="Storage",
    size=(1200, 450, 760),
    fits=["dresser"],
    surface=760,
    note="Six drawers.",
)
def dresser_oak_white(item):
    w, d, h = item.size
    wood, fronts = slot("frame", "oak-light"), slot("fronts", "lacquer-white")
    foot, board = 130, 22
    carcass("case", (w, d, h - foot), (0, 0, foot), wood, board)
    clear, tall = w - 2 * board, h - foot - 2 * board
    box("middle", (18, d - 16, tall), (0, 2, foot + board), wood, radius=0, grain="z")
    half = (clear - 18) / 2
    for s in (-1, 1):
        drawers(f"drawer{s}", (half, tall), (s * (half + 18) / 2, -d / 2 + 2, foot + board), fronts, rows=3, scoop=(130, 20))
        box(f"under{s}", (28, d - 90, 34), (s * (w / 2 - 80), 0, foot - 34), wood, radius=4, grain="y")
        for y in (-1, 1):
            leg(f"leg{s}{y}", (s * (w / 2 - 80), y * (d / 2 - 62), foot), (s * (w / 2 - 58), y * (d / 2 - 44), 0), 44, 28, wood)


@furniture(
    id="vanity-oak",
    name="Oak dressing table",
    category="Tables",
    size=(1000, 450, 1350),
    fits=["dresser"],
    surface=740,
    note="Round mirror. Table top at 740.",
)
def vanity_oak(item):
    w, d, h = item.size
    wood, fronts = slot("frame", "oak-light"), slot("fronts", "lacquer-white")
    glass, stone = slot("mirror", "mirror"), slot("pots", "ceramic-stone")
    level, top, case = 740, 22, 104
    rect_top("top", w, d, top, level, wood, corner=24, under=10)
    under = level - top
    x, y = w / 2 - 54, d / 2 - 50
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(f"leg{sx}{sy}", (sx * x, sy * y, under), (sx * (x + 24), sy * (y + 22), 0), 44, 26, wood, end=2)
    carcass("case", (2 * x - 34, d - 76, case), (0, 0, under - case), wood, 14)
    drawers("drawer", (2 * x - 62, case - 28), (0, -d / 2 + 39, under - case + 14), fronts, columns=2, scoop=(100, 16))
    r = 280
    centre, back = h - r - 9, d / 2 - 46
    ring = [(r * math.cos(a), back, centre + r * math.sin(a)) for a in (math.radians(15 * i) for i in range(24))]
    tube("rim", ring, 9, wood, closed=True, sides=12)
    cylinder("glass", r, 6, (0, back + 3, centre), glass, edge=0.5, rot=(90, 0, 0), sides=72)
    cylinder("backing", r - 4, 8, (0, back + 9, centre), wood, edge=2, rot=(90, 0, 0), sides=48)
    for s in (-1, 1):
        sweep(f"stay{s}", [(s * 120, back + 20, level - 60), (s * 120, back + 20, centre + 190)], 24, 14, wood, radius=5, up=(0, 1, 0), grain="z")
    box("cleat", (300, 12, 44), (0, back + 20, centre - 22), wood, radius=3)
    pot("vase", [(26, 0), (36, 10), (40, 34), (32, 62), (16, 84), (14, 104), (18, 116)], (330, 70, level), stone, wall=3)
    pot("dish", [(34, 0), (48, 10), (54, 22)], (-330, 20, level), stone, wall=4)
