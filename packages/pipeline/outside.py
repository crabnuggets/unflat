"""Make the view from the windows: a made-up estate seen from 36 m up, as one picture all the way round.

blender --background --factory-startup --python packages/pipeline/outside.py -- [--draft] [--night]

--night only makes lights.webp.

It is not a model of any real place. The app shows it far away, so a picture is enough, and it lets the
trees and blocks have more detail than a browser could draw. Writes to apps/web/public/outside:
  day.webp     the estate in shade under a bright sky, see-through where the sky shows
  sunny.webp   how many times as bright as day.webp the sun makes each spot, over `SUNNY`. Kept apart, because the
               walls you see from a window that lets the sun in are the ones in shade.
  lights.webp  what glows after dark: windows, corridors and street lamps
The first and last hold the square root of the light, to keep dark parts smooth. All cover the full circle across, and from `LOW` to `HIGH` degrees above the horizon.
"""

import math
import random
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

OUT = Path(__file__).resolve().parents[2] / "apps" / "web" / "public" / "outside"
UP = 36.0
LOW, HIGH = -62, 28
SUNNY = 8
DRAFT = "--draft" in sys.argv
NIGHT = "--night" in sys.argv
rng = random.Random(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, colour, rough=0.8, glow=None, vary=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*colour, 1)
    shader.inputs["Roughness"].default_value = rough
    if vary:
        # Each copy differs a little, and paint and leaves are never one flat colour.
        info, mix = nodes.new("ShaderNodeObjectInfo"), nodes.new("ShaderNodeHueSaturation")
        spread = nodes.new("ShaderNodeMapRange")
        spread.inputs["To Min"].default_value, spread.inputs["To Max"].default_value = 1 - vary, 1 + vary
        links.new(info.outputs["Random"], spread.inputs["Value"])
        links.new(spread.outputs["Result"], mix.inputs["Value"])
        mix.inputs["Color"].default_value = (*colour, 1)
        links.new(mix.outputs["Color"], shader.inputs["Base Color"])
    m["glow"] = glow or 0.0
    return m


def patchy(m, other, scale):
    """Blend towards a second colour in uneven patches, large and small."""
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    at, mix = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    grain = nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value, grain.inputs["Detail"].default_value = scale, 12
    grain.inputs["Roughness"].default_value = 0.72
    spread = nodes.new("ShaderNodeMapRange")
    spread.inputs["From Min"].default_value, spread.inputs["From Max"].default_value = 0.36, 0.66
    links.new(at.outputs["Position"], grain.inputs["Vector"])
    links.new(grain.outputs["Fac"], spread.inputs["Value"])
    links.new(spread.outputs["Result"], mix.inputs["Factor"])
    mix.inputs["A"].default_value = shader.inputs["Base Color"].default_value
    mix.inputs["B"].default_value = (*other, 1)
    links.new(mix.outputs["Result"], shader.inputs["Base Color"])
    return m


GRASS = patchy(material("grass", (0.1, 0.15, 0.045), 1), (0.17, 0.19, 0.075), 0.06)
COURT = material("court", (0.32, 0.12, 0.08), 0.9)
GREEN = material("green", (0.07, 0.17, 0.12), 0.9)
ROAD = patchy(material("road", (0.1, 0.1, 0.1), 0.9), (0.15, 0.148, 0.14), 0.3)
PATH = patchy(material("path", (0.4, 0.37, 0.32), 0.9), (0.3, 0.28, 0.25), 0.4)
LINE = material("line", (0.7, 0.7, 0.66), 0.8)


def rained_on(m, other):
    """Streaks that run down a painted wall, as years of rain leave them."""
    patchy(m, other, 0.5)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    grain = next(n for n in nodes if n.type == "TEX_NOISE")
    squash = nodes.new("ShaderNodeVectorMath")
    squash.operation, squash.inputs[1].default_value = "MULTIPLY", (1.6, 1.6, 0.16)
    links.new(grain.inputs["Vector"].links[0].from_socket, squash.inputs[0])
    links.new(squash.outputs[0], grain.inputs["Vector"])
    return m


