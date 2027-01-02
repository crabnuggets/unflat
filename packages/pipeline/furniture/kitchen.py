"""Kitchen modules. They share a counter, plinth, finger rail and door layout so that rows line up."""

import math

import bpy
from mathutils import Matrix

from kit import box, cylinder, furniture, lathe, rounded_rect, slab, slot, tube
from furniture._shapes import cell, cut, extrude_x, loft, pipe, rounded

DOOR = 18
GAP = 3
PLINTH = 100
COUNTER = 20
# Counters stand 15 mm proud of the doors.
FACE = -285
BACK = 300
# Visible height of the finger rail below the counter, and of the ones between drawers.
TOP_RAIL = 30
MID_RAIL = 20
RAIL_DEPTH = 34


def white():
    return slot("fronts", "lacquer-white")


def shell():
    return slot("carcass", "lacquer-white")


def oak():
    return slot("wood", "oak-light")


def stone():
    return slot("counter", "stone-light")


def steel():
    return slot("metal", "metal-brushed")


def black_glass():
    return slot("appliance", "screen")


def front(name, x, z, face=FACE, material=None):
    """A door or drawer front filling a cell, less half a gap on every side."""
    g = GAP / 2
    return cell(name, (x[0] + g, x[1] - g), (face, face + DOOR), (z[0] + g, z[1] - g), material or white())


def counter(width, depth=600, top=900, x=0):
    """The worktop. Only the long front edge is eased, so neighbours meet without a groove."""
    y0, y1, z0, r = -depth / 2, depth / 2, top - COUNTER, 3
    front_edge = [(y0 + r, z0), (y0 + r * 0.3, z0 + r * 0.3), (y0, z0 + r), (y0, top - r), (y0 + r * 0.3, top - r * 0.3), (y0 + r, top)]
    return extrude_x("counter", [*front_edge, (y1, top), (y1, z0)], width, stone(), x=x)


def carcass(width, rails, top=900 - COUNTER, face=FACE, back=BACK, x=0, wood=True):
    """The box behind the fronts, on a recessed plinth.

    `rails` lists the visible (bottom, top) of each finger rail, lowest first. Each is a notch lined with oak.
    """
    inner = face + DOOR + 1
    deep = face + RAIL_DEPTH
    profile = [(back, PLINTH), (inner, PLINTH)]
    for z0, z1 in rails:
        # The notch drops behind the door below it, which is what fingers hook over.
        low, high = z0 - 16, min(z1 + 4, top)
        profile += [(inner, low), (deep, low), (deep, high)]
        if high < top:
            profile.append((inner, high))
        if wood:
            lining = [(inner, low), (deep, low), (deep, high), (deep - 4, high), (deep - 4, low + 4), (inner, low + 4)]
            extrude_x(f"rail{z0}", lining, width, oak(), x=x)
    if not rails:
        profile.append((inner, top))
    profile.append((back, top))
    cell("plinth", (x - width / 2, x + width / 2), (face + 50, back), (0, PLINTH), shell(), radius=0)
    return extrude_x("carcass", profile, width, shell(), x=x)


def drawers(width, x=0, face=FACE, back=BACK, heights=(170, 270)):
    """Drawer fronts, given from the top. The last one takes what is left."""
    top = 900 - COUNTER
    z1, rails, cells = top, [], []
    for i in range(len(heights) + 1):
        rail = MID_RAIL if i else TOP_RAIL
        rails.insert(0, (z1 - rail, z1))
        z1 -= rail
        z0 = z1 - heights[i] if i < len(heights) else PLINTH
        cells.append((z0, z1))
        z1 = z0
    for i, z in enumerate(cells):
        front(f"drawer{i}", (x - width / 2, x + width / 2), z, face)
    return carcass(width, rails, face=face, back=back, x=x)


def doors(width, count=2, x=0, face=FACE, back=BACK):
    top = 900 - COUNTER
    step = width / count
    for i in range(count):
        left = x - width / 2 + i * step
        front(f"door{i}", (left, left + step), (PLINTH, top - TOP_RAIL), face)
    return carcass(width, [(top - TOP_RAIL, top)], face=face, back=back, x=x)


