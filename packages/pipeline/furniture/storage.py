"""Wardrobes, shelves and cabinets."""

from furniture._joinery import books, carcass, front, pot
from kit import box, furniture, slot


def slatted_door(name, width, height, at, wood, pitch=32, slat=21):
    """A framed door of upright slats over a thin backing. `at` is the bottom centre of its back face."""
    x, y, z = at
    stile, rail = 34, 46
    box(f"{name}-back", (width - 8, 8, height - 8), (x, y - 5, z + 4), wood, radius=0, grain="z")
    for s in (-1, 1):
        box(f"{name}-stile{s}", (stile, 28, height), (x + s * (width - stile) / 2, y - 14, z), wood, radius=2, segments=2)
    for part, level in (("low", z), ("high", z + height - rail)):
        box(f"{name}-{part}", (width - 2 * stile, 28, rail), (x, y - 14, level), wood, radius=2, segments=2)
    clear = width - 2 * stile
    count = round(clear / pitch)
    step = clear / count
    for i in range(count):
        cx = x - clear / 2 + step * (i + 0.5)
        box(f"{name}-slat{i}", (slat, 16, height - 2 * rail), (cx, y - 16, z + rail), wood, radius=2.5, segments=1)


def plain_door(name, width, height, at, paint, wood, pull):
    """A flat sliding door with an oak edge that stands proud as a full-height pull on side `pull`."""
    x, y, z = at
    strip = 16
    box(f"{name}-panel", (width - strip, 24, height), (x - pull * strip / 2, y - 12, z), paint, radius=2, segments=2)
    box(f"{name}-pull", (strip - 1, 32, height), (x + pull * (width - strip) / 2, y - 16, z), wood, radius=3, segments=2)


def sliding_wardrobe(item, doors):
    """`doors` lists 'white' or 'slats' from left to right. They alternate between two tracks."""
    w, d, h = item.size
    white, fronts, wood = slot("carcass", "lacquer-white"), slot("fronts", "lacquer-warm"), slot("wood", "oak-light")
    board, plinth, head = 22, 70, 60
    carcass("case", (w, d, h), (0, 0, 0), white, board, base=False)
    box("plinth", (w - 2 * board, 20, plinth - 12), (0, -d / 2 + 40, 0), white, radius=1)
    box("track", (w - 2 * board, 96, 12), (0, -d / 2 + 50, plinth - 12), wood, radius=2)
    box("floor", (w - 2 * board, d - 110, 18), (0, 44, plinth - 18), white, radius=0)
    box("head", (w - 2 * board, 18, head), (0, -d / 2 + 9, h - board - head), white, radius=1.5)
    clear, overlap = w - 2 * board - 6, 34
    width = (clear + overlap * (len(doors) - 1)) / len(doors)
    height = h - board - plinth - 8
    for i, kind in enumerate(doors):
        x = -clear / 2 + width / 2 + i * (width - overlap)
        front_track = kind == "slats"
        y = -d / 2 + (50 if front_track else 88)
        # The front track runs below the head board, and the back one runs behind it.
        tall = height - head if front_track else height
        if kind == "slats":
            slatted_door(f"door{i}", width, tall, (x, y, plinth + 3), wood)
        else:
            plain_door(f"door{i}", width, tall, (x, y, plinth + 3), fronts, wood, pull=-1 if i == 0 else 1)


@furniture(
    id="wardrobe-slide-2400",
    name="Sliding wardrobe, 2.4 m",
    category="Wardrobes",
    size=(2400, 600, 2400),
    fits=["wardrobe"],
    note="Three sliding doors, two white and one of oak slats.",
)
def wardrobe_slide_2400(item):
    sliding_wardrobe(item, ["white", "slats", "white"])


@furniture(
    id="wardrobe-slide-1800",
    name="Sliding wardrobe, 1.8 m",
    category="Wardrobes",
    size=(1800, 600, 2400),
    fits=["wardrobe"],
    note="Two sliding doors, one white and one of oak slats.",
)
def wardrobe_slide_1800(item):
    sliding_wardrobe(item, ["white", "slats"])


def hinged_wardrobe(item, doors):
    """Tall doors under a row of loft doors. `doors` gives the opening side of each, -1 or 1."""
    w, d, h = item.size
    white, fronts, wood = slot("carcass", "lacquer-white"), slot("fronts", "lacquer-warm"), slot("pulls", "oak-light")
    door, plinth, loft, gap = 20, 80, 420, 3
    carcass("case", (w, d - door - 2, h - plinth), (0, (door + 2) / 2, plinth), white, 20)
    box("plinth", (w - 8, 20, plinth), (0, -d / 2 + 62, 0), wood, radius=1)
    for s in (-1, 1):
        box(f"plinth-side{s}", (20, d - 72, plinth), (s * (w / 2 - 14), 36, 0), wood, radius=1)
    width = (w - gap * (len(doors) - 1)) / len(doors)
    split = h - loft
    for i, opens in enumerate(doors):
        x = -w / 2 + width / 2 + i * (width + gap)
        for part, low, tall in (("tall", plinth + gap, split - plinth - 2 * gap), ("loft", split, loft)):
            box(f"{part}{i}", (width, door, tall), (x, -d / 2 + 13 + door / 2, low), fronts, radius=2, segments=2)
        edge = x + opens * (width / 2 - 9)
        box(f"pull{i}", (16, 22, 900), (edge, -d / 2 + 11, 760), wood, radius=4, segments=2)
        box(f"loft-pull{i}", (16, 22, 150), (edge, -d / 2 + 11, split + 12), wood, radius=4, segments=2)


