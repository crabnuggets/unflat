"""Make the app's own textures in apps/web/public/textures.

blender --background --factory-startup --python packages/pipeline/textures.py -- [--sources DIR] [name ...]

Each texture is three square pictures that repeat without a seam:
  color    near white, so a finish's own colour decides how light or warm it looks
  normal   which way the surface leans, with green pointing up
  surface  red: shade in the gaps, green: roughness against the finish's own (half is unchanged), blue: height

Weaves, loops, paint and paper are drawn by the code here. Wood needs real grain, so it starts from
photographs: veneers by Poly Haven (CC0), saved as `<asset>_Diffuse.jpg`, `<asset>_Rough.jpg` and
`<asset>_nor_gl.jpg` in --sources.
"""

import argparse
import sys
from pathlib import Path

import bpy
import numpy as np

OUT = Path(__file__).resolve().parents[2] / "apps" / "web" / "public" / "textures"


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def encoded(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def load(path, size):
    """A picture as rows from the top, scaled to `size` pixels square, 0 to 1 as stored."""
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    if image.size[0] != size:
        image.scale(size, size)
    data = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(size, size, 4)[::-1, :, :3].astype(np.float64)


def save(name, kind, data, quality):
    size = data.shape[0]
    image = bpy.data.images.new(f"{name}-{kind}", size, size)
    image.colorspace_settings.name = "Non-Color"
    out = np.ones((size, size, 4), np.float32)
    out[:, :, :3] = np.clip(data, 0, 1)[::-1]
    image.pixels.foreach_set(out.ravel())
    path = OUT / name / f"{kind}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    image.filepath_raw = str(path)
    image.file_format = "WEBP"
    image.save(filepath=str(path), quality=quality)
    print(f"{name}/{kind}: {path.stat().st_size // 1024} KB")


def write(name, colour, height, metres, *, rough=0.5, shade=None, normal=None, quality=(86, 84, 78)):
    """`colour` is linear, `height` in metres, `metres` the width one copy covers."""
    size = colour.shape[0]
    if normal is None:
        pixel = metres / size
        across = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * pixel)
        down = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * pixel)
        normal = np.dstack([-across, down, np.ones_like(height)])
        normal /= np.linalg.norm(normal, axis=2, keepdims=True)
        normal = normal * 0.5 + 0.5
    span = np.ptp(height) or 1
    surface = np.dstack([np.ones_like(height) if shade is None else shade, np.broadcast_to(rough, height.shape), (height - height.min()) / span])
    save(name, "color", encoded(colour), quality[0])
    save(name, "normal", normal, quality[1])
    save(name, "surface", surface, quality[2])