BASE = dict(category="Kitchen", fits=["kitchen-base"], surface=900)


@furniture(id="kitchen-drawers-600", name="Drawer unit, 600", size=(600, 600, 900), note="Three drawers with oak finger rails.", **BASE)
@furniture(id="kitchen-drawers-400", name="Drawer unit, 400", size=(400, 600, 900), note="Three drawers with oak finger rails.", **BASE)
def drawer_unit(item):
    drawers(item.size[0])
    counter(item.size[0])


@furniture(id="kitchen-doors-600", name="Base cupboard, 600", size=(600, 600, 900), note="Two doors with an oak finger rail.", **BASE)
@furniture(id="kitchen-doors-800", name="Base cupboard, 800", size=(800, 600, 900), note="Two doors with an oak finger rail.", **BASE)
def door_unit(item):
    doors(item.size[0])
    counter(item.size[0])


@furniture(
    id="kitchen-sink-800",
    name="Sink cupboard, 800",
    category="Kitchen",
    size=(800, 600, 1200),
    fits=["kitchen-sink"],
    surface=900,
    note="Undermount steel sink, 540 x 380 mm and 190 mm deep.",
)
def sink_unit(item):
    w, _, h = item.size
    sink_w, sink_d, sink_y, depth = 540, 380, -15, 190
    under = 900 - COUNTER

    def hole(z0, z1, grow=0):
        return slab("hole", rounded_rect(sink_w + grow, sink_d + grow, 28 + grow / 2, 6), z1 - z0, (0, sink_y, z0), stone(), radius=0)

    body = doors(w)
    cut(body, hole(under - depth - 20, under + 20, 24))
    cut(counter(w), hole(under - 20, under + COUNTER + 20))

    at = (0, sink_y)
    lip, floor = under - 0.5, under - depth
    loft(
        "sink",
        [
            rounded(sink_w + 22, sink_d + 22, 38, lip, at),
            rounded(sink_w + 6, sink_d + 6, 31, lip, at),
            rounded(sink_w - 2, sink_d - 2, 30, floor + 22, at),
            rounded(sink_w - 10, sink_d - 10, 32, floor + 8, at),
            rounded(sink_w - 32, sink_d - 32, 30, floor, at),
            rounded(120, 120, 60, floor - 3, at),
        ],
        steel(),
        caps=(False, True),
        angle=50,
    )
    lathe("drain", [(0, 1), (26, 1), (30, 4), (40, 4), (44, 0), (44, -4)], (0, sink_y, floor - 2), steel(), sides=32)

    tap_y, r, reach = 232, 11, 95
    lathe("tap-foot", [(0, 0), (26, 0), (26, 5), (20, 8), (20, 62), (18, 65), (0, 65)], (0, tap_y, 900), steel(), sides=32)
    crown = h - r - reach
    arc = [(0, tap_y - reach + reach * math.cos(a), crown + reach * math.sin(a)) for a in (math.pi * i / 20 for i in range(21))]
    pipe("tap", [(0, tap_y, 960), *arc, (0, tap_y - 2 * reach, crown - 45)], r, steel())
    cylinder("tap-tip", 13, 34, (0, tap_y - 2 * reach, crown - 76), steel(), sides=24)
    pipe("tap-lever", [(18, tap_y, 940), (34, tap_y, 940), (74, tap_y, 962)], 5, steel(), sides=12)


