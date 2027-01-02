"""Coffee and side tables, TVs and their consoles, storage and rugs for the living room and entry."""

import math
import random

import bmesh
from mathutils import Vector, noise

from kit import _object, box, furniture, lathe, mirrored, mm, place, rounded_rect, slab, slot, smooth, tube, uv

from furniture._forms import fit, reeds, rim, rod, skin

GAP = 3  # Between neighbouring doors and drawers, in mm.


# --- Tables ----------------------------------------------------------------------------------


def _soft_disc(name, radius, thickness, z, material, dish=0):
    """A round top with a fully rounded edge, its grain running across. `dish` hollows the middle."""
    half = thickness / 2
    edge = []
    for i in range(9):
        t = math.pi * (i / 8 - 0.5)
        edge.append((radius - half * 0.9 * (1 - math.cos(t)), half + half * math.sin(t)))
    # The extra rings keep the edge's shading off the flat faces.
    flat = radius - half * 2.2
    profile = [(0, 0), (flat, 0), *edge, (flat, thickness - dish), (0, thickness - dish)]
    return uv(lathe(name, profile, (0, 0, z), material, sides=96), "x")


def _staves(obj, widths, seed, cuts=None):
    """Cut a top into the boards it is glued up from, across Y, each with its own stretch of grain along X.

    `cuts` says how far up the oak picture each board comes from, so that neighbours can differ in tone.
    """
    rng = random.Random(seed)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    low = min(v.co.y for v in bm.verts)
    share = (max(v.co.y for v in bm.verts) - low) / sum(widths)
    joints = [low]
    for wide in widths:
        joints.append(joints[-1] + wide * share)
    for y in joints[1:-1]:
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, y, 0), plane_no=(0, 1, 0))
    layer = bm.loops.layers.uv.active
    offsets = [(rng.random(), rng.random(), rng.choice((-1, 1)), rng.choice((-1, 1))) for _ in widths]
    if cuts:
        middles = [(a + b) / 2 for a, b in zip(joints, joints[1:])]
        offsets = [(du, v - sv * y, su, sv) for (du, _, su, sv), v, y in zip(offsets, cuts, middles)]
    bm.normal_update()
    for face in bm.faces:
        at = face.calc_center_median().y
        board = min(sum(at > y for y in joints[1:-1]), len(widths) - 1)
        du, dv, su, sv = offsets[board]
        # The rim of a round top runs through side grain and end grain, and both keep the board's lines.
        for loop in face.loops:
            x, y, z = loop.vert.co
            if abs(face.normal.x) > 0.5:
                # End grain is close and nearly even. A long stretch of face grain squeezed onto it showed as stripes.
                loop[layer].uv = (y * 0.3 + du, sv * (y * 0.25 + z * 0.5) + dv)
            elif abs(face.normal.z) < 0.6:
                # The cut runs almost along the grain here. Following the board exactly drew contour lines like a map.
                loop[layer].uv = (su * x + du, sv * (at * 0.85 + y * 0.15 + z * 0.8) + dv)
            else:
                loop[layer].uv = (su * x + du, sv * (y + z * 0.8) + dv)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def uv_round(obj, radius):
    """Wrap the grain round an upright turned leg instead of projecting it from four sides."""
    mesh = obj.data
    layer = mesh.uv_layers.active
    for poly in mesh.polygons:
        turns = [math.atan2(mesh.vertices[mesh.loops[i].vertex_index].co.y, mesh.vertices[mesh.loops[i].vertex_index].co.x) for i in poly.loop_indices]
        for i, turn in zip(poly.loop_indices, turns):
            if turn - turns[0] > math.pi:
                turn -= 2 * math.pi
            elif turns[0] - turn > math.pi:
                turn += 2 * math.pi
            if abs(poly.normal.z) < 0.7:
                layer.data[i].uv = (mesh.vertices[mesh.loops[i].vertex_index].co.z, mm(radius) * turn)
    return obj