WHITE = rained_on(material("white", (0.64, 0.61, 0.55), 0.85), (0.47, 0.445, 0.4))
CREAM = rained_on(material("cream", (0.6, 0.47, 0.31), 0.85), (0.46, 0.36, 0.25))
CLAY = rained_on(material("clay", (0.5, 0.2, 0.115), 0.85), (0.38, 0.16, 0.1))
GREY = material("grey", (0.33, 0.34, 0.34), 0.85)
BLUE = rained_on(material("blue", (0.2, 0.32, 0.42), 0.85), (0.16, 0.25, 0.33))
# What shows behind a window by day: dark rooms, drawn curtains and blinds.
CLOTH = [material(f"cloth{i}", c, 0.5) for i, c in enumerate(((0.42, 0.4, 0.36), (0.3, 0.24, 0.17), (0.16, 0.19, 0.2), (0.34, 0.2, 0.16)))]
WASH = [material(f"wash{i}", c, 0.9) for i, c in enumerate(((0.75, 0.74, 0.7), (0.12, 0.2, 0.42), (0.5, 0.1, 0.1), (0.62, 0.5, 0.18), (0.1, 0.1, 0.11), (0.25, 0.45, 0.4)))]
FRAME = material("frame", (0.55, 0.56, 0.56), 0.4)
GLASS = material("glass", (0.03, 0.04, 0.045), 0.06)
LIT = material("lit", (0.06, 0.055, 0.045), 0.1, glow=1.0)
HALL = material("hall", (0.4, 0.38, 0.34), 0.8, glow=0.1)
TUBE = material("tube", (0.7, 0.7, 0.68), 0.5, glow=9.0)
ROOF = material("roof", (0.42, 0.41, 0.39), 0.95)
TRUNK = material("trunk", (0.12, 0.09, 0.065), 1)
LEAVES = [material(f"leaf{i}", c, 0.62, vary=0.3) for i, c in enumerate(((0.075, 0.135, 0.03), (0.11, 0.165, 0.04), (0.055, 0.108, 0.034)))]
LAMP = material("lamp", (0.8, 0.8, 0.75), 0.5, glow=14.0)
CARS = [material(f"car{i}", c, 0.25) for i, c in enumerate(((0.7, 0.7, 0.7), (0.05, 0.05, 0.055), (0.3, 0.31, 0.33), (0.35, 0.05, 0.04), (0.06, 0.12, 0.3)))]