@furniture(
    id="kitchen-hob-600",
    name="Oven and hob, 600",
    category="Kitchen",
    size=(600, 600, 920),
    fits=["kitchen-hob"],
    surface=900,
    note="Built-in oven under a two-burner gas hob, over a push-to-open drawer.",
)
def hob_unit(item):
    w, _, h = item.size
    glass, metal = black_glass(), steel()
    split, top = 272, 900 - COUNTER
    carcass(w, [])
    front("drawer", (-w / 2, w / 2), (PLINTH, split))
    counter(w)

    # Oven: a control strip over the door, both standing in a white surround.
    side, strip = w / 2 - 3, top - 104
    y = (FACE, FACE + DOOR)
    cell("oven-strip", (-side, side), y, (strip + 1.5, top - 8), glass, radius=2)
    cell("oven-door", (-side, side), y, (split + 3, strip - 1.5), glass, radius=2)
    cell("oven-window", (-215, 215), (FACE - 1, FACE + 4), (split + 58, strip - 86), glass, radius=0.8)
    cell("oven-trim", (-side, side), (FACE - 1, FACE + 10), (split + 3, split + 9), metal, radius=1)
    cell("oven-handle", (-245, 245), (-299, -291), (strip - 46, strip - 32), metal, radius=3)
    for x in (-215, 215):
        cell(f"oven-post{x}", (x - 7, x + 7), (-293, FACE + 2), (strip - 44, strip - 34), metal, radius=1)
    for x in (-205, 205):
        cylinder(f"oven-knob{x}", 19, 14, (x, -292, strip + 48 - 7), metal, rot=(90, 0, 0), edge=2, sides=32)
    # A clock window, told apart from the glass by its fine frame.
    cell("oven-clock", (-46, 46), (FACE - 0.8, FACE + 4), (strip + 33, strip + 63), metal, radius=0.5)
    cell("oven-clock-face", (-44, 44), (FACE - 1.2, FACE + 4), (strip + 35, strip + 61), glass, radius=0.5)

    # Hob
    slab("hob-trim", rounded_rect(566, 446, 9), 4, (0, 0, 900), metal, radius=1)
    slab("hob-glass", rounded_rect(562, 442, 8), 7, (0, 0, 900), glass, radius=2)
    plate = 907
    for x, size in ((-138, 58), (138, 44)):
        lathe(f"burner{x}", [(size + 8, 0), (size + 6, 2), (size, 3), (size - 2, 6), (size - 6, 6), (size - 8, 8), (0, 8)], (x, 25, plate), metal, sides=40)
        lathe(f"burner-cap{x}", [(size - 14, 7), (size - 14, 9), (size - 17, 10), (0, 10)], (x, 25, plate), glass, sides=40)
        for i in range(4):
            a = math.radians(45 + 90 * i)
            r0, r1 = 34, 118
            mid = (r0 + r1) / 2
            box(f"grate{x}{i}", (r1 - r0, 8, 8), (x + mid * math.cos(a), 25 + mid * math.sin(a), h - 8), glass, radius=2, rot=(0, 0, 45 + 90 * i), segments=1)
            box(f"grate-foot{x}{i}", (8, 8, h - plate - 2), (x + (r1 - 5) * math.cos(a), 25 + (r1 - 5) * math.sin(a), plate - 0.5), glass, radius=1, segments=1)
        ring = [(x + 116 * math.cos(a), 25 + 116 * math.sin(a), h - 4.5) for a in (math.tau * k / 40 for k in range(40))]
        tube(f"grate-ring{x}", ring, 4, glass, closed=True, curved=False, sides=8)
        cylinder(f"hob-knob{x}", 17, 10.5, (x * 0.36, -180, plate), metal, edge=2, sides=32)


@furniture(
    id="kitchen-corner-600",
    name="Inner corner, 600",
    category="Kitchen",
    size=(600, 600, 900),
    fits=["kitchen-corner"],
    surface=900,
    note="Joins two rows into an L. Neighbours stand on its front and its right.",
)
def corner_unit(item):
    half = item.size[0] / 2

    def body(name, recess, z, material):
        """Fills the corner, stepping back by `recess` where the two rows of doors meet."""
        c = half - recess
        outline = [(-half, -half), (c, -half), (c, -c), (half, -c), (half, half), (-half, half)]
        return slab(name, outline, z[1] - z[0], (0, 0, z[0]), material, radius=0)

    top = 900 - COUNTER
    inset = half + FACE
    body("plinth", inset + 50, (0, PLINTH), shell())
    body("carcass", inset, (PLINTH, top - TOP_RAIL), white())
    body("rail", inset + RAIL_DEPTH, (top - TOP_RAIL, top), oak())
    slab("counter", [(-half, -half), (half, -half), (half, half), (-half, half)], COUNTER, (0, 0, top), stone(), radius=0)