@furniture(
    id="wardrobe-hinged-1500",
    name="Hinged wardrobe, 1.5 m",
    category="Wardrobes",
    size=(1500, 600, 2400),
    fits=["wardrobe"],
    note="Three tall doors with loft doors above.",
)
def wardrobe_hinged_1500(item):
    hinged_wardrobe(item, [1, -1, -1])


@furniture(
    id="wardrobe-hinged-1000",
    name="Hinged wardrobe, 1 m",
    category="Wardrobes",
    size=(1000, 600, 2400),
    fits=["wardrobe"],
    note="Two tall doors with loft doors above.",
)
def wardrobe_hinged_1000(item):
    hinged_wardrobe(item, [1, -1])


def storage_box(name, size, at, fabric, wood):
    """A lidded fabric box with a small oak tab."""
    w, d, h = size
    x, y, z = at
    box(f"{name}-body", (w - 6, d - 6, h - 34), (x, y, z), fabric, radius=6, segments=2)
    box(f"{name}-lid", (w, d, 38), (x, y, z + h - 38), fabric, radius=6, segments=2)
    box(f"{name}-tab", (44, 5, 16), (x, y - d / 2 - 1, z + h * 0.45), wood, radius=2, segments=1)


JAR = [(38, 0), (52, 14), (58, 50), (50, 92), (30, 112), (28, 122)]
BOTTLE = [(30, 0), (40, 12), (42, 60), (30, 108), (13, 138), (12, 178), (16, 186)]
BOWL = [(34, 0), (38, 6), (66, 30), (84, 58), (88, 74)]


def open_shelves(item, levels, bays):
    """Rounded posts joined by shelves at `levels`, the height of the top of each board."""
    w, d, h = item.size
    wood = slot("frame", "oak-light")
    post, board = 28, 22
    for i in range(bays + 1):
        x = -w / 2 + post / 2 + i * (w - post) / bays
        for y in (-1, 1):
            box(f"post{i}{y}", (post, post, h), (x, y * (d - post) / 2, 0), wood, radius=7, grain="z")
        for n, level in enumerate(levels):
            box(f"bearer{i}{n}", (16, d - 2 * post + 4, 26), (x, 0, level - board - 24), wood, radius=3, segments=1)
    for n, level in enumerate(levels):
        # Each shelf sits between the posts, with a lip at the back that also stops the frame racking.
        box(f"shelf{n}", (w - 2 * post + 2, d - 6, board), (0, 0, level - board), wood, radius=4)
        for s in (-1, 1):
            box(f"end{n}{s}", (post - 4, d - 2 * post + 2, board), (s * (w - post) / 2, 0, level - board), wood, radius=0)
        box(f"lip{n}", (w - 2 * post + 2, 12, min(46, h - level + 2)), (0, d / 2 - 12, level - 2), wood, radius=4, segments=2)


@furniture(
    id="shelf-oak-open",
    name="Open oak shelves",
    category="Storage",
    size=(800, 320, 1800),
    fits=["shelving"],
    note="Five shelves, styled with books, boxes and ceramics.",
)
def shelf_oak_open(item):
    levels = [130, 520, 890, 1240, 1570]
    open_shelves(item, levels, bays=1)
    wood, linen = slot("frame", "oak-light"), slot("boxes", "linen-oatmeal")
    paper, stone = slot("books", "paper"), slot("ceramics", "ceramic-stone")
    spines = [paper, linen, paper, stone, paper]
    for x in (-178, 178):
        storage_box(f"box{x}", (320, 250, 210), (x, -8, levels[0]), linen, wood)
    books("low", [34, 26, 40, 22, 30, 36, 24], (-330, -80, levels[1]), spines, lean=9)
    pot("jar", JAR, (225, 0, levels[1]), stone)
    storage_box("small", (250, 200, 130), (-200, 0, levels[2]), linen, wood)
    pot("bowl", BOWL, (150, -10, levels[2]), stone)
    books("high", [28, 36, 24, 32, 26], (110, -80, levels[3]), spines)
    pot("bottle", BOTTLE, (-180, 10, levels[3]), stone)
    pot("cup", [(28, 0), (34, 8), (36, 60), (35, 74)], (-80, -20, levels[3]), stone, wall=4)
    pot("vase", [(r * 1.25, z * 1.1) for r, z in JAR], (-190, 0, levels[4]), stone)
    for i, (bw, bd, bh) in enumerate(((240, 180, 26), (215, 160, 20))):
        box(f"flat{i}", (bw, bd, bh), (150, -10, levels[4] + i * 26), paper, radius=2, rot=(0, 0, i * 6), segments=1)