class Mesh:
    """Boxes gathered into one mesh, in metres."""

    def __init__(self):
        self.verts, self.faces, self.looks, self.slots = [], [], [], []

    def box(self, x0, x1, y0, y1, z0, z1, look):
        if look not in self.slots:
            self.slots.append(look)
        n = len(self.verts)
        self.verts += [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        quads = ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))
        self.faces += [tuple(n + i for i in q) for q in quads]
        self.looks += [self.slots.index(look)] * 6

    def done(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        for look in self.slots:
            mesh.materials.append(look)
        mesh.polygons.foreach_set("material_index", self.looks)
        mesh.update()
        return mesh


def put(mesh, at=(0, 0, 0), turn=0.0, scale=(1, 1, 1)):
    obj = bpy.data.objects.new(mesh.name, mesh)
    obj.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Diagonal((*scale, 1))
    scene.collection.objects.link(obj)
    return obj


def block(name, bays, floors, deep, accent, seed):
    """A block of flats: windows and ledges in front, open corridors behind, an open ground floor."""
    pick = random.Random(seed)
    m, wide, tall = Mesh(), 3.3, 2.8
    long = bays * wide
    base = 3.6
    top = base + floors * tall
    left = -long / 2
    # Columns on the open ground floor.
    for b in range(bays + 1):
        for y in (-deep / 2 + 0.4, 0, deep / 2 - 0.4):
            m.box(left + b * wide - 0.25, left + b * wide + 0.25, y - 0.3, y + 0.3, 0, base, WHITE)
    m.box(left, -left, -1.2, 1.2, 0, base, CREAM)
    skin = [WHITE if (b // 3) % 3 else accent for b in range(bays)]
    for f in range(floors):
        z = base + f * tall
        m.box(left, -left, -deep / 2 + 0.32, deep / 2 - 1.5, z, z + tall, GREY)
        for b in range(bays):
            x = left + b * wide
            look = skin[b]
            kind = (b * 7 + seed) % 5
            sill, head = (0.95, 2.35) if kind != 3 else (1.35, 2.35)
            w0, w1 = (0.45, wide - 0.45) if kind != 3 else (0.9, wide - 1.3)
            y0, y1 = -deep / 2, -deep / 2 + 0.34
            m.box(x, x + wide, y0, y1, z, z + sill, look)
            m.box(x, x + wide, y0, y1, z + head, z + tall, look)
            m.box(x, x + w0, y0, y1, z + sill, z + head, look)
            m.box(x + w1, x + wide, y0, y1, z + sill, z + head, look)
            glass = LIT if pick.random() < 0.3 else GLASS
            drawn = pick.random()
            if glass == GLASS and drawn < 0.55:
                # Curtains cover part of the window, or all of it.
                share, cloth = (1 if drawn < 0.2 else pick.uniform(0.25, 0.6)), pick.choice(CLOTH)
                m.box(x + w0, x + w0 + (w1 - w0) * share, y1 - 0.135, y1 - 0.125, z + sill, z + head, cloth)
            m.box(x + w0, x + w1, y1 - 0.12, y1 - 0.08, z + sill, z + head, glass)
            panes = 3 if w1 - w0 > 2 else 2
            for i in range(panes + 1):
                at = x + w0 + (w1 - w0) * i / panes
                m.box(at - 0.035, at + 0.035, y1 - 0.18, y1 - 0.06, z + sill, z + head, FRAME)
            m.box(x + w0, x + w1, y1 - 0.18, y1 - 0.06, z + head - 0.06, z + head, FRAME)
            if kind in (1, 4):
                # A ledge for the air conditioner, with the unit on it.
                m.box(x + 0.3, x + 1.9, y0 - 0.75, y0, z + 0.1, z + 0.2, WHITE)
                if pick.random() < 0.8:
                    m.box(x + 0.5, x + 1.35, y0 - 0.6, y0 - 0.25, z + 0.2, z + 0.85, FRAME)
                m.box(x + 0.3, x + 1.9, y0 - 0.78, y0 - 0.72, z + 0.2, z + 0.95, look)
            else:
                m.box(x + w0 - 0.15, x + w1 + 0.15, y0 - 0.45, y0, z + head + 0.02, z + head + 0.12, WHITE)
                if pick.random() < 0.2:
                    # Washing on poles that stick out below the window.
                    for pole in range(pick.randint(1, 3)):
                        px = x + w0 + 0.25 + pole * 0.6
                        m.box(px - 0.02, px + 0.02, y0 - 2.1, y0, z + sill - 0.12, z + sill - 0.08, FRAME)
                        for k in range(pick.randint(2, 4)):
                            m.box(px - 0.03, px + 0.03, y0 - 0.5 - k * 0.42, y0 - 0.14 - k * 0.42, z + sill - pick.uniform(0.6, 1.1), z + sill - 0.1, pick.choice(WASH))
        # Corridor: a floor, a low wall, and light from inside after dark.
        m.box(left, -left, deep / 2 - 1.5, deep / 2, z - 0.15, z, WHITE)
        m.box(left, -left, deep / 2 - 0.15, deep / 2, z, z + 1.1, accent if f % 4 == 0 else WHITE)
        m.box(left, -left, deep / 2 - 1.52, deep / 2 - 1.49, z + 0.1, z + 2.4, HALL)
        for b in range(bays):
            # Doors and kitchen windows give onto the corridor, with a lamp over every other door.
            x = left + b * wide
            m.box(x + 0.3, x + 1.2, deep / 2 - 1.49, deep / 2 - 1.44, z, z + 2.1, pick.choice(CLOTH))
            m.box(x + 1.6, x + 2.9, deep / 2 - 1.49, deep / 2 - 1.45, z + 1, z + 2.1, LIT if pick.random() < 0.3 else GLASS)
            if b % 2 == 0 and pick.random() < 0.9:
                m.box(x + 0.4, x + 1.4, deep / 2 - 0.8, deep / 2 - 0.7, z + 2.52, z + 2.6, TUBE)
    for s in (-1, 1):
        m.box(s * long / 2 - 0.2, s * long / 2 + 0.2, -deep / 2, deep / 2 - 1.5, base, top, WHITE)
    m.box(left - 0.4, 0.4 - left, -deep / 2 - 0.5, deep / 2 + 0.4, top, top + 0.35, WHITE)
    m.box(left, -left, -deep / 2, deep / 2, top + 0.35, top + 1.2, WHITE)
    m.box(left + 0.3, -left - 0.3, -deep / 2 + 0.3, deep / 2 - 0.3, top + 0.5, top + 1.25, ROOF)
    for i in range(max(1, bays // 9)):
        x = left + long * (i + 0.5) / max(1, bays // 9)
        m.box(x - 3.2, x + 3.2, -2.5, 3, top + 1, top + 5.2, accent)
        m.box(x - 3.6, x + 3.6, -2.9, 3.4, top + 5.2, top + 5.5, WHITE)
        m.box(x + 5, x + 9, -2, 2, top + 1, top + 3, GREY)
    return m.done(name)


def tree(name, height, spread, look, seed, flat=0.55):
    """A crown of leaf sprays around a few limbs. Rain trees and angsanas are wide and flat-topped."""
    pick = random.Random(seed)
    bm = bmesh.new()

    def limb(a, b, r0, r1):
        way = (b - a).normalized()
        side = way.orthogonal().normalized()
        other = way.cross(side)
        ring = [[bm.verts.new(p + (side * math.cos(t) + other * math.sin(t)) * r) for t in (k * math.tau / 6 for k in range(6))] for p, r in ((a, r0), (b, r1))]
        for k in range(6):
            bm.faces.new((ring[0][k], ring[0][(k + 1) % 6], ring[1][(k + 1) % 6], ring[1][k]))

    fork = Vector((0, 0, height * 0.32))
    limb(Vector((0, 0, 0)), fork, height * 0.028, height * 0.02)
    clumps = []
    count = 15
    for i in range(count):
        a = i * 2.4 + pick.uniform(-0.4, 0.4)
        r = spread * math.sqrt((i + 0.4) / count) * 0.82
        top = height * (0.98 - 0.5 * (r / spread) ** 2 * flat * 1.6) - pick.uniform(0, 0.12) * height
        at = Vector((r * math.cos(a), r * math.sin(a), top - height * 0.14))
        clumps.append((at, spread * pick.uniform(0.27, 0.42)))
        limb(fork, at, height * 0.013, height * 0.004)
    for f in bm.faces:
        f.material_index = 0
    for at, size in clumps:
        for _ in range(620):
            way = Vector([pick.gauss(0, 1) for _ in range(3)]).normalized()
            if way.z < -0.35:
                way.z *= -0.4
            p = at + Vector((way.x, way.y, way.z * 0.62)) * size * (0.72 + 0.3 * pick.random() + 0.22 * noise.noise(way * 2.2 + at))
            leaf = pick.uniform(0.16, 0.34) * (height / 14) ** 0.5
            lean = (way + Vector([pick.gauss(0, 0.55) for _ in range(3)])).normalized()
            u = lean.orthogonal().normalized()
            u = Matrix.Rotation(pick.uniform(0, 6.28), 3, lean) @ u
            v = lean.cross(u)
            quad = [bm.verts.new(p + u * leaf * a + v * leaf * b) for a, b in ((-1, -0.2), (0, -0.6), (1, 0.1), (0.1, 0.65))]
            bm.faces.new(quad).material_index = 1
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(TRUNK)
    mesh.materials.append(look)
    return mesh


def car(name, look):
    m = Mesh()
    m.box(-2.2, 2.2, -0.9, 0.9, 0.3, 0.85, look)
    m.box(-1.3, 1.1, -0.78, 0.78, 0.85, 1.42, GLASS)
    m.box(-1.1, 0.9, -0.75, 0.75, 1.42, 1.47, look)
    for x in (-1.4, 1.4):
        m.box(x - 0.32, x + 0.32, -0.92, 0.92, 0, 0.6, TRUNK)
    return m.done(name)


ground = -UP
flat = Mesh()
flat.box(-3000, 3000, -3000, 3000, ground - 1, ground, GRASS)
# A grid of roads, turned so that no window looks straight down one.
taken = []
roads = Mesh()
for i in range(-5, 6):
    c = i * 170 + 62
    roads.box(c - 6, c + 6, -1500, 1500, ground, ground + 0.06, ROAD)
    roads.box(-1500, 1500, c - 6, c + 6, ground, ground + 0.07, ROAD)
    for s in (-1, 1):
        roads.box(c + s * 8.6 - 1.1, c + s * 8.6 + 1.1, -1500, 1500, ground, ground + 0.1, PATH)
        roads.box(-1500, 1500, c + s * 8.6 - 1.1, c + s * 8.6 + 1.1, ground, ground + 0.11, PATH)
    for k in range(-150, 150):
        roads.box(c - 0.08, c + 0.08, k * 6, k * 6 + 2.6, ground + 0.07, ground + 0.08, LINE)
        roads.box(k * 6, k * 6 + 2.6, c - 0.08, c + 0.08, ground + 0.08, ground + 0.09, LINE)
TURN = 0.35
put(flat.done("ground"))
put(roads.done("roads"), turn=TURN)

accents = [CLAY, CREAM, BLUE]
kinds = [
    (block("slab", 24, 13, 11.5, accents[0], 1), 80, 12, 44),
    (block("slab2", 18, 11, 11.5, accents[1], 2), 60, 12, 38),
    (block("tower", 8, 24, 15, accents[1], 3), 27, 15, 76),
    (block("tower2", 9, 28, 16, accents[2], 4), 30, 16, 88),
    (block("slab3", 27, 12, 12, accents[2], 5), 90, 12, 42),
]
spin = Matrix.Rotation(TURN, 3, "Z")
for gx in range(-7, 7):
    for gy in range(-7, 7):
        middle = Vector((gx * 170 + 62 + 85, gy * 170 + 62 + 85, 0))
        for part in range(3):
            at = middle + Vector((rng.uniform(-22, 22), (part - 1) * 47 + rng.uniform(-5, 5), 0))
            far = (spin @ at).length
            if far < 82 or rng.random() < 0.16:
                continue
            # Taller blocks stand farther off, so there is sky from every window.
            mesh, w, d, _ = kinds[rng.choice((0, 1, 4)) if far < 230 else rng.randrange(5)]
            turn = TURN + rng.choice((0, math.pi)) + (math.pi / 2 if rng.random() < 0.18 and part == 1 else 0)
            put(mesh, (*(spin @ at).xy, ground), turn)
            taken.append((spin @ at, max(w, d) * 0.5 + 3, turn, w, d))

# The middle, right below: a car park, a court, a covered walkway and winding paths.
near = Mesh()
lot = (20, 58, -58, 40)
near.box(*lot, ground, ground + 0.05, ROAD)
bays = []
for k in range(33):
    y = lot[2] + 4 + k * 2.6
    for x in (lot[0] + 0.4, lot[0] + 14, lot[0] + 19.2, lot[1] - 5.4):
        near.box(x, x + 5, y - 0.05, y + 0.05, ground + 0.05, ground + 0.06, LINE)
        bays.append((x + 2.5, y + 1.3))
near.box(-60, -32, 20, 35, ground, ground + 0.05, COURT)
near.box(-58, -34, 21.5, 33.5, ground + 0.05, ground + 0.06, GREEN)
for x0, x1, y0, y1 in ((-58, -34, 21.5, 21.6), (-58, -34, 33.4, 33.5), (-58, -57.9, 21.5, 33.5), (-34.1, -34, 21.5, 33.5), (-46.05, -45.95, 21.5, 33.5)):
    near.box(x0, x1, y0, y1, ground + 0.06, ground + 0.07, LINE)
near.box(-100, 18, 47, 49.6, ground + 2.7, ground + 2.95, WHITE)
near.box(-100, 18, 46.6, 50, ground, ground + 0.08, PATH)
for k in range(30):
    near.box(-99 + k * 4, -98.75 + k * 4, 48.2, 48.45, ground, ground + 2.7, FRAME)
near.box(-16, -4, 26, 36, ground + 3.2, ground + 3.5, CLAY)
near.box(-17, -3, 25, 37, ground, ground + 0.12, PATH)
for x in (-15.5, -4.7):
    for y in (26.5, 35.3):
        near.box(x, x + 0.3, y, y + 0.3, ground, ground + 3.2, WHITE)
for start, sway in ((-78, 6), (8, 5)):
    for k in range(-70, 70):
        for n in range(4):
            x = start + math.sin((k + n / 4) * 0.09 + start) * sway
            near.box(x - 1, x + 1, (k + n / 4) * 1.1, (k + n / 4) * 1.1 + 0.3, ground, ground + 0.07, PATH)
put(near.done("near"), turn=TURN)


def taken_near(p):
    q = spin.transposed() @ p
    rooms = ((18, 60, -60, 42), (-62, -30, 18, 37), (-102, 20, 45, 51.5), (-18, -2, 24, 38))
    return any(x0 - 1.5 < q.x < x1 + 1.5 and y0 - 1.5 < q.y < y1 + 1.5 for x0, x1, y0, y1 in rooms)


trees = [tree(f"tree{i}", h, s, LEAVES[i % 3], 30 + i, f) for i, (h, s, f) in enumerate(((13, 7.5, 0.6), (16, 9.5, 0.7), (10, 5.0, 0.4), (12, 6.2, 0.5), (18, 10.5, 0.75), (8, 3.6, 0.3)))]


def clear(p, room):
    q = spin.transposed() @ p
    for axis in (q.x, q.y):
        if abs((axis - 62 + 85) % 170 - 85) < 7.5 + room:
            return False
    for at, _, turn, w, d in taken:
        r = Matrix.Rotation(-turn, 3, "Z") @ (p - at)
        if abs(r.x) < w / 2 + room and abs(r.y) < d / 2 + room:
            return False
    return True


count = 0
while count < (1500 if DRAFT else 7200):
    a, far = rng.uniform(0, math.tau), 17 + 660 * rng.random() ** 0.68
    p = Vector((far * math.cos(a), far * math.sin(a), 0))
    if noise.noise(p * 0.018) < (-0.32 if far < 120 else -0.18) or not clear(p, 3) or taken_near(p):
        continue
    s = rng.uniform(0.75, 1.15)
    put(rng.choice(trees), (p.x, p.y, ground), rng.uniform(0, 6.28), (s, s, s * rng.uniform(0.9, 1.1)))
    count += 1
# Street trees, lamps and cars follow the roads.
cars, post = [car(f"car{i}", c) for i, c in enumerate(CARS)], Mesh()
post.box(-0.07, 0.07, -0.07, 0.07, 0, 8, FRAME)
post.box(-0.07, 1.8, -0.07, 0.07, 7.9, 8, FRAME)
post.box(1.0, 1.9, -0.16, 0.16, 7.8, 7.9, LAMP)
post = post.done("post")
for i in range(-4, 5):
    c = i * 170 + 62
    for k in range(-56, 57):
        for upright in (False, True):
            for s in (-1, 1):
                line = k * 11 + rng.uniform(-1, 1)
                if abs((line - 62 + 85) % 170 - 85) < 11:
                    continue
                p = Vector((c + s * 11.5, line, 0)) if upright else Vector((line, c + s * 11.5, 0))
                q = spin @ p
                if q.length > 650:
                    continue
                if k % 3 == 0:
                    lamp = Vector((c + s * 7.2, line + 4, 0)) if upright else Vector((line + 4, c + s * 7.2, 0))
                    put(post, (*(spin @ lamp).xy, ground), TURN + (0 if upright else math.pi / 2) + (math.pi if s > 0 else 0))
                if rng.random() < 0.8 and clear(q + (q.normalized() * 0), -6):
                    z = rng.uniform(0.6, 0.85)
                    put(rng.choice(trees), (q.x, q.y, ground), rng.uniform(0, 6.28), (z, z, z))
                if rng.random() < 0.2:
                    lane = Vector((c + s * 2.9, line, 0)) if upright else Vector((line, c - s * 2.9, 0))
                    put(rng.choice(cars), (*(spin @ lane).xy, ground + 0.08), TURN + (math.pi / 2 if upright else 0) + (math.pi if s > 0 else 0))

for x, y in bays:
    if rng.random() < 0.62:
        q = spin @ Vector((x, y, 0))
        put(rng.choice(cars), (q.x, q.y, ground + 0.06), TURN + rng.choice((0, math.pi)))

camera = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "PANO"
camera.data.panorama_type = "EQUIRECTANGULAR"
camera.data.clip_end = 5000
camera.data.latitude_min, camera.data.latitude_max = math.radians(LOW), math.radians(HIGH)
camera.data.longitude_min, camera.data.longitude_max = -math.pi, math.pi
camera.rotation_euler = (math.pi / 2, 0, 0)

world = bpy.data.worlds.new("sky")
world.use_nodes = True
back = world.node_tree.nodes["Background"]
back.inputs["Color"].default_value = (0.86, 0.94, 1, 1)
scene.world = world
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.angle, sun.data.color = 4.6, 0.02, (1, 0.94, 0.84)
sun.rotation_euler = (math.radians(46), 0, math.radians(52))
scene.collection.objects.link(sun)

prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "HIP", "CUDA", "METAL"):
    try:
        prefs.compute_device_type = kind
    except TypeError:
        continue
    prefs.get_devices()
    if any(d.type == kind for d in prefs.devices):
        for d in prefs.devices:
            d.use = d.type == kind
        scene.cycles.device = "GPU"
        break
scene.render.engine = "CYCLES"
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.render.film_transparent = True
wide = 2048 if DRAFT else 8192
scene.render.resolution_x, scene.render.resolution_y = wide, round(wide * (HIGH - LOW) / 360)
scene.render.image_settings.color_mode = "RGBA"
OUT.mkdir(parents=True, exist_ok=True)


def take(name):
    """Render, and return the picture as rows of colour and cover."""
    path = Path(bpy.app.tempdir) / f"{name}.exr"
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path))
    data = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(image.size[1], image.size[0], 4)


def save(name, data, quality):
    image = bpy.data.images.new(name, data.shape[1], data.shape[0], alpha=True)
    image.alpha_mode = "STRAIGHT"
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(np.clip(data, 0, 1).astype(np.float32).ravel())
    path = OUT / f"{name}.webp"
    image.filepath_raw, image.file_format = str(path), "WEBP"
    image.save(filepath=str(path), quality=quality)
    print(f"{name}: {path.stat().st_size // 1024} KB")


back.inputs["Strength"].default_value = 0.6
scene.cycles.samples = 24 if DRAFT else 128
sun.hide_render = True
day = None if NIGHT else take("day")
sun.hide_render = False
back.inputs["Strength"].default_value = 0
scene.cycles.samples = 24 if DRAFT else 64
sunny = None if NIGHT else take("sunny")
# Far things fade into the sky behind them, so haze is kept as see-through.
haze = bpy.data.materials.new("haze")
haze.use_nodes = True
nodes, links = haze.node_tree.nodes, haze.node_tree.links
nodes.clear()
far, fade, glow, end = [nodes.new(f"ShaderNode{n}") for n in ("CameraData", "Math", "Emission", "OutputMaterial")]
fade.operation, fade.inputs[0].default_value = "POWER", math.exp(-1 / 1150)
links.new(far.outputs["View Distance"], fade.inputs[1])
links.new(fade.outputs[0], glow.inputs["Strength"])
links.new(glow.outputs[0], end.inputs["Surface"])
scene.view_layers[0].material_override = haze
scene.cycles.samples = 16
clearness = None if NIGHT else take("haze")
scene.view_layers[0].material_override = None
bpy.data.materials.remove(haze)
if not NIGHT:
    cover = np.maximum(day[..., 3:], 1e-4)
    colour = np.sqrt(np.clip(day[..., :3] / cover * 1.1, 0, 1))
    save("day", np.dstack([colour, clearness[..., 0]]), 80)
    share = np.array([0.2126, 0.7152, 0.0722])
    extra = np.clip((sunny[..., :3] @ share) / np.maximum(day[..., :3] @ share, 0.01) / SUNNY, 0, 1)
    # Half the size will do for where the shadows fall.
    extra = extra.reshape(extra.shape[0] // 2, 2, extra.shape[1] // 2, 2).mean(axis=(1, 3))
    save("sunny", np.dstack([extra, extra, extra, np.ones_like(extra)]), 76)


def at_home(m, base):
    """Light in a window: brighter towards its ceiling lamp, dimmer behind curtains, and different in every home."""
    nodes, links = m.node_tree.nodes, m.node_tree.links

    def sum_(kind, a, b=0.0, c=0.0):
        node = nodes.new("ShaderNodeMath")
        node.operation = kind
        for spot, value in zip(node.inputs, (a, b, c)):
            if isinstance(value, float):
                spot.default_value = value
            else:
                links.new(value, spot)
        return node.outputs[0]

    where = nodes.new("ShaderNodeNewGeometry")
    parts, folds = nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeTexNoise")
    links.new(where.outputs["Position"], parts.inputs[0])
    folds.inputs["Scale"].default_value = 1.3
    squash = nodes.new("ShaderNodeVectorMath")
    squash.operation, squash.inputs[1].default_value = "MULTIPLY", (1, 1, 0.12)
    links.new(where.outputs["Position"], squash.inputs[0])
    links.new(squash.outputs[0], folds.inputs["Vector"])
    home = sum_("FRACT", sum_("MULTIPLY", where.outputs["Random Per Island"], 57.31))
    power = sum_("MULTIPLY_ADD", sum_("POWER", home, 2.2), 1.7, 0.12)
    up = sum_("FRACT", sum_("DIVIDE", sum_("ADD", parts.outputs["Z"], UP - 3.6), 2.8))
    lamp = sum_("MULTIPLY_ADD", sum_("POWER", up, 1.6), 1.5, 0.35)
    cloth = sum_("MULTIPLY_ADD", sum_("GREATER_THAN", folds.outputs["Fac"], 0.5), 0.65, 0.4)
    return sum_("MULTIPLY", sum_("MULTIPLY", power, lamp), sum_("MULTIPLY", cloth, base))

back.inputs["Strength"].default_value = 0
sun.data.energy = 0
for m in bpy.data.materials:
    shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if m["glow"]:
        info, tint = m.node_tree.nodes.new("ShaderNodeNewGeometry"), m.node_tree.nodes.new("ShaderNodeValToRGB")
        # Some homes have warm lamps and some have white tubes, and each is as bright as it likes.
        tint.color_ramp.elements[0].color = (1, 0.55, 0.22, 1)
        tint.color_ramp.elements[1].color = (1, 0.92, 0.78, 1)
        m.node_tree.links.new(info.outputs["Random Per Island"], tint.inputs["Fac"])
        if m == LIT:
            m.node_tree.links.new(tint.outputs["Color"], shader.inputs["Emission Color"])
            m.node_tree.links.new(at_home(m, 0.9), shader.inputs["Emission Strength"])
        else:
            shader.inputs["Emission Color"].default_value = (1, 0.84, 0.62, 1)
            shader.inputs["Emission Strength"].default_value = 0.2 * m["glow"]
scene.cycles.samples = 24 if DRAFT else 160
save("lights", np.sqrt(np.clip(take("lights") * [1, 1, 1, 0] + [0, 0, 0, 1], 0, 1)), 90)