# --- Wall cupboards --------------------------------------------------------------------------

WALL = dict(category="Kitchen", mount="wall")
UNDER = 18


def wall_cupboard(width, depth, z, count):
    """White doors over an oak bottom board, with a finger gap between them. Backs on to y = 0."""
    low, high = z
    grip = low + UNDER + 16
    cell("bottom", (-width / 2, width / 2), (-depth, 0), (low, low + UNDER), oak(), radius=1.5)
    cell("recess", (-width / 2, width / 2), (-depth + 40, 0), (low + UNDER, grip + 8), shell(), radius=0)
    cell("carcass", (-width / 2, width / 2), (-depth + DOOR + 1, 0), (grip + 8, high), shell(), radius=1)
    step = width / count
    for i in range(count):
        left = -width / 2 + i * step
        front(f"door{i}", (left, left + step), (grip, high + GAP / 2), face=-depth)


@furniture(id="kitchen-wall-600", name="Wall cupboard, 600", size=(600, 350, 700), fits=["kitchen-wall"], note="Two doors over an oak bottom.", **WALL)
@furniture(id="kitchen-wall-800", name="Wall cupboard, 800", size=(800, 350, 700), fits=["kitchen-wall"], note="Two doors over an oak bottom.", **WALL)
@furniture(id="kitchen-wall-400", name="Wall cupboard, 400", size=(400, 350, 700), fits=["kitchen-wall"], note="One door over an oak bottom.", **WALL)
def wall_unit(item):
    w, d, h = item.size
    wall_cupboard(w, d, (0, h), 1 if w < 500 else 2)


def cup(name, at, material, radius=38, height=78, handle=None):
    """A mug standing on `at`. `handle` is the direction of its ear in degrees."""
    x, y, z = at
    wall = 3
    profile = [(0, 0), (radius * 0.72, 0), (radius * 0.86, 4), (radius, height * 0.4), (radius, height - 1), (radius - wall / 2, height), (radius - wall, height - 1), (radius - wall, height * 0.4), (radius * 0.75, 8), (0, 6)]
    lathe(name, profile, at, material, sides=28)
    if handle is not None:
        c, s = math.cos(math.radians(handle)), math.sin(math.radians(handle))
        path = [(radius - 2, 0.78), (radius + 22, 0.74), (radius + 22, 0.3), (radius - 3, 0.26)]
        pipe(f"{name}-ear", [(x + r * c, y + r * s, z + f * height) for r, f in path], 4, material, corner=16, sides=8)


def bowl(name, at, material, radius=75, height=60):
    r, h = radius, height
    profile = [(0, 0), (r * 0.42, 0), (r * 0.44, 6), (r * 0.72, h * 0.3), (r * 0.93, h * 0.68), (r, h - 1), (r - 2, h), (r - 4, h - 1), (r * 0.88, h * 0.68), (r * 0.66, h * 0.32), (r * 0.3, 10), (0, 9)]
    lathe(name, profile, at, material, sides=36)


def jar(name, at, material, lid, radius=45, height=120):
    lathe(name, [(0, 0), (radius - 4, 0), (radius, 4), (radius, height - 6), (radius - 5, height), (0, height)], at, material, sides=32)
    cylinder(f"{name}-lid", radius - 2, 16, (at[0], at[1], at[2] + height), lid, edge=3, sides=32)