@furniture(
    id="shelf-oak-low",
    name="Low oak shelves",
    category="Storage",
    size=(1200, 320, 850),
    fits=["shelving"],
    surface=820,
    note="Three shelves in two bays.",
)
def shelf_oak_low(item):
    levels = [120, 480, 820]
    open_shelves(item, levels, bays=2)
    wood, linen = slot("frame", "oak-light"), slot("boxes", "linen-oatmeal")
    paper, stone = slot("books", "paper"), slot("ceramics", "ceramic-stone")
    spines = [paper, linen, paper, stone, paper]
    for x in (-430, -165, 430):
        storage_box(f"box{x}", (245, 250, 200), (x, -8, levels[0]), linen, wood)
    pot("pot", [(r * 1.4, z * 1.4) for r, z in JAR], (165, 0, levels[0]), stone)
    books("left", [34, 26, 40, 22, 30, 36, 24, 30], (-540, -80, levels[1]), spines, lean=9)
    pot("bowl", BOWL, (-140, -10, levels[1]), stone)
    storage_box("small", (260, 210, 140), (180, 0, levels[1]), linen, wood)
    books("right", [28, 36, 24, 32], (400, -80, levels[1]), spines)


@furniture(
    id="cabinet-tall-white",
    name="Tall white cabinet",
    category="Storage",
    size=(800, 400, 2000),
    fits=["shelving"],
    note="Doors below, open oak niches above.",
)
def cabinet_tall_white(item):
    w, d, h = item.size
    white, fronts, wood = slot("carcass", "lacquer-white"), slot("fronts", "lacquer-warm"), slot("niches", "oak-light")
    stone = slot("ceramics", "ceramic-stone")
    board, plinth, split, liner = 20, 70, 980, 16
    carcass("case", (w, d, h - plinth), (0, 0, plinth), white, board)
    box("plinth", (w - 30, d - 60, plinth), (0, 15, 0), wood, radius=2)
    inside = w - 2 * board
    low, tall = split, h - board - split
    for s in (-1, 1):
        box(f"liner{s}", (liner, d - 26, tall), (s * (inside - liner) / 2, -5, low), wood, radius=1, grain="z", segments=1)
    shelves = [low, low + 370, low + 690, h - board - liner]
    for i, level in enumerate(shelves):
        box(f"shelf{i}", (inside - 2 * liner, d - 26, liner), (0, -5, level), wood, radius=1, segments=1)
    box("niche-back", (inside - 2 * liner, 6, tall), (0, d / 2 - 21, low), wood, radius=0)
    box("divider", (liner, d - 36, 320 - liner), (70, -6, low + 370 + liner), wood, radius=1, grain="z", segments=1)
    door_h = split - plinth - board - 6
    for s in (-1, 1):
        width = (inside - 9) / 2
        front(f"door{s}", width, door_h, (s * (width + 3) / 2, -d / 2 + 34, plinth + board + 3), fronts, 20)
        box(f"pull{s}", (14, 22, 240), (s * 15, -d / 2 + 13, split - 300), wood, radius=4, segments=2)
    spines = [white, stone, white, white]
    first, second, third = [level + liner for level in shelves[:3]]
    pot("jar", [(r * 1.3, z * 1.3) for r, z in JAR], (-190, 0, first), stone)
    books("low", [30, 24, 38, 26, 34], (90, -80, first), spines, lean=8)
    pot("bottle", BOTTLE, (210, 10, second), stone)
    books("mid", [26, 34, 22, 30, 36, 24], (-330, -80, second), spines)
    pot("bowl", BOWL, (-60, -10, third), stone)


@furniture(
    id="wall-cabinet-white",
    name="White wall cupboard",
    category="Storage",
    size=(1200, 320, 600),
    fits=["wall-cabinet"],
    mount="wall",
    note="Three doors over an oak base board.",
)
def wall_cabinet_white(item):
    w, d, h = item.size
    white, fronts, wood = slot("carcass", "lacquer-white"), slot("fronts", "lacquer-warm"), slot("base", "oak-light")
    base, door, finger = 24, 20, 16
    box("base", (w, d, base), (0, -d / 2, 0), wood, radius=4)
    carcass("case", (w, d - door - 8, h - base), (0, -(d - door - 8) / 2, base), white, 18)
    count, gap = 3, 3
    width = (w - gap * (count - 1)) / count
    for i in range(count):
        x = -w / 2 + width / 2 + i * (width + gap)
        # The doors stop short of the base board, which leaves room for fingers.
        front(f"door{i}", width, h - base - finger, (x, -d + 6 + door, base + finger), fronts, door)
