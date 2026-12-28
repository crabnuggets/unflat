"""Fridges, laundry machines, air conditioning, a ceiling fan and other appliances."""

import math

from kit import box, cylinder, furniture, lathe, rounded_rect, slab, slot
from furniture._shapes import cell, cut, drape, extrude_x, loft, pipe


def upright(name, x, y, z, material, radius=8, edge=2):
    """A tall panel or body with rounded upright corners, given by its limits on each axis."""
    outline = rounded_rect(x[1] - x[0], y[1] - y[0], radius, 5)
    return slab(name, outline, z[1] - z[0], ((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, z[0]), material, radius=edge, grain="z")


def feet(width, depth, height, material, radius=18):
    for x in (-1, 1):
        for y in (-1, 1):
            cylinder(f"foot{x}{y}", radius, height, (x * (width / 2 - 45), y * (depth / 2 - 55), 0), material, edge=1, sides=20)


# --- Fridges ---------------------------------------------------------------------------------


@furniture(
    id="fridge-white-600",
    name="Slim fridge, white",
    category="Appliances",
    size=(600, 650, 1850),
    fits=["fridge"],
    note="Fridge over a freezer, with recessed grips where the doors meet.",
)
def fridge_white(item):
    w, d, h = item.size
    body, door, dark = slot("body", "metal-white"), slot("doors", "lacquer-white"), slot("seal", "plastic-dark")
    half, face, thick = w / 2, -d / 2, 62
    split, foot = 690, 34
    feet(w, d, foot + 4, dark)
    cell("kick", (-half + 12, half - 12), (face + 50, d / 2 - 30), (12, foot + 4), dark, radius=2)
    upright("body", (-half, half), (face + thick + 8, d / 2), (foot, h - 6), body, radius=10)
    cell("seal", (-half + 14, half - 14), (face + 30, face + thick + 12), (foot + 10, h - 18), dark, radius=0)

    # The doors stop short of each other, leaving a channel to pull either one by.
    slot_z, scoop = 13, 26
    for name, z, edge, up in (("freezer", (foot, split - slot_z), split - slot_z, -1), ("fridge", (split + slot_z, h), split + slot_z, 1)):
        panel = upright(f"{name}-door", (-half, half), (face, face + thick), z, door, radius=12, edge=4)
        # Behind its edge each door is hollowed out for the fingers.
        hollow = [(face + 16, edge - up * 9), (face + 16, edge + up * 6), (face + 26, edge + up * scoop), (face + thick + 9, edge + up * scoop), (face + thick + 9, edge - up * 9)]
        cut(panel, extrude_x("hollow", hollow, w - 50, door))
    for x in (-half + 46, half - 46):
        cell(f"hinge{x}", (x - 34, x + 34), (face + 14, face + 110), (h - 7, h - 0.5), body, radius=2)


@furniture(
    id="fridge-steel-700",
    name="Two-door fridge, steel",
    category="Appliances",
    size=(700, 700, 1780),
    fits=["fridge"],
    note="Freezer on top, brushed metal doors and slim bar handles.",
)
def fridge_steel(item):
    w, d, h = item.size
    body, door, dark = slot("body", "metal-white"), slot("doors", "metal-brushed"), slot("seal", "plastic-dark")
    half, face, thick = w / 2, -d / 2 + 38, 60
    split, foot = 1220, 40
    feet(w, d, foot + 4, dark)
    cell("kick", (-half + 12, half - 12), (face + 40, d / 2 - 30), (12, foot + 4), dark, radius=2)
    upright("body", (-half, half), (face + thick + 8, d / 2), (foot, h - 5), body, radius=8)
    cell("seal", (-half + 14, half - 14), (face + 30, face + thick + 12), (foot + 10, h - 16), dark, radius=0)
    for name, z in (("fridge", (foot, split - 4)), ("freezer", (split + 4, h))):
        upright(f"{name}-door", (-half, half), (face, face + thick), z, door, radius=16, edge=3)
    x, y = -half + 58, -d / 2 + 11
    for name, z0, z1 in (("fridge", split - 560, split - 60), ("freezer", split + 60, split + 330)):
        cylinder(f"{name}-handle", 11, z1 - z0, (x, y, z0), door, edge=3, sides=28)
        for z in (z0 + 40, z1 - 40):
            cylinder(f"{name}-post{z}", 7, 34, (x, y + 15, z - 17), door, rot=(90, 0, 0), edge=0, sides=16)
    cell("display", (half - 190, half - 70), (face - 1, face + 4), (split + 230, split + 258), dark, radius=1)


# --- Laundry ---------------------------------------------------------------------------------


def machine(tag, z, kind, height=850, foot=16):
    """A front loader standing at height `z`. `kind` is 'washer' or 'dryer'."""
    body, dark = slot("body", "lacquer-white"), slot("trim", "plastic-dark")
    metal, glass = slot("metal", "metal-brushed"), slot("glass", "screen")
    w, d = 600, 600
    half, face = w / 2, -d / 2 + 30
    panel = 118
    top = z + height
    for x in (-1, 1):
        for y in (-1, 1):
            cylinder(f"{tag}-foot{x}{y}", 20, foot + 4, (x * (half - 50), y * (d / 2 - 70), z), dark, edge=1, sides=20)
    shell = upright(f"{tag}-body", (-half, half), (face, d / 2), (z + foot, top - 22), body, radius=14, edge=3)
    upright(f"{tag}-lid", (-half, half), (face - 6, d / 2), (top - 21, top), body, radius=14, edge=5)

    # Control panel: a detergent drawer, a dial and a small display.
    pz = (top - 22 - panel, top - 24)
    cell(f"{tag}-panel", (-half + 2, half - 2), (face - 6, face + 6), pz, body, radius=3)
    mid = (pz[0] + pz[1]) / 2
    if kind == "washer":
        cell(f"{tag}-drawer", (-half + 14, -half + 184), (face - 9, face), (pz[0] + 12, pz[1] - 12), body, radius=3)
        cell(f"{tag}-drawer-grip", (-half + 40, -half + 158), (face - 10, face), (pz[0] + 20, pz[0] + 30), dark, radius=1.5)
    lathe(f"{tag}-dial", [(37, 0), (37, 3), (31, 4), (29, 22), (26, 25), (0, 25)], (0, face - 5, mid), metal, sides=48, rot=(90, 0, 0))
    cell(f"{tag}-dial-mark", (-1.5, 1.5), (face - 31, face - 28), (mid + 10, mid + 25), dark, radius=0)
    cell(f"{tag}-display", (76, 186), (face - 7.5, face), (mid - 22, mid + 22), glass, radius=1.5)
    for i in range(3):
        cylinder(f"{tag}-key{i}", 7, 4, (212 + i * 24, face - 7.5, mid - 2), metal, edge=1, sides=20, rot=(90, 0, 0))

    # Door, spun in the XY plane and turned to face the front.
    cz = z + 400
    turn = dict(rot=(90, 0, 0), sides=72)
    at = (0, face, cz)
    if kind == "washer":
        cut(shell, cylinder("mouth", 176, 120, (0, face, cz - 60), body, rot=(90, 0, 0), edge=0, sides=72))
        # A dished glass bowl behind a broad metal ring.
        lathe(f"{tag}-ring", [(214, -2), (214, 10), (208, 20), (196, 26), (182, 29), (166, 27), (156, 20), (152, 8), (150, -8)], at, metal, **turn)
        lathe(f"{tag}-glass", [(153, 10), (146, 14), (134, 8), (118, -16), (96, -36), (60, -48), (0, -52)], at, glass, **turn)
        lathe(f"{tag}-gasket", [(180, -2), (160, -10), (148, -30), (140, -58), (0, -58)], at, dark, **turn)
        box(f"{tag}-pull", (20, 30, 96), (190, face - 14, cz - 48), dark, radius=8)
    else:
        # A solid white door with a smaller, flatter window set off by a dark ring.
        lathe(f"{tag}-door", [(226, -2), (226, 12), (220, 21), (208, 25), (160, 28), (152, 26), (150, 18)], at, body, **turn)
        lathe(f"{tag}-ring", [(152, 20), (150, 27), (142, 28), (136, 25), (134, 18)], at, metal, **turn)
        lathe(f"{tag}-glass", [(137, 19), (120, 21), (60, 23), (0, 23.5)], at, glass, **turn)
        box(f"{tag}-pull", (14, 5, 110), (190, face - 27, cz - 55), dark, radius=2)
    # A filter flap at the foot.
    fx = half - 100 if kind == "washer" else 0
    fw = 60 if kind == "washer" else 210
    cell(f"{tag}-flap", (fx - fw, fx + fw), (face - 2.5, face + 4), (z + foot + 24, z + foot + 104), body, radius=2)
    if kind == "dryer":
        for i in range(5):
            cell(f"{tag}-vent{i}", (fx - fw + 24, fx + fw - 24), (face - 3.2, face), (z + foot + 38 + i * 12, z + foot + 43 + i * 12), dark, radius=0)


@furniture(id="washer-front", name="Washing machine", category="Appliances", size=(600, 600, 850), fits=["washer"], surface=850, note="Front loader with a glass porthole.")
def washer(item):
    machine("washer", 0, "washer", item.size[2])


@furniture(id="dryer-front", name="Tumble dryer", category="Appliances", size=(600, 600, 850), fits=["dryer", "washer"], surface=850, note="Matches the washing machine.")
def dryer(item):
    machine("dryer", 0, "dryer", item.size[2])


@furniture(
    id="washer-dryer-stack",
    name="Washer and dryer, stacked",
    category="Appliances",
    size=(600, 600, 1700),
    fits=["washer"],
    note="Dryer on a slim joining kit over the washing machine.",
)
def washer_dryer(item):
    kit_height = 22
    each = (item.size[2] - kit_height) / 2
    machine("washer", 0, "washer", each)
    machine("dryer", each + kit_height, "dryer", each, foot=4)
    upright("joint", (-299, 299), (-294, 298), (each - 1, each + kit_height + 5), slot("metal", "metal-brushed"), radius=12, edge=2)
    cell("joint-grip", (-120, 120), (-297, -290), (each + 6, each + 15), slot("trim", "plastic-dark"), radius=2)


# --- Air and light ---------------------------------------------------------------------------


@furniture(
    id="aircon-wall",
    name="Air conditioner, indoor unit",
    category="Appliances",
    size=(800, 220, 295),
    fits=["aircon"],
    mount="wall",
    note="Split-system indoor unit with a closed louvre.",
)
def aircon(item):
    w, d, h = item.size
    body, dark = slot("body", "metal-white"), slot("vent", "plastic-dark")
    # A soft front: nearly flat, then curling back under to the outlet.
    face = [(0, h), (-150, h), (-178, h - 4), (-200, h - 16), (-213, h - 36), (-219, h - 64), (-d, h - 100), (-d, 92), (-217, 72), (-206, 52)]
    belly = [(-150, 14), (-120, 4), (-90, 0), (0, 0)]
    # The ends taper in slightly, which softens the corners.
    outline = face + belly
    rings = []
    for x, inset in ((-w / 2, 14), (-w / 2 + 3, 6), (-w / 2 + 12, 0), (w / 2 - 12, 0), (w / 2 - 3, 6), (w / 2, 14)):
        cy, cz = -d / 2, h / 2
        rings.append([(x, min(0, y - math.copysign(inset, y - cy)) if y < 0 else 0, z - math.copysign(inset, z - cz)) for y, z in outline])
    loft("housing", rings, body, angle=30)

    # Outlet: a dark slot behind the louvre that closes it.
    slope = [(-209, 55), (-152, 15)]
    (ya, za), (yb, zb) = slope
    extrude_x("outlet", [(ya + 2, za - 3), (yb, zb - 2), (yb + 6, zb + 8), (ya + 8, za + 6)], w - 60, dark)
    extrude_x("louvre", [(ya + 1, za - 7), (ya - 2, za - 2), (ya + 3, za + 0), (yb - 5, zb + 1), (yb - 5, zb - 3), (yb - 12, zb - 3)], w - 76, body, radius=0.8)
    # The seam of the lift-up front panel, and the intake grille on top.
    cell("seam", (-w / 2 + 11, w / 2 - 11), (-d - 0.4, -d + 6), (99, 101), dark, radius=0)
    for i in range(9):
        cell(f"intake{i}", (-w / 2 + 40, w / 2 - 40), (-150 + i * 14, -143 + i * 14), (h - 2, h + 0.4), dark, radius=0)
    for i in range(2):
        cylinder(f"led{i}", 2.5, 2, (w / 2 - 60 + i * 14, -d + 0.2, 128), dark, edge=0, rot=(90, 0, 0), sides=12)


@furniture(
    id="fan-oak",
    name="Ceiling fan, oak blades",
    category="Lighting",
    size=(1200, 1200, 350),
    fits=["ceiling-fan", "ceiling-light"],
    mount="ceiling",
    light=(0, 0, -330),
    note="Three blades and a small opal light.",
)
def fan(item):
    w, _, h = item.size
    wood, body, opal = slot("blades", "oak-light"), slot("motor", "metal-white"), slot("shade", "glass-frosted")
    lathe("canopy", [(0, 0), (66, 0), (68, -4), (66, -30), (56, -46), (30, -54), (0, -54)], (0, 0, 0), body, sides=48)
    cylinder("rod", 12, 130, (0, 0, -170), body, edge=0, sides=24)
    lathe("motor", [(0, -150), (22, -152), (30, -170), (74, -184), (104, -204), (112, -226), (112, -252), (104, -270), (92, -280), (0, -280)], (0, 0, 0), body, sides=64)
    lathe("shade", [(88, -279), (90, -290), (86, -312), (70, -332), (42, -345), (0, -h)], (0, 0, 0), opal, sides=48)

    reach = w / 2
    z, steps = -236, 22
    rings = []
    for i in range(steps + 1):
        # Rings crowd towards the tip, where the outline turns fastest.
        t = 1 - (1 - i / steps) ** 2
        r = 96 + (reach - 96) * t
        # Broad past the root, then narrowing to a round tip.
        half = 34 + 40 * math.sin(math.pi * min(1, t * 1.25) / 2) - 16 * t
        if t > 0.88:
            half *= math.sqrt(max(0.01, 1 - ((t - 0.88) / 0.12) ** 2))
        twist = math.radians(14 - 7 * t)
        lift, sweep = 10 * t * t, 26 * math.sin(math.pi * t * 0.9)
        ring = []
        for u, v in ((-1, 0), (-0.8, 0.7), (-0.3, 1), (0.3, 1), (0.8, 0.7), (1, 0), (0.8, -0.7), (0.3, -1), (-0.3, -1), (-0.8, -0.7)):
            a, b = u * half, v * 5
            ring.append((r, sweep + a * math.cos(twist) - b * math.sin(twist), z + lift + a * math.sin(twist) + b * math.cos(twist)))
        rings.append(ring)
    for k in range(3):
        loft(f"blade{k}", rings, wood, angle=50, rot=(0, 0, 90 + 120 * k))
        a = math.radians(90 + 120 * k)
        box(f"bracket{k}", (86, 40, 7), (118 * math.cos(a), 118 * math.sin(a), z - 12), body, radius=3, rot=(12, 0, 90 + 120 * k))


@furniture(
    id="laundry-rack-ceiling",
    name="Ceiling drying rack",
    category="Laundry",
    size=(1200, 500, 500),
    fits=["laundry"],
    mount="ceiling",
    note="Five rods on oak bars, hung by cords and shown with two towels.",
)
def laundry_rack(item):
    w, d, h = item.size
    wood, metal = slot("bars", "oak-light"), slot("rods", "metal-white")
    cord, linen = slot("cord", "linen-white"), slot("towel", "linen-oatmeal")
    drop, bar_x, r = 290, w / 2 - 130, 8
    for s in (-1, 1):
        x = s * bar_x
        slab(f"bar{s}", rounded_rect(d, 34, 17, 8), 24, (x + 12, 0, -drop), wood, radius=4, rot=(90, 0, 90))
        # Each pair of cords meets at a pulley block on the ceiling.
        slab(f"mount{s}", rounded_rect(70, 150, 12, 5), 14, (x, 0, -14), metal, radius=3)
        cylinder(f"pulley{s}", 20, 16, (x, 0, -46), metal, rot=(0, 90, 0), sides=32)
        for y in (-1, 1):
            box(f"cheek{s}{y}", (4, 26, 40), (x + y * 11, 0, -52), metal, radius=1)
            pipe(f"cord{s}{y}", [(x, y * 18, -34), (x, y * (d / 2 - 40), -drop + 12)], 2, cord, sides=8)
            cylinder(f"knot{s}{y}", 6, 14, (x, y * (d / 2 - 40), -drop + 14), cord, sides=12)
    pitch = (d - 90) / 4
    for i in range(5):
        y = (i - 2) * pitch
        cylinder(f"rod{i}", r, w, (0, y, -drop - w / 2), metal, rot=(0, 90, 0), edge=3, sides=20)
    drape("towel0", 330, (-250, -pitch, -drop), r + 3, (h - drop, 150), linen)
    drape("towel1", 250, (190, pitch, -drop), r + 3, (150, 175), cord)


@furniture(
    id="robot-vacuum",
    name="Robot vacuum",
    category="Appliances",
    size=(350, 350, 100),
    fits=["decor"],
    note="Round, with a raised sensor turret.",
)
def robot_vacuum(item):
    w, _, h = item.size
    r = w / 2
    body, dark, metal = slot("body", "lacquer-white"), slot("trim", "plastic-dark"), slot("metal", "metal-brushed")
    lathe("underside", [(0, 9), (150, 9), (166, 14), (171, 24), (171, 34)], (0, 0, 0), dark, sides=72)
    lathe("bumper", [(168, 20), (173, 23), (r, 30), (r, 62), (173, 70), (168, 74)], (0, 0, 0), body, sides=72)
    lathe("seam", [(170, 70), (169, 77)], (0, 0, 0), dark, sides=72)
    lathe("lid", [(168, 74), (171, 76), (171, 79), (166, 83), (156, 85), (0, 86)], (0, 0, 0), body, sides=72)
    # The dust-bin lid shows as a fine ring, and the turret sits towards the back.
    lathe("lid-ring", [(133, 85.2), (133, 86.6), (130, 86.8), (130, 85.4)], (0, 0, 0), metal, sides=72)
    ty = 62
    lathe("turret-gap", [(46, 84), (46, 92), (0, 92)], (0, ty, 0), dark, sides=48)
    lathe("turret", [(48, 91), (50, 93), (50, 97), (46, h - 0.5), (40, h), (0, h)], (0, ty, 0), body, sides=48)
    for i, x in enumerate((-24, 24)):
        lathe(f"button{i}", [(13, 85), (13, 87.4), (11, 88), (0, 88)], (x, -78, 0), metal if i else dark, sides=32)
    # The front sensor window follows the curve of the bumper.
    arc = [math.radians(-90 + 13 * i / 8) for i in range(-8, 9)]
    window = [((r + 0.4) * math.cos(a), (r + 0.4) * math.sin(a)) for a in arc] + [((r - 8) * math.cos(a), (r - 8) * math.sin(a)) for a in reversed(arc)]
    slab("sensor", window, 14, (0, 0, 40), dark, radius=0)
    for s in (-1, 1):
        cylinder(f"wheel{s}", 32, 18, (s * 112, 0, 32 - 9), dark, rot=(0, 90, 0), edge=3, sides=32)
    cylinder("castor", 14, 16, (0, -118, 14 - 8), dark, rot=(0, 90, 0), sides=20)
    for i in range(3):
        a = math.radians(200 + 120 * i)
        pipe(f"brush{i}", [(-118, -108, 8), (-118 + 48 * math.cos(a), -108 + 48 * math.sin(a), 3)], 1.6, metal, sides=6)