@furniture(
    id="kitchen-wall-open-600",
    name="Open wall shelves, 600",
    size=(600, 300, 700),
    fits=["kitchen-wall"],
    note="Light oak shelves, dressed with crockery.",
    **WALL,
)
def wall_open(item):
    w, d, h = item.size
    wood, board = oak(), 20
    white_ware, stoneware = slot("crockery", "ceramic-white"), slot("stoneware", "ceramic-stone")
    half = w / 2
    for s in (-1, 1):
        x = sorted((s * half, s * (half - board)))
        cell(f"side{s}", x, (-d, 0), (0, h), wood, grain="z")
    inside = (-half + board, half - board)
    cell("back", inside, (-10, 0), (2, h - 2), wood, radius=0, grain="x")
    shelves = [0, 235, 460, h - board]
    for i, z in enumerate(shelves):
        # The shelves sit a little behind the sides, so the joints read as joints.
        cell(f"shelf{i}", inside, (-d + (0 if i in (0, 3) else 8), -9), (z, z + board), wood)
    low, mid, high = (z + board for z in shelves[:3])

    jar("jar0", (-205, -140, low), stoneware, wood, radius=52, height=150)
    jar("jar1", (-90, -150, low), white_ware, wood, radius=46, height=112)
    for i in range(5):
        lathe(f"plate{i}", [(0, 0), (62, 0), (108, 12), (110, 14), (106, 15), (62, 5), (0, 4)], (130, -150, low + i * 9), white_ware, sides=40)
    bowl("bowl0", (130, -150, low + 52), stoneware, radius=72, height=52)

    for i in range(3):
        bowl(f"bowl{i + 1}", (-170, -145, mid + i * 21), white_ware if i % 2 == 0 else stoneware, radius=84, height=62)
    for i, x in enumerate((20, 118, 214)):
        cup(f"cup{i}", (x, -150 - 10 * (i % 2), mid), (white_ware, stoneware, white_ware)[i], handle=-35)

    lathe("vase", [(0, 0), (34, 0), (52, 24), (56, 62), (40, 104), (18, 122), (17, 142), (21, 148), (18, 148), (13, 140), (0, 138)], (-195, -145, high), white_ware, sides=40)
    for i in range(2):
        for x in (60, 158):
            cup(f"high{i}{x}", (x, -150, high + i * 62), stoneware if x == 60 else white_ware, radius=40, height=66)


@furniture(
    id="kitchen-hood-600",
    name="Extractor cupboard, 600",
    size=(600, 450, 700),
    fits=["kitchen-hood", "kitchen-wall"],
    note="Slim pull-out extractor, shown open, under a two-door cupboard.",
    **WALL,
)
def hood_unit(item):
    w, d, h = item.size
    metal, dark = steel(), slot("filter", "plastic-dark")
    visor, body = 44, 350
    wall_cupboard(w, body, (visor, h), 2)
    half = w / 2
    cell("hood-frame", (-half + 1, half - 1), (-d + 20, 0), (6, visor - 2), metal, radius=1.5)
    cell("hood-front", (-half, half), (-d, -d + 22), (0, visor + 14), oak(), radius=2)
    for i, x in enumerate((-140, 140)):
        cell(f"filter{i}", (x - 125, x + 125), (-d + 60, -70), (3, 8), dark, radius=1)
        for j in range(9):
            y = -d + 78 + j * 36
            cell(f"mesh{i}{j}", (x - 112, x + 112), (y, y + 16), (1.5, 6), metal, radius=0.5)
    for x in (-60, -30, 0):
        cylinder(f"button{x}", 6, 4, (x + 30, -d + 40, visor - 3), dark, edge=1, sides=16)