@furniture(
    id="coffee-oak-round",
    name="Round oak coffee table",
    category="Tables",
    size=(800, 800, 350),
    fits=["coffee-table"],
    surface=350,
)
def coffee_oak_round(item):
    w, _, h = item.size
    top, legs = slot("top", "oak-light"), slot("legs", "oak-light")
    thick, r = 40, w / 2
    # Soft on top, then cut back underneath, so a thick top has a light edge.
    edge = [(r - 74, 0), (r - 70, 0.6), (r - 9, 19), (r - 3.5, 22), (r - 0.8, 25.5), (r, 29), (r - 0.6, 33), (r - 2.6, 36.6), (r - 6, 39), (r - 11, thick)]
    disc = lathe("top", [(0, 0), *edge, (r - 60, thick), (0, thick)], (0, 0, h - thick), top, sides=144)
    _staves(disc, [96, 118, 104, 125, 99, 112, 121], seed=3, cuts=[0.3125, 0.1875, 0.6875, 0.9375, 0.4375, 0.5625, 0.0625])
    for i in range(3):
        a = math.radians(90 + 120 * i)
        at = (226 * math.cos(a), 226 * math.sin(a))
        rl, tall = 56, h - thick
        # A fine shadow gap under the top, and a felt pad under the foot.
        profile = [(0, 2), (rl - 13, 2), (rl - 6, 3.6), (rl - 1.8, 7.5), (rl, 13), (rl + 1, tall * 0.5), (rl, tall - 5), (rl - 1, tall - 3.2), (rl - 4, tall - 3), (rl - 4, tall + 2), (0, tall + 2)]
        leg = lathe(f"leg{i}", profile, (0, 0, 0), legs, sides=72)
        lathe(f"pad{i}", [(0, 0), (rl - 14, 0), (rl - 14, 2.4)], (*at, 0), legs, sides=40)
        uv_round(leg, rl)
        place(leg, (*at, 0), (0, 0, 40 + 130 * i))


