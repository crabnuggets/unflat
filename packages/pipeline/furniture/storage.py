"""Wardrobes, shelves and cabinets."""

from furniture._joinery import carcass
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