@furniture(
    id="kitchen-tall-600",
    name="Tall larder with microwave",
    category="Kitchen",
    size=(600, 600, 2200),
    fits=["kitchen-tall"],
    note="Oak niche for a microwave, with drawers below and a cupboard above.",
)
def tall_unit(item):
    w, d, h = item.size
    face, half, board = -d / 2, w / 2, 18
    niche = (880, 1330)
    wood, metal, glass = oak(), steel(), black_glass()
    # Fronts stand level with the counter edge, so a row can end against the side.
    inner = face + DOOR + 1
    cell("plinth", (-half, half), (face + 50, BACK), (0, PLINTH), shell(), radius=0)
    cell("lower", (-half, half), (inner, BACK), (PLINTH, niche[0]), shell(), radius=1)
    cell("upper", (-half, half), (inner, BACK), (niche[1], h), shell(), radius=1)
    cell("niche-back", (-half + 1, half - 1), (120, BACK - 1), niche, shell(), radius=0)

    mid = (PLINTH + niche[0]) / 2 + 40
    for i, z in enumerate(((PLINTH, mid), (mid, niche[0] - 12))):
        front(f"drawer{i}", (-half, half), z, face)
    for i in (0, 1):
        front(f"door{i}", (-half + i * half, i * half), (niche[1] + 12, h + GAP / 2), face)

    # The oak box runs out to the fronts between white sides, with a finger gap above and below it.
    for s in (-1, 1):
        cell(f"side{s}", sorted((s * half, s * (half - board))), (inner, 121), niche, shell(), radius=0)
        cell(f"edge{s}", sorted((s * half, s * (half - board))), (face, inner), niche, wood, grain="z")
        cell(f"niche-side{s}", sorted((s * (half - board), s * (half - 2 * board))), (face, 121), niche, wood, grain="z")
    inside = (-half + 2 * board, half - 2 * board)
    cell("niche-floor", inside, (face, 121), (niche[0], niche[0] + board), wood)
    cell("niche-top", inside, (face, 121), (niche[1] - board, niche[1]), wood)
    cell("niche-lining", inside, (112, 121), (niche[0] + board, niche[1] - board), wood, radius=0, grain="x")

    # Microwave
    z0 = niche[0] + board
    y = -215
    for x in (-200, 200):
        for fy in (-170, 70):
            cylinder(f"foot{x}{fy}", 12, 9, (x, fy, z0), glass, edge=1, sides=16)
    mw, mh = 490, 280
    cell("microwave", (-mw / 2, mw / 2), (y + 16, 105), (z0 + 8, z0 + mh), metal, radius=4)
    panel = mw / 2 - 118
    cell("microwave-door", (-mw / 2, panel - 1), (y, y + 15), (z0 + 8, z0 + mh), metal, radius=3)
    cell("microwave-window", (-mw / 2 + 26, panel - 44), (y - 1.5, y + 4), (z0 + 42, z0 + mh - 34), glass, radius=1)
    cell("microwave-panel", (panel + 1, mw / 2), (y, y + 15), (z0 + 8, z0 + mh), glass, radius=3)
    pipe("microwave-handle", [(panel - 20, y + 4, z0 + 50), (panel - 20, y - 26, z0 + 50), (panel - 20, y - 26, z0 + mh - 42), (panel - 20, y + 4, z0 + mh - 42)], 5, metal, corner=12, sides=10)
    for i, (z, r) in enumerate(((190, 20), (110, 20))):
        cylinder(f"microwave-dial{i}", r, 14, (panel + 60, y - 4, z0 + z - 7), metal, rot=(90, 0, 0), sides=28)


@furniture(
    id="kitchen-island-oak",
    name="Kitchen island, oak slats",
    category="Kitchen",
    size=(1200, 600, 900),
    fits=["kitchen-island"],
    surface=900,
    note="Drawers and doors on the working side, oak slats on the other.",
)
def island(item):
    w, d, h = item.size
    lip, end = 12, 20
    wood = oak()
    face, back = -d / 2 + lip, d / 2 - lip
    body = w - 2 * (lip + end)
    slat = 14
    drawers(body / 3, x=-body / 3, face=face, back=back - slat)
    doors(body * 2 / 3, x=body / 6, face=face, back=back - slat)
    top = h - COUNTER
    for s in (-1, 1):
        x = sorted((s * (body / 2), s * (body / 2 + end)))
        cell(f"end{s}", x, (face, back), (0, top), wood, grain="z")
    count = 32
    pitch = body / count
    for i in range(count):
        x = -body / 2 + (i + 0.5) * pitch
        box(f"slat{i}", (pitch - 12, slat, top - 4), (x, back - slat / 2, 2), wood, radius=2, segments=1)
    slab("counter", rounded_rect(w, d, 6, 4), COUNTER, (0, 0, top), stone(), radius=3)