def blur(a, across, down=None):
    """Soften by about this many pixels, wrapping at the edges."""
    down = across if down is None else down
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])[None]
    keep = np.exp(-2 * np.pi**2 * ((fx * across) ** 2 + (fy * down) ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * keep, a.shape)


def cloud(rng, size, across, down=None):
    """Smooth random patches this many pixels wide, with a mean of 0 and a spread of 1."""
    a = blur(rng.standard_normal((size, size)), across, down)
    return (a - a.mean()) / a.std()


def linen(size=2048, metres=0.6):
    """Heavy upholstery linen: plain weave, with yarns of uneven thickness and tone."""
    rng = np.random.default_rng(3)
    yarns = 440
    at = np.arange(size) / size * yarns

    def threads(axis):
        """Height and tone of the threads running along `axis`, before they pass over and under."""
        # Position drifts a little along each thread, so rows are not ruler straight.
        drift = cloud(rng, size, 70, 5)
        lane = at[:, None] + drift * 0.13
        n = np.floor(lane).astype(int) % yarns
        off = lane - np.floor(lane) - 0.5
        thick = 0.88 + 0.04 * rng.standard_normal(yarns)[n]
        slub = cloud(rng, size, 55, 1.6)
        thick = np.clip(thick + 0.07 * np.maximum(slub - 0.9, 0) + 0.05 * cloud(rng, size, 24, 2), 0.5, 1.5)
        round_ = np.sqrt(np.clip(1 - (off / (0.56 * thick)) ** 2, 0, 1)) * thick
        tone = 1 + 0.006 * rng.standard_normal(yarns)[n] + 0.012 * cloud(rng, size, 9, 1.2) + 0.01 * np.maximum(slub - 1.2, 0)
        return (round_, tone, n) if axis == 1 else (round_.T, tone.T, n.T)

    weft, weft_tone, row = threads(1)
    warp, warp_tone, column = threads(0)
    x, y = at[None, :], at[:, None]
    # Over one, under one.
    phase = ((row + column) % 2) * 2 - 1
    bump = np.sin(np.pi * (x % 1)) * np.sin(np.pi * (y % 1))
    over = phase * bump
    top_weft, top_warp = weft * (0.72 + 0.42 * over), warp * (0.72 - 0.42 * over)
    above = top_weft > top_warp
    high = np.maximum(top_weft, top_warp)
    tone = np.where(above, weft_tone, warp_tone * 0.985)
    fuzz = cloud(rng, size, 1.1)
    height = (blur(high, 0.7) + 0.05 * fuzz) * 0.00042
    gap = np.clip((high - 0.25) / 0.75, 0, 1)
    tone = tone * (0.8 + 0.2 * gap) * (1 + 0.012 * fuzz) * (1 + 0.022 * cloud(rng, size, 160))
    colour = (tone / tone.mean() * 0.95)[..., None] * np.ones(3)
    # Darker yarns are also a little warmer, as undyed flax is.
    colour *= 1 + (1 - tone / tone.mean())[..., None] * np.array([0.12, 0, -0.25])
    write("linen", colour, height, metres, shade=0.62 + 0.38 * gap, rough=0.5 + 0.02 * fuzz)


def wool(size=2048, metres=0.64):
    """Looped wool pile in loose rows, as on a hand-tufted rug."""
    rng = np.random.default_rng(8)
    rows, columns = 66, 92
    height = np.zeros((size, size))
    tone = np.ones((size, size))
    ply = np.zeros((size, size))
    step_y, step_x = size / rows, size / columns
    reach = int(step_x * 1.5)
    dy, dx = np.mgrid[-reach : reach + 1, -reach : reach + 1].astype(float)
    # Rows are tufted by hand, so they wander.
    wander = cloud(rng, 256, 26)[np.ix_(np.arange(rows) * 256 // rows, np.arange(columns) * 256 // columns)] * 0.4
    order = [(r, c) for r in range(rows) for c in range(columns)]
    rng.shuffle(order)
    for r, c in order:
        cy = (r + 0.5 + wander[r, c] + rng.normal(0, 0.15)) * step_y
        cx = (c + 0.5 * (r % 2) + rng.normal(0, 0.16)) * step_x
        angle = rng.normal(0.35 if r % 2 else -0.35, 0.42)
        long, wide = step_x * rng.uniform(0.56, 0.98), step_y * rng.uniform(0.46, 0.7)
        oy, ox = dy - (cy % 1), dx - (cx % 1)
        u = (ox * np.cos(angle) + oy * np.sin(angle)) / long
        v = (-ox * np.sin(angle) + oy * np.cos(angle)) / wide
        rise = np.sqrt(np.clip(1 - np.abs(u) ** 2.4 - np.abs(v) ** 2.2, 0, 1)) * rng.uniform(0.66, 1.12)
        ys, xs = (np.arange(-reach, reach + 1) + int(cy)) % size, (np.arange(-reach, reach + 1) + int(cx)) % size
        spot = np.ix_(ys, xs)
        new = rise > height[spot]
        height[spot] = np.where(new, rise, height[spot])
        tone[spot] = np.where(new, rng.normal(1, 0.035), tone[spot])
        # Two twisted plies show as slanting lines.
        ply[spot] = np.where(new, np.sin(u * 8 + v * 6 + rng.uniform(0, 6)), ply[spot])
    fuzz = cloud(rng, size, 1.0)
    fibre = cloud(rng, size, 2.5, 0.8)
    # Loose fibres stand off the yarn and cross from loop to loop.
    stray = np.zeros((size, size))
    for _ in range(9000):
        long = int(rng.uniform(18, 70))
        turn = np.cumsum(rng.normal(0, 0.09, long)) + rng.uniform(0, 6.283)
        xs, ys = rng.uniform(0, size) + np.cumsum(np.cos(turn)), rng.uniform(0, size) + np.cumsum(np.sin(turn))
        np.add.at(stray, (ys.astype(int) % size, xs.astype(int) % size), rng.uniform(0.3, 1))
    stray = np.minimum(blur(np.minimum(stray, 1.2), 0.6) * 1.6, 1)
    soft = blur(height, 1.2)
    relief = (soft + ply * 0.075 * (soft > 0.2) + 0.03 * fuzz + 0.025 * fibre + 0.09 * stray) * 0.0036
    gap = np.clip(blur(height, 2.5) / 0.85, 0, 1) ** 0.9
    tone = tone * (0.8 + 0.2 * gap) * (1 + 0.035 * ply * (soft > 0.2)) * (1 + 0.02 * fuzz + 0.03 * fibre + 0.035 * cloud(rng, size, 130)) + 0.1 * stray
    colour = (tone / tone.mean() * 0.95)[..., None] * np.ones(3)
    colour *= 1 + (1 - tone / tone.mean())[..., None] * np.array([0.12, 0.03, -0.1])
    write("wool", colour, relief, metres, shade=0.55 + 0.45 * gap)


def boucle(size=2048, metres=0.34):
    """Bouclé: a loose tangle of small curls of yarn, no two alike."""
    rng = np.random.default_rng(21)
    dot = size / metres / 1000  # pixels in a mm
    height, tone = np.zeros((size, size)), np.ones((size, size))
    reach = int(4.6 * dot)
    dy, dx = np.mgrid[-reach : reach + 1, -reach : reach + 1] / dot
    curls = []
    for _ in range(90):
        # An open ring, squashed and bent, that rises out of the cloth and dives back in.
        r, squash, turn = rng.uniform(1.0, 2.5), rng.uniform(0.6, 1), rng.uniform(0, 6.283)
        u, v = dx * np.cos(turn) + dy * np.sin(turn), (-dx * np.sin(turn) + dy * np.cos(turn)) / squash
        angle = np.arctan2(v, u)
        far = np.hypot(u, v) - r * (1 + 0.14 * np.sin(2 * angle + rng.uniform(0, 6)) + 0.09 * np.sin(3 * angle + rng.uniform(0, 6)))
        yarn = rng.uniform(0.62, 0.95)
        across = far / yarn
        climb = 0.5 + 0.5 * np.cos(angle * rng.uniform(0.75, 1))
        body = np.sqrt(np.clip(1 - across**2, 0, 1))
        twist = np.sin(angle * r * 5.5 + across * 2.2)
        curls.append(np.where(body > 0, body * (0.42 + 0.58 * climb) + 0.05 * twist * body, 0))
    # Every spot is covered several times over, so no backing shows.
    count = 15000
    for n in range(count):
        cy, cx = rng.integers(size, size=2)
        spot = np.ix_((np.arange(-reach, reach + 1) + cy) % size, (np.arange(-reach, reach + 1) + cx) % size)
        curl = curls[rng.integers(len(curls))]
        rise = np.where(curl > 0, curl * rng.uniform(0.8, 1.05) + 0.25 * n / count, 0)
        new = rise > height[spot]
        height[spot] = np.where(new, rise, height[spot])
        tone[spot] = np.where(new, rng.normal(1, 0.022), tone[spot])
    fuzz, fibre = cloud(rng, size, 1.0), cloud(rng, size, 2.2, 0.8)
    soft = blur(height, 1.3)
    # Curls bunch up here and lie flat there.
    bunch = cloud(rng, size, 38)
    relief = (soft + 0.03 * fuzz + 0.03 * fibre + 0.1 * bunch) * 0.0014
    gap = np.clip((soft - 0.45) / 0.65, 0, 1)
    tone = tone * (0.9 + 0.1 * gap) * (1 + 0.018 * fuzz + 0.02 * fibre + 0.012 * cloud(rng, size, 120))
    colour = (tone / tone.mean() * 0.95)[..., None] * np.ones(3)
    colour *= 1 + (1 - tone / tone.mean())[..., None] * np.array([0.12, 0.03, -0.12])
    write("boucle", colour, relief, metres, shade=0.76 + 0.24 * gap)


def terry(size=2048, metres=0.24):
    """Towelling: short loops of soft cotton in loose rows, which bunch up and lean every way."""
    rng = np.random.default_rng(17)
    dot = size / metres / 1000  # pixels in a mm
    rows, columns = 150, 136
    step_y, step_x = size / rows, size / columns
    height, tone = np.zeros((size, size)), np.ones((size, size))
    reach = int(2.1 * dot)
    dy, dx = np.mgrid[-reach : reach + 1, -reach : reach + 1] / dot
    loops = []
    for _ in range(140):
        # From above, a loop is a short bent bean of two twisted strands that rises at one end.
        turn, long, wide = rng.uniform(0, 3.142), rng.uniform(0.6, 1.0), rng.uniform(0.36, 0.52)
        u = (dx * np.cos(turn) + dy * np.sin(turn)) / long
        v = (-dx * np.sin(turn) + dy * np.cos(turn) + rng.uniform(-0.6, 0.6) * u**2) / wide
        body = np.sqrt(np.clip(1 - np.abs(u) ** 2.6 - v**2, 0, 1))
        loops.append(np.where(body > 0, body * (0.8 + 0.2 * u * rng.choice([-1, 1])) + 0.07 * np.sin(u * 9 + v * 2.5) * body, 0))
    # Two loops for each place, so that no backing shows. The second lies on the first.
    lean = [cloud(rng, 256, 9) for _ in range(2)]
    for layer in range(2):
        order = [(r, c) for r in range(rows) for c in range(columns)]
        rng.shuffle(order)
        for r, c in order:
            # Neighbours lean the same way, as a towel dries.
            ly, lx = [k[r * 256 // rows, c * 256 // columns] * 0.3 for k in lean]
            cy = int((r + 0.5 * layer + ly + rng.normal(0, 0.24)) * step_y)
            cx = int((c + 0.5 * ((r + layer) % 2) + lx + rng.normal(0, 0.24)) * step_x)
            spot = np.ix_((np.arange(-reach, reach + 1) + cy) % size, (np.arange(-reach, reach + 1) + cx) % size)
            loop = loops[rng.integers(len(loops))]
            rise = np.where(loop > 0, loop * rng.uniform(0.6, 1.05) + 0.3 * layer, 0)
            new = rise > height[spot]
            height[spot] = np.where(new, rise, height[spot])
            tone[spot] = np.where(new, rng.normal(1, 0.016), tone[spot])
    fuzz, fibre = cloud(rng, size, 1.0), cloud(rng, size, 2.2, 0.8)
    soft = blur(height, 1.2)
    # Clumps a few loops wide are what still shows from across a room.
    clump = cloud(rng, size, 1.5 * dot) + 0.8 * cloud(rng, size, 3.5 * dot)
    relief = (soft + 0.03 * fuzz + 0.03 * fibre + 0.2 * clump) * 0.0006
    gap = np.clip((soft - 0.35) / 0.65, 0, 1)
    tone = tone * (0.9 + 0.1 * gap) * (1 + 0.014 * fuzz + 0.014 * fibre + 0.012 * clump)
    colour = (tone / tone.mean() * 0.95)[..., None] * np.ones(3)
    colour *= 1 + (1 - tone / tone.mean())[..., None] * np.array([0.1, 0.03, -0.1])
    write("terry", colour, relief, metres, shade=0.7 + 0.3 * gap)


def paint(size=2048, metres=1.8):
    """Emulsion rolled on by hand over skimmed plaster: a fine stipple on a wall that is not quite flat."""
    rng = np.random.default_rng(5)
    stipple = np.tanh(cloud(rng, size, 2.1) * 0.9) + 0.6 * cloud(rng, size, 4.4) + 0.3 * cloud(rng, size, 1.1)
    strokes = cloud(rng, size, 60, 330)
    height = stipple * 0.000055 + cloud(rng, size, 85) * 0.00034 + cloud(rng, size, 260) * 0.0007
    colour = (1 + 0.006 * stipple + 0.003 * strokes + 0.005 * cloud(rng, size, 240))[..., None] * np.full(3, 0.985)
    write("paint", colour, height, metres, rough=0.5 - 0.012 * stipple - 0.012 * strokes, quality=(92, 90, 80))


def paper(size=1024, metres=0.42):
    """Washi: long mulberry fibres caught in a thin, cloudy sheet."""
    rng = np.random.default_rng(12)
    sheet = np.zeros((size, size))
    for _ in range(1500):
        x, y, way = rng.uniform(0, size), rng.uniform(0, size), rng.uniform(0, 6.283)
        long, weight = int(rng.uniform(50, 260)), rng.uniform(0.25, 1)
        turn = np.cumsum(rng.normal(0, 0.035, long)) + way
        xs, ys = x + np.cumsum(np.cos(turn)), y + np.cumsum(np.sin(turn))
        np.add.at(sheet, (ys.astype(int) % size, xs.astype(int) % size), weight)
    sheet = np.minimum(blur(np.minimum(sheet, 1.5), 0.75) * 1.7, 1.6)
    formation = cloud(rng, size, 9) * 0.5 + cloud(rng, size, 28) * 0.7
    tone = 1 - 0.13 * sheet - 0.022 * formation + 0.01 * cloud(rng, size, 1.2)
    colour = (tone / np.percentile(tone, 90) * 0.97)[..., None] * np.ones(3)
    colour *= 1 - (0.1 * sheet)[..., None] * np.array([0, 0.25, 0.8])
    height = sheet * 0.00006 + formation * 0.00005 + cloud(rng, size, 70) * 0.0007
    write("paper", colour, height, metres, quality=(88, 84, 70))


def veneer(sources, name, size, level):
    """Grain without the photograph's own colour: tone around 1, a trace of its tint, roughness and normal."""
    colour = linear(load(sources / f"{name}_Diffuse.jpg", size))
    # Uneven light in the photograph would show as the pattern repeats.
    wide = np.dstack([blur(colour[..., i], size / 7) for i in range(3)])
    colour = colour / wide
    grey = colour @ np.array([0.2126, 0.7152, 0.0722])
    tint = colour / grey[..., None]
    rough = load(sources / f"{name}_Rough.jpg", size)[..., 0]
    normal = load(sources / f"{name}_nor_gl.jpg", size) * 2 - 1
    return grey**level, tint, rough - rough.mean(), normal


def oak(sources, size=2048):
    """Furniture oak, 1 m wide: open pores and soft cathedral grain, running along U."""
    rng = np.random.default_rng(2)
    grey, tint, rough, normal = veneer(sources, "silver_oak_veneer_01", size, 1.2)
    pores, _, pore_rough, pore_normal = veneer(sources, "oak_veneer_02", size, 1.0)
    # Short dark pores are what tell oak from other pale woods.
    streaks = cloud(rng, size, 17, 0.6)
    band = np.clip(0.55 + 0.45 * cloud(rng, size, 500, 26), 0, 1)
    pore = np.clip(streaks - 1.35, 0, 1.2) * band
    tone = grey * (1 + (pores - 1) * 0.9) * (1 - 0.17 * pore) * (1 + 0.018 * cloud(rng, size, 300, 40))
    # The veneer has greyish green streaks of its own, which look like dirt under warm light.
    colour = (tone / tone.mean() * 0.86)[..., None] * (1 + (tint - 1) * 0.1)
    colour *= 1 + (1 - np.clip(tone / tone.mean(), 0, 2))[..., None] * np.array([0.16, 0, -0.26])
    normal[..., :2] = normal[..., :2] * 0.6 + pore_normal[..., :2] * 0.8
    normal[..., 1] += (np.roll(pore, -1, 0) - np.roll(pore, 1, 0)) * -0.35
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    # Wood from one tree is lighter in some places than others, which is what tells glued-up boards apart. Each
    # eighth of the picture across the grain has a tone of its own, so a board can be cut from one of them.
    tones = np.array([0.7, -0.9, 0.2, 1.0, -0.4, 0.5, -1.0, -0.1])
    drift = blur(np.repeat(np.repeat(tones, size // 8)[:, None], size, 1), 1, 22) + 0.25 * cloud(rng, size, 420, 62)
    colour *= (1 + 0.075 * drift)[..., None] * (1 + 0.022 * drift[..., None] * np.array([-0.2, 0, 1]))
    # Pale wood keeps its lines, so nothing may reach white.
    colour = np.where(colour > 0.84, 0.84 + 0.14 * np.tanh((colour - 0.84) / 0.14), colour)
    height = tone - pore
    write("oak", colour, height, 1.0, rough=0.5 + rough * 0.35 + pore_rough * 0.3 + pore * 0.12, shade=1 - 0.3 * np.clip(pore, 0, 1), normal=normal * 0.5 + 0.5)


def planks(sources, size=2048, metres=2.28, rows=12):
    """Oak floorboards 190 mm wide with a fine bevel, each cut from its own part of a veneer."""
    rng = np.random.default_rng(21)
    cuts = [veneer(sources, name, 1024, level) for name, level in (("oak_veneer_05", 1.05), ("silver_oak_veneer_01", 1.45), ("oak_veneer_02", 1.4))]
    pixel = metres / size
    tone, tint = np.ones((size, size)), np.ones((size, size, 3))
    rough, normal = np.zeros((size, size)), np.zeros((size, size, 3))
    edge = np.full((size, size), 1.0)
    streaks = cloud(rng, size, 14, 0.62)
    tops = [round(i * size / rows) for i in range(rows + 1)]
    last = 0.0
    for r in range(rows):
        # Joints in neighbouring rows stay well apart. One board a row runs right across the seam.
        last = (last + rng.uniform(0.28, 0.72)) % 1
        first, second = last, last + rng.uniform(0.42, 0.58)
        ys = np.arange(tops[r], tops[r + 1])
        for start, stop in ((first, second), (second, first + 1)):
            xs = np.arange(round(start * size), round(stop * size))
            grey, colour, r_map, n_map = cuts[rng.choice(3, p=[0.6, 0.12, 0.28])]
            side = grey.shape[0]
            v0, u0, flip = rng.integers(side), rng.integers(side), rng.choice([-1, 1])
            vs = (v0 + flip * ((ys - ys[0]) * pixel * side)).astype(int) % side
            us = (u0 + (xs - xs[0]) * pixel * side * 0.92).astype(int) % side
            spot, cut = np.ix_(ys, xs % size), np.ix_(vs, us)
            tone[spot] = grey[cut] * (1 + rng.normal(0, 0.055))
            warm = rng.normal(0, 0.007)
            tint[spot] = (1 + (colour[cut] - 1) * 0.35) * np.array([1 + warm, 1, 1 - warm * 1.8])
            rough[spot] = r_map[cut] + rng.normal(0, 0.06)
            normal[spot] = n_map[cut] * np.array([1, flip, 1])
            # Distance in mm to the nearest edge of this board.
            across = np.minimum(ys - ys[0] + 0.5, ys[-1] - ys + 0.5)[:, None]
            along = np.minimum(xs - xs[0] + 0.5, xs[-1] - xs + 0.5)[None]
            edge[spot] = np.minimum(across, along) * pixel * 1000
    pore = np.clip(streaks - 1.5, 0, 1.2) * np.clip(0.5 + 0.5 * cloud(rng, size, 200, 14), 0, 1)
    groove = np.clip(1 - edge / 1.7, 0, 1)
    tone = tone * (1 - 0.22 * pore) * (1 + 0.012 * cloud(rng, size, 120, 60)) * (1 - 0.62 * groove * np.clip(0.75 + 0.35 * cloud(rng, size, 60), 0.25, 1.2))
    colour = (tone / tone.mean() * 0.86)[..., None] * tint
    colour *= 1 + (1 - np.clip(tone / tone.mean(), 0, 2))[..., None] * np.array([0.12, 0, -0.25])
    bevel = -np.clip(1 - edge / 3.4, 0, 1) * 0.0011
    dx = (np.roll(bevel, -1, 1) - np.roll(bevel, 1, 1)) / (2 * pixel)
    dy = (np.roll(bevel, -1, 0) - np.roll(bevel, 1, 0)) / (2 * pixel)
    normal[..., 0] -= dx
    normal[..., 1] += dy
    # Boards cup slightly, which breaks up long reflections.
    normal[..., 1] += np.repeat(rng.normal(0, 0.004, rows), np.diff(tops))[:, None]
    normal[..., 2] = np.maximum(normal[..., 2], 0.2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    write("planks", colour, bevel, metres, rough=0.5 + rough * 0.4 + 0.2 * groove + 0.1 * pore + 0.35 * np.clip(1 - tone / tone.mean(), -0.25, 0.4), shade=1 - 0.6 * groove, normal=normal * 0.5 + 0.5)


if __name__ == "__main__":
    drawn, cut = [linen, wool, boucle, terry, paint, paper], [oak, planks]
    parser = argparse.ArgumentParser()
    parser.add_argument("names", nargs="*")
    parser.add_argument("--sources", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    for make in drawn + cut:
        if args.names and make.__name__ not in args.names:
            continue
        if make in drawn:
            make()
        elif args.sources:
            make(args.sources)
        else:
            print(f"{make.__name__}: skipped, as it needs --sources")