@furniture(
    id="coffee-plaster-pebble",
    name="Pebble coffee table, plaster",
    category="Tables",
    size=(1000, 650, 320),
    fits=["coffee-table"],
    surface=318,
)
def coffee_plaster_pebble(item):
    w, d, h = item.size
    body = slot("body", "plaster")
    sides = 80

    def outline(lumps):
        points = []
        for i in range(sides):
            a = 2 * math.pi * i / sides
            r = 1 + lumps * (0.075 * math.cos(2 * a + 0.9) + 0.05 * math.cos(3 * a - 0.7))
            points.append((r * math.cos(a), r * math.sin(a)))
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        spans = (max(xs) - min(xs), max(ys) - min(ys))
        middle = ((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2)
        return [((x - middle[0]) * w / spans[0], (y - middle[1]) * d / spans[1]) for x, y in points]

    top, foot = outline(1), outline(-0.5)
    # (size against the top, height, how much of the top's outline shows through)
    profile = [
        (0.56, 0, 0), (0.595, 3, 0), (0.61, 12, 0), (0.60, 50, 0.1), (0.585, 100, 0.2), (0.60, 145, 0.4),
        (0.66, 180, 0.6), (0.78, 208, 0.85), (0.90, 226, 1), (0.965, 240, 1), (0.993, 256, 1), (1, 274, 1),
        (0.994, 292, 1), (0.975, 307, 1), (0.945, 316, 1), (0.90, 320, 1), (0.80, 319, 1), (0.5, 316, 1), (0.2, 315, 1),
    ]  # fmt: skip
    rings = []
    for size, z, mix in profile:
        rings.append([((f[0] + (t[0] - f[0]) * mix) * size, (f[1] + (t[1] - f[1]) * mix) * size, z) for t, f in zip(top, foot)])
    skin("body", rings, body, angle=70)
    fit(item)


@furniture(
    id="coffee-oak-shelf",
    name="Oak coffee table with shelf",
    category="Tables",
    size=(1100, 600, 380),
    fits=["coffee-table"],
    surface=380,
)
def coffee_oak_shelf(item):
    w, d, h = item.size
    top, frame, shelf = slot("top", "oak-light"), slot("frame", "oak-light"), slot("shelf", "oak-light")
    thick, leg = 24, 42
    slab("top", rounded_rect(w, d, 28, 8), thick, (0, 0, h - thick), top, radius=7)
    x, y = w / 2 - 46, d / 2 - 46
    for sx in (-1, 1):
        for sy in (-1, 1):
            slab(f"leg{sx}{sy}", rounded_rect(leg, leg, 13, 5), h - thick, (sx * x, sy * y, 0), frame, radius=3, grain="z")
        box(f"end{sx}", (22, 2 * y - leg, 52), (sx * x, 0, h - thick - 52), frame, radius=3)
        box(f"rung{sx}", (24, 2 * y - leg, 30), (sx * x, 0, 92), frame, radius=5)
    for sy in (-1, 1):
        box(f"apron{sy}", (2 * x - leg, 22, 52), (0, sy * y, h - thick - 52), frame, radius=3)
    count = 8
    pitch = (2 * y - leg + 8) / count
    for i in range(count):
        at = (0, (i - (count - 1) / 2) * pitch, 122)
        box(f"slat{i}", (2 * x + 20, pitch - 9, 16), at, shelf, radius=4, segments=2)


@furniture(
    id="side-oak-stool",
    name="Turned oak side table",
    category="Tables",
    size=(380, 380, 450),
    fits=["side-table", "bedside-table"],
    surface=448,
)
def side_oak_stool(item):
    w, _, h = item.size
    top, base = slot("top", "oak-light"), slot("base", "oak-light")
    _soft_disc("top", w / 2, 30, h - 30, top, dish=2)
    profile = [
        (0, 0), (118, 0), (131, 3), (138, 10), (140, 20), (137, 32), (126, 54), (110, 84), (96, 118), (86, 156),
        (81, 196), (80.5, 206), (76, 208), (76, 213), (80, 215), (80, 225), (75.5, 227), (75.5, 232), (80, 234),
        (82, 264), (89, 304), (101, 342), (117, 376), (135, 402), (152, h - 29), (0, h - 29),
    ]  # fmt: skip
    lathe("base", profile, (0, 0, 0), base, sides=64)


# --- TVs and consoles ------------------------------------------------------------------------


def _carcass(size, z, thick, material, back=None, set_back=0):
    """An open-fronted cabinet: top, bottom, sides and a thin back panel."""
    w, d, h = size
    box("top", (w, d, thick), (0, 0, z + h - thick), material, radius=3)
    box("bottom", (w, d, thick), (0, 0, z), material, radius=3)
    mirrored(lambda s: box(f"side{s}", (thick, d, h - 2 * thick), (s * (w - thick) / 2, 0, z + thick), material, 1.5))
    box("back", (w - 2 * thick, 8, h - 2 * thick), (0, d / 2 - 10 - set_back, z + thick), back or material, radius=0)


@furniture(
    id="tv-oak-slatted",
    name="Slatted oak TV console",
    category="TV",
    size=(1800, 400, 450),
    fits=["tv-console"],
    surface=450,
    note="Three sliding doors on two tracks. A remote works through the slats.",
)
def tv_oak_slatted(item):
    w, d, h = item.size
    frame, slats = slot("frame", "oak-light"), slot("doors", "oak-light")
    backing, legs = slot("backing", "linen-white"), slot("legs", "oak-light")
    foot, thick = 95, 22
    _carcass((w, d, h - foot), foot, thick, frame)
    inner_w, inner_h = w - 2 * thick, h - foot - 2 * thick
    z = foot + thick
    door_w = (inner_w + 2 * 26) / 3

    for i in (-1, 0, 1):
        # The middle door runs on the rear track, behind the other two.
        x, y = i * (inner_w - door_w) / 2, -d / 2 + (36 if i == 0 else 14)
        box(f"panel{i}", (door_w - 6, 4, inner_h - 10), (x, y + 13, z + 5), backing, radius=0)
        for end in (-1, 1):
            box(f"stile{i}{end}", (26, 18, inner_h - 6), (x + end * (door_w - 26) / 2, y + 7, z + 3), slats, 2, segments=2)
        for low in (z + 3, z + inner_h - 3 - 22):
            box(f"rail{i}{low}", (door_w - 52, 16, 22), (x, y + 8, low), slats, radius=2, segments=2)
        count = 24
        pitch = (door_w - 52) / count
        for k in range(count):
            at = (x + (k - (count - 1) / 2) * pitch, y + 4, z + 24)
            box(f"slat{i}-{k}", (13, 10, inner_h - 48), at, slats, radius=2.5, segments=1)
    for s in (-1, 1):
        box(f"divider{s}", (18, d - 90, inner_h), (s * inner_w / 6, 30, z), frame, radius=0)
        for y in (-1, 1):
            rod(f"leg{s}{y}", (s * (w / 2 - 118), y * (d / 2 - 58), 0), (s * (w / 2 - 130), y * (d / 2 - 70), foot + 2), legs, 13, 21)
        box(f"bearer{s}", (52, d - 80, 16), (s * (w / 2 - 130), 0, foot - 16), legs, radius=4)


furniture(
    id="tv-oak-slatted-1600",
    name="Slatted oak TV console, short",
    category="TV",
    size=(1600, 400, 450),
    fits=["tv-console"],
    surface=450,
)(tv_oak_slatted)


@furniture(
    id="tv-white-oak-top",
    name="White TV console, oak top",
    category="TV",
    size=(2000, 350, 400),
    fits=["tv-console"],
    surface=400,
)
def tv_white_oak_top(item):
    w, d, h = item.size
    top, body = slot("top", "oak-light"), slot("body", "lacquer-white")
    fronts, niche = slot("fronts", "lacquer-white"), slot("niche", "oak-light")
    thick, foot, board = 26, 55, 18
    tall = h - thick - foot
    box("top", (w, d, thick), (0, 0, h - thick), top, radius=4)
    box("plinth", (w - 120, d - 90, foot), (0, 10, 0), body, radius=2)
    box("floor", (w - 12, d - 8, board), (0, 2, foot), body, radius=1.5)
    box("back", (w - 40, 8, tall), (0, d / 2 - 10, foot), body, radius=0)
    open_w = 620
    mirrored(lambda s: box(f"side{s}", (board, d - 8, tall), (s * (w - 12 - board) / 2, 2, foot), body, radius=1.5))
    mirrored(lambda s: box(f"divider{s}", (board, d - 8, tall), (s * (open_w + board) / 2, 2, foot), body, radius=1.5))

    # An oak lining makes the open middle read as a separate box.
    deep = d - 40
    box("lining-back", (open_w, 6, tall - board), (0, d / 2 - 18, foot + board), niche, radius=0)
    box("lining-floor", (open_w, deep, 8), (0, -8, foot + board), niche, radius=1)
    mirrored(lambda s: box(f"lining{s}", (8, deep, tall - board), (s * (open_w - 8) / 2, -8, foot + board), niche, radius=1))
    box("shelf", (open_w - 16, deep - 30, 16), (0, 10, foot + board + 150), niche, radius=2)

    # Drawers stop short of the top and of each other, leaving a lip to pull on.
    bay = (w - 12 - open_w) / 2 - 2 * board
    pull, face = 16, (tall - 2 * 16 - 4) / 2
    for s in (-1, 1):
        x = s * (open_w / 2 + board + bay / 2)
        for k in range(2):
            z = foot + 4 + k * (face + pull)
            box(f"drawer{s}{k}", (bay + 2 * board - 2 * GAP, 19, face), (x, -d / 2 + 11.5, z), fronts, radius=2.5)
            box(f"lip{s}{k}", (bay, 6, pull + 12), (x, -d / 2 + 30, z + face - 6), body, radius=0)


furniture(
    id="tv-white-oak-top-1600",
    name="White TV console, oak top, short",
    category="TV",
    size=(1600, 350, 400),
    fits=["tv-console"],
    surface=400,
)(tv_white_oak_top)


@furniture(
    id="tv-floating-1300",
    name="Floating TV console, round ends",
    category="TV",
    size=(1300, 380, 300),
    fits=["tv-console"],
    mount="wall",
    surface=300,
    light=(0, -110, -40),
    note="Hangs clear of the floor, with a light strip underneath that washes the wall.",
)
def tv_floating(item):
    w, d, h = item.size
    wood, board, curve, lift = slot("body", "oak-light"), 22, 150, 10

    def outline(inset=0):
        """Square against the wall, round at the front."""
        r, x, y = curve - inset, w / 2 - inset, -d + inset
        turns = [math.pi / 2 * i / 12 for i in range(13)]
        left = [(-x + r - r * math.cos(a), y + r - r * math.sin(a)) for a in turns]
        return [(-x, 0), *left, *[(-px, py) for px, py in reversed(left)], (x, 0)]

    slab("bottom", outline(), board, (0, 0, lift), wood, radius=3)
    slab("top", outline(), board, (0, 0, h - board), wood, radius=3)
    tall = h - lift - 2 * board
    slab("ends", outline(6), tall, (0, 0, lift + board), slot("ends", "oak-light"), radius=0, grain="x")
    # Doors stop short of the top, which leaves a groove to pull on.
    span, groove = (w - 2 * curve) / 3, 16
    box("groove", (w - 2 * curve, 4, groove), (0, -d + 5, h - board - groove), slot("groove", "metal-black"), radius=0)
    for i in (-1, 0, 1):
        box(f"door{i}", (span - GAP, 18, tall - groove - 2), (i * span, -d + 12, lift + board + 1), slot("doors", "oak-light"), radius=1.5, grain="x")
    box("strip", (w - 240, 16, lift + 2), (0, -46, 0), slot("bulb", "paper"), radius=2)


def _tv(item):
    """A flat TV on two slim feet, with the electronics in a shallow box low on the back."""
    w, d, h = item.size
    frame, back, screen = slot("frame", "metal-black"), slot("back", "plastic-dark"), slot("screen", "screen")
    lift = 62
    tall = h - lift
    box("frame", (w, 16, tall), (0, 0, lift), frame, radius=2.5)
    box("screen", (w - 9, 1.2, tall - 17), (0, -8, lift + 12.5), screen, radius=0)
    box("housing", (w * 0.8, 34, tall * 0.62), (0, 20, lift + 24), back, radius=12)
    for i in range(9):
        box(f"vent{i}", (w * 0.42, 2, 3), (0, 37, lift + tall * 0.62 - 26 - i * 9), frame, radius=0)
    for x in (-150, 150):
        for z in (90, 290):
            rod(f"mount{x}{z}", (x, 34, lift + z), (x, 38, lift + z), frame, 7, sides=12, edge=1)
    box("ports", (150, 2, 46), (w * 0.27, 37, lift + 80), frame, radius=0)
    for s in (-1, 1):
        x = s * w * 0.36
        reach = d / 2 - 5
        tube(f"foot{s}", [(x, -reach, 5), (x, -14, lift - 12), (x, 0, lift + 4), (x, 14, lift - 12), (x, reach, 5)], 5, frame, sides=12)
        for y in (-1, 1):
            rod(f"pad{s}{y}", (x, y * (reach - 3), 0), (x, y * (reach - 3), 5), frame, 8, sides=16, edge=1)
    fit(item)


furniture(id="tv-55", name="55 inch TV", category="TV", size=(1230, 250, 770), fits=["tv"])(_tv)
furniture(id="tv-65", name="65 inch TV", category="TV", size=(1450, 280, 890), fits=["tv"])(_tv)


# --- Storage ---------------------------------------------------------------------------------


def _scooped(name, width, height, at, material, thick=19, scoop=(92, 22), grain="x"):
    """A door or drawer front with a finger scoop cut in its top edge. `at` is the bottom of its face."""
    half, deep = scoop[0] / 2, scoop[1]
    outline = [(-width / 2, 0), (width / 2, 0), (width / 2, height)]
    for i in range(13):
        t = i / 12
        # A flat-bottomed scoop with soft shoulders.
        outline.append((half * (1 - 2 * t), height - deep * math.sin(math.pi * t) ** 0.55))
    outline.append((-width / 2, height))
    return slab(name, outline, thick, (at[0], at[1] + thick, at[2]), material, radius=2, grain=grain, rot=(90, 0, 0))


@furniture(
    id="shoe-cabinet-white-oak",
    name="Shoe cabinet, white and oak",
    category="Storage",
    size=(1000, 350, 1100),
    fits=["shoe-cabinet"],
    surface=1100,
    note="Six tip-out compartments.",
)
def shoe_cabinet_white_oak(item):
    w, d, h = item.size
    frame, fronts, body = slot("frame", "oak-light"), slot("fronts", "lacquer-white"), slot("body", "lacquer-warm")
    thick, foot = 24, 78
    box("top", (w, d, thick), (0, 0, h - thick), frame, radius=4)
    mirrored(lambda s: box(f"side{s}", (thick, d - 4, h - thick), (s * (w - thick) / 2, 2, 0), frame, radius=2.5))
    inner = w - 2 * thick
    box("plinth", (inner, 18, foot - 14), (0, -d / 2 + 50, 0), body, radius=1)
    box("floor", (inner, d - 30, 18), (0, 5, foot - 18), body, radius=1)
    box("back", (inner, 8, h - thick - foot), (0, d / 2 - 12, foot), body, radius=0)
    box("divider", (18, d - 40, h - thick - foot), (0, 5, foot), body, radius=0)
    # Behind each scoop there is a pocket, not a view into the cabinet.
    box("liner", (inner, 6, h - thick - foot), (0, -d / 2 + 44, foot), body, radius=0)
    rows, face_w = 3, (inner - 3 * GAP) / 2
    face_h = (h - thick - foot - GAP - 4) / rows - GAP
    for s in (-1, 1):
        for k in range(rows):
            _scooped(f"front{s}{k}", face_w, face_h, (s * (face_w + GAP) / 2, -d / 2 + 5, foot + k * (face_h + GAP)), fronts)


@furniture(
    id="sideboard-oak",
    name="Oak sideboard, tambour doors",
    category="Storage",
    size=(1500, 420, 780),
    fits=["sideboard", "shoe-cabinet"],
    surface=780,
)
def sideboard_oak(item):
    w, d, h = item.size
    frame, doors = slot("frame", "oak-light"), slot("doors", "oak-light")
    drawers, legs = slot("drawers", "oak-light"), slot("legs", "oak-light")
    foot, thick = 150, 22
    _carcass((w, d, h - foot), foot, thick, frame)
    left, z = -w / 2 + thick, foot + thick
    inner_h = h - foot - 2 * thick
    door_w, drawer_w = 472, w - 2 * thick - 2 * 472 - 18
    face = -d / 2 + 12
    for k in range(2):
        x = left + door_w * (k + 0.5)
        wide, tall = door_w - GAP * 1.5, inner_h - 2 * GAP
        grip = 34
        toward = 1 if k == 0 else -1
        # The meeting edges are plain stiles with a finger groove, the rest is reeded.
        box(f"door{k}", (wide, 14, tall), (x, face + 15, z + GAP), doors, radius=2, grain="z")
        reeds(f"reeds{k}", wide - grip - 2, tall, doors, (x - toward * grip / 2, face + 9, z + GAP), pitch=17, depth=9)
        box(f"stile{k}", (grip - 10, 12, tall), (x + toward * (wide / 2 - 17), face + 4, z + GAP), doors, radius=4, grain="z")
    split = left + 2 * door_w
    box("divider", (18, d - 30, inner_h), (split + 9, 10, z), frame, radius=1)
    x = split + 18 + drawer_w / 2
    box("liner", (drawer_w, 6, inner_h), (x, face + 42, z), frame, radius=0)
    face_h = (inner_h - GAP) / 3 - GAP
    for k in range(3):
        _scooped(f"drawer{k}", drawer_w - 2 * GAP, face_h, (x, face, z + GAP + k * (face_h + GAP)), drawers, scoop=(110, 24))
    for s in (-1, 1):
        for y in (-1, 1):
            rod(f"leg{s}{y}", (s * (w / 2 - 72), y * (d / 2 - 46), 0), (s * (w / 2 - 110), y * (d / 2 - 74), foot + 2), legs, 12, 22)
        box(f"bearer{s}", (56, d - 90, 18), (s * (w / 2 - 110), 0, foot - 18), legs, radius=4)
    box("stretcher", (w - 260, 24, 30), (0, 0, foot - 30), legs, radius=4)


# --- Rugs ------------------------------------------------------------------------------------


def _whipped(name, outline, radius, material, pitch=8.5, sides=8, steps=4, lift=lambda x, y: 0):
    """Yarn wound over the edge of a rug, following a closed outline of (x, y) points in mm. `lift` raises it off the floor."""
    spots, carried = [], 0.0
    loop = [*outline, outline[0]]
    total = sum(math.dist(a, b) for a, b in zip(loop, loop[1:]))
    count = round(total / pitch) * steps
    gap = total / count
    for a, b in zip(loop, loop[1:]):
        run = math.dist(a, b)
        while carried < run - 1e-6 and len(spots) < count:
            k = carried / run
            spots.append((a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (b[1] - a[1]) / run, (a[0] - b[0]) / run))
            carried += gap
        carried -= run
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    rng = random.Random(2)
    fat = [rng.uniform(0.92, 1.08) for _ in range(count // steps + 1)]
    rings = []
    for i, (x, y, nx, ny) in enumerate(spots):
        ring, raised = [], lift(x, y)
        for k in range(sides):
            turn = 2 * math.pi * k / sides
            # The yarn leans as it goes over, so its ridges run on a slant.
            wind = (i / steps + k / sides * 0.6) % 1
            r = radius * (0.8 + 0.24 * math.sin(math.pi * wind)) * fat[i // steps]
            out, up = r * math.cos(turn), radius + r * 1.05 * math.sin(turn)
            ring.append(bm.verts.new((mm(x + nx * out), mm(y + ny * out), mm(max(up, 0) + raised))))
        rings.append(ring)
    for i in range(len(rings)):
        a, b = rings[i], rings[(i + 1) % len(rings)]
        for k in range(sides):
            m = (k + 1) % sides
            face = bm.faces.new((a[k], b[k], b[m], a[m]))
            for spot, (n, t) in zip(face.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))):
                spot[layer].uv = (mm(radius) * 6.28 * t / sides, mm(n * gap) * 0.6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _object(name, bm, material)
    obj.data.shade_smooth()
    return obj


@furniture(
    id="rug-wool-cream",
    name="Cream wool rug",
    category="Rugs",
    size=(2300, 1600, 14),
    fits=["rug"],
)
def rug_wool_cream(item):
    w, d, h = item.size
    pile, border = slot("rug", "wool-cream"), slot("border", "wool-cream")
    corner, edge = 34, 4.5
    wide, deep = w / 2 - edge, d / 2 - edge
    across, down = 150, 104

    def wander(x, y):
        # A woven rug is never cut quite square, and its sides give a little where people step.
        pull = [9 + 11 * noise.noise(Vector((n * 0.002, side, 4.4))) + 3 * noise.noise(Vector((n * 0.011, side, 7.1))) for n, side in ((y, x > 0), (x, y > 0))]
        return x - math.copysign(max(0, pull[0]) * abs(x / wide) ** 4, x), y - math.copysign(max(0, pull[1]) * abs(y / deep) ** 4, y)

    # The locked height includes these, so the pile lies lower to leave room for them.
    ripple, curl = 2.2, 4.0

    def lift(x, y):
        # A ripple left where the rug was pushed, fading out across it, and one corner that has curled up.
        across_rug = (x + 0.36 * wide - 0.14 * y - 40 * math.sin(y / deep * 1.6)) / 60
        wave = ripple * math.exp(-across_rug * across_rug) * (0.6 + 0.4 * math.sin(y / deep * 1.3 + 0.4))
        off = math.hypot(wide - x, deep - y) / 260
        return wave + curl * max(0, 1 - off) ** 2.2

    bm = bmesh.new()
    grid = []
    for j in range(down + 1):
        row = []
        for i in range(across + 1):
            x, y = (i / across * 2 - 1) * wide, (j / down * 2 - 1) * deep
            ax, ay = abs(x) - (wide - corner), abs(y) - (deep - corner)
            if ax > 0 and ay > 0:
                k = max(ax, ay) / math.hypot(ax, ay)
                x, y = math.copysign(wide - corner + ax * k, x), math.copysign(deep - corner + ay * k, y)
            rim = min(wide - abs(x), deep - abs(y))
            at = Vector((x, y, 0))
            x, y = wander(x, y)
            # Loops stand a little higher in some places than others, as they do once a rug has been walked on.
            z = h - 2.5 + 0.8 * noise.noise(at * 0.004) + 0.35 * noise.noise(at * 0.021 + Vector((9, 0, 0)))
            # The pile wears thinner towards the edge, then rolls down into the binding.
            z -= 1.5 * (1 - min(1, rim / 110)) ** 2 + 4 * math.exp(-rim / 5)
            row.append(bm.verts.new((mm(x), mm(y), mm(z + lift(x, y)))))
        grid.append(row)
    for j in range(down):
        for i in range(across):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    top = _object("pile", bm, pile)
    top.data.shade_smooth()
    uv(top, "x")
    # Corners need few points and sides need enough to follow the wander.
    square = rounded_rect(w - 2 * edge, d - 2 * edge, corner, 10)
    outline = []
    for a, b in zip(square, [*square[1:], square[0]]):
        parts = max(1, round(math.dist(a, b) / 25))
        outline += [wander(a[0] + (b[0] - a[0]) * i / parts, a[1] + (b[1] - a[1]) * i / parts) for i in range(parts)]
    _whipped("edge", outline, edge, border, lift=lift)
    fit(item)


@furniture(
    id="rug-jute-round",
    name="Round braided jute rug",
    category="Rugs",
    size=(2000, 2000, 12),
    fits=["rug"],
)
def rug_jute_round(item):
    w, _, h = item.size
    jute = slot("rug", "jute")
    # Flat plaits sewn into a round. Each strand comes up at one side, crosses to the middle and dives under the next.
    rng = random.Random(4)
    count = 28
    pitch = (w / 2 - 6) / count
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    for ring in range(count):
        middle = pitch * (ring + 0.5)
        steps = max(5, round(2 * math.pi * middle / 31))
        long = 2 * math.pi * middle / steps
        start = rng.uniform(0, 6.283)
        for n in range(steps):
            for side in (-1, 1):
                along = (n + (0.5 if side > 0 else 0) + rng.uniform(-0.07, 0.07)) * long
                lean, half = 0.62 + rng.uniform(-0.08, 0.08), long * rng.uniform(0.9, 1.02)
                wide, high = pitch * rng.uniform(0.3, 0.35), h * rng.uniform(0.94, 1.08)
                u0, v0 = rng.uniform(0, 1), rng.uniform(0, 1)
                grid = []
                for i in range(4):
                    p = i / 1.5 - 1
                    row = []
                    for k in range(4):
                        q = k / 1.5 - 1
                        # Fullest near the edge of the plait, and lowest where it goes under the other strand.
                        x = p * half
                        y = q * wide * (1 - 0.35 * abs(p) ** 3)
                        a = start + (along + x * math.cos(lean) - y * math.sin(lean) * 0.8) / middle
                        r = middle + side * (pitch * 0.2 - x * math.sin(lean) * 0.62 - y * math.cos(lean) * 0.8)
                        z = high * (0.36 + 0.64 * math.cos(p * 1.35) ** 0.8 * (1 - 0.55 * abs(q) ** 2.2))
                        row.append((bm.verts.new((mm(r * math.cos(a)), mm(r * math.sin(a)), mm(z))), (u0 + mm(x), v0 + mm(y))))
                    grid.append(row)
                for i in range(3):
                    for k in range(3):
                        quad = [grid[i][k], grid[i + 1][k], grid[i + 1][k + 1], grid[i][k + 1]]
                        face = bm.faces.new([v for v, _ in (quad if side > 0 else quad[::-1])])
                        for loop, (_, spot) in zip(face.loops, quad if side > 0 else quad[::-1]):
                            loop[layer].uv = spot
    braid = _object("braid", bm, jute)
    braid.data.shade_smooth()
    lathe("base", [(0, 0), (w / 2 - 8, 0), (w / 2 - 3, 1.5), (w / 2 - 4, h * 0.42), (0, h * 0.42)], (0, 0, 0), jute, sides=96)
    fit(item)


@furniture(
    id="rug-runner",
    name="Flat woven runner",
    category="Rugs",
    size=(1800, 700, 10),
    fits=["rug-runner"],
)
def rug_runner(item):
    w, d, h = item.size
    weave, stripe = slot("rug", "wool-cream"), slot("stripe", "linen-stone")
    fringe = 48
    body = w - 2 * fringe
    slab("weave", rounded_rect(body, d, 4, 3), h - 1, (0, 0, 0), weave, radius=3, grain="y")
    for s in (-1, 1):
        for inset, wide in ((70, 9), (96, 22), (122, 9)):
            box(f"stripe{s}{inset}", (wide, d - 1, h - 1.2), (s * (body / 2 - inset), 0, 1), stripe, radius=1.5, segments=1)
        for i in range(35):
            y = (i - 17) * (d - 22) / 34
            sway = 3 * math.sin(i * 2.3 + s)
            points = [(s * (body / 2 - 3), y, 4.5), (s * (body / 2 + 12), y, 4), (s * (w / 2 - 1), y + sway, 2.6)]
            tube(f"fringe{s}{i}", points, 2.6, weave, radii=[2.6, 3.4, 2.2], sides=8, curved=False)
    fit(item)