@furniture(
    id="counter-kettle-set",
    name="Kettle and utensils",
    category="Decor",
    size=(450, 300, 260),
    fits=["decor"],
    note="Stands on a counter: a kettle and a utensil jar on a chopping board.",
)
def kettle_set(item):
    w, d, h = item.size
    wood, body = slot("wood", "oak-light"), slot("kettle", "metal-white")
    clay, metal = slot("jar", "ceramic-stone"), slot("metal", "metal-brushed")
    board = 18
    plank = slab("board", rounded_rect(w, d, 26, 8), board, (0, 0, 0), wood, radius=4)
    cut(plank, cylinder("hole", 14, 60, (w / 2 - 34, -d / 2 + 34, -20), wood, edge=0, sides=24))

    # Kettle
    kx, ky, z = -78, 20, board
    lathe("kettle-base", [(0, 0), (78, 0), (80, 3), (80, 12), (76, 16), (0, 16)], (kx, ky, z), metal, sides=48)
    z += 16
    lathe(
        "kettle",
        [(0, 0), (76, 0), (80, 4), (80, 14), (74, 60), (62, 110), (54, 134), (50, 139), (46, 141), (0, 141)],
        (kx, ky, z),
        body,
        sides=48,
    )
    lathe("kettle-lid", [(47, 141), (45, 145), (20, 149), (0, 150)], (kx, ky, z), body, sides=40)
    lathe("kettle-knob", [(0, 148), (7, 148), (7, 156), (12, 160), (13, 166), (10, 170), (0, 171)], (kx, ky, z), wood, sides=24)
    tube(
        "spout",
        [(kx - 66, ky, z + 34), (kx - 92, ky, z + 52), (kx - 100, ky, z + 96), (kx - 112, ky, z + 132), (kx - 138, ky, z + 140)],
        9,
        body,
        radii=[13, 11, 8, 6.5, 6],
        sides=16,
    )
    pipe("kettle-arm", [(kx + 50, ky, z + 122), (kx + 112, ky, z + 122), (kx + 112, ky, z + 108)], 5, metal, corner=12, sides=10)
    tube("kettle-handle", [(kx + 112, ky, z + 116), (kx + 113, ky, z + 80), (kx + 104, ky, z + 34)], 9, wood, radii=[9, 10, 7], sides=14)

    # Utensil jar
    jx, jy = 150, 45
    lathe("jar", [(0, 0), (44, 0), (50, 6), (52, 60), (49, 122), (47, 125), (44, 122), (46, 60), (43, 10), (0, 9)], (jx, jy, board), clay, sides=40)
    floor = board + 10
    tools = ((-16, 10, -20, 14, 238), (14, 16, 18, 24, 224), (10, -14, 26, -18, 232), (-12, -14, -28, -22, 206))
    for i, (x0, y0, x1, y1, top) in enumerate(tools):
        foot, tip = (jx + x0, jy + y0, floor), (jx + x1, jy + y1, top - 24)
        pipe(f"tool{i}", [foot, tip], 5, metal if i == 3 else wood, sides=10)
        if i == 0:
            spoon = [(0, -27), (11, -18), (17, 0), (15, 16), (8, 25), (0, 27)]
        elif i == 1:
            spoon = [(0, -26), (14, -20), (19, 22), (0, 24)]
        else:
            spoon = [(0, -22), (10, -14), (14, 4), (10, 18), (0, 22)]
        outline = spoon + [(-x, y) for x, y in reversed(spoon[1:-1])]
        slab(f"head{i}", outline, 6, (tip[0], tip[1], tip[2] + 4), metal if i == 3 else wood, radius=2.5, grain="y", rot=(90, 0, 25 * (i - 1)))
    cup("cup", (40, -85, board), clay, radius=36, height=62)
    # The tallest tool sets the height of the set.
    pipe("whisk", [(jx, jy, floor), (jx + 4, jy + 6, h - 6)], 4, wood, sides=10)
    lathe("whisk-end", [(0, -8), (6, -4), (7, 0), (5, 5), (0, 6)], (jx + 4, jy + 6, h - 6), wood, sides=16)


# --- Bar -------------------------------------------------------------------------------------


def _reeded(points, pitch=22, depth=8, steps=4):
    """Half-round reeds along an open outline of (x, y) points, swelling to the right of its direction."""
    lengths = [0.0]
    for a, b in zip(points, points[1:]):
        lengths.append(lengths[-1] + math.dist(a, b))
    count = round(lengths[-1] / pitch)

    def along(run):
        i = max(k for k in range(len(points) - 1) if lengths[k] <= run + 1e-6)
        a, b = points[i], points[i + 1]
        t = (run - lengths[i]) / (lengths[i + 1] - lengths[i])
        dx, dy = (b[0] - a[0]) / math.dist(a, b), (b[1] - a[1]) / math.dist(a, b)
        return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, dy, -dx

    line = []
    for i in range(count):
        for k in range(steps + 1):
            t = math.pi * k / steps
            x, y, nx, ny = along(min(lengths[-1], lengths[-1] * (i + 0.5 - 0.46 * math.cos(t)) / count))
            out = depth * (0.2 + 0.8 * math.sin(t) ** 0.8)
            line.append((x + nx * out, y + ny * out))
    return line


@furniture(
    id="kitchen-bar-curved",
    name="Curved bar island, reeded",
    category="Kitchen",
    size=(1500, 700, 900),
    fits=["kitchen-island"],
    surface=900,
    note="Seen from the seats, its right end stands against a wall. Room for knees under a 250 mm overhang, cupboards on the working side.",
)
def bar_curved(item):
    w, d, h = item.size
    wood, thick = slot("reeds", "oak-light"), 40
    top, foot = h - thick, 80
    left, turn = -w / 2, w / 2 - d / 2

    def arc(x, y, r, steps):
        """A half circle from the seating side round to the working side."""
        return [(x + r * math.sin(a), y - r * math.cos(a)) for a in (math.pi * i / steps for i in range(steps + 1))]

    # The body sits towards the working side, which leaves the overhang on the other.
    cx, cy, r = turn + 50, 108, 208
    face = cy + r - 10
    outline = [(left, cy - r), *arc(cx, cy, r, 40)]
    loft("reeds", [[*[(x, y, z) for x, y in [(left, cy - r), *_reeded(outline), (cx, face), (left, face)]]] for z in (foot, top)], wood, angle=50, grain="z")
    slab("plinth", [(left, cy - r + 46), *arc(cx, cy, r - 46, 24), (left, cy + r - 46)], foot, (0, 0, 0), slot("plinth", "metal-black"), radius=0)

    span = (cx - left) / 3
    for i in range(3):
        x = left + i * span
        cell(f"door{i}", (x + GAP / 2, x + span - GAP / 2), (face + 1, face + 1 + DOOR), (foot, top - TOP_RAIL), slot("fronts", "oak-light"), grain="z")
    slab("counter", [(left, -d / 2), *arc(turn, 0, d / 2, 56), (left, d / 2)], thick, (0, 0, top), stone(), radius=5)
    # Drawn with the round end on the right, then turned over: seen from the seats, the wall is on the right.
    for obj in bpy.context.scene.objects:
        obj.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
        obj.data.flip_normals()


@furniture(
    id="light-strip-1200",
    name="Light strip for under cupboards, 1.2 m",
    category="Lighting",
    size=(1200, 24, 14),
    fits=["light-strip"],
    mount="wall",
    light=(0, -130, -30),
    note="Hang it right under a wall cupboard. The app lights it from its middle.",
)
def light_strip(item):
    w, d, h = item.size
    cell("channel", (-w / 2, w / 2), (-d, 0), (5, h), slot("channel", "metal-white"), radius=1)
    cell("strip", (-w / 2 + 4, w / 2 - 4), (-d + 3, -3), (0, 6), slot("bulb", "paper"), radius=1.5)


@furniture(
    id="backsplash-slab-1800",
    name="Stone slab backsplash, 1.8 m",
    category="Kitchen",
    size=(1800, 5, 585),
    fits=["backsplash"],
    mount="wall",
    note="One thin sintered stone sheet with no grout. Hang it at 900 mm, from the worktop to a light strip under the wall cupboards.",
)
def backsplash_slab(item):
    w, d, h = item.size
    cell("slab", (-w / 2, w / 2), (-d, 0), (0, h), slot("slab", "marble"), radius=1)
