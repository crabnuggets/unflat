"""Desks, office chairs and things that go on or above a desk."""

from furniture._joinery import front, leg, rect_top
from kit import box, furniture, slot


def drawer_box(name, width, depth, height, at, frame, fronts, drawers=1):
    """A shallow oak case under a desk top. `at` is the bottom centre of its front face."""
    x, y, z = at
    board = 16
    middle = y + depth / 2
    for s in (-1, 1):
        box(f"{name}-side{s}", (board, depth, height), (x + s * (width - board) / 2, middle, z), frame, radius=1.5)
    box(f"{name}-base", (width - 2 * board, depth - 2, board), (x, middle + 1, z), frame, radius=1)
    box(f"{name}-back", (width - 2 * board, board, height - board), (x, y + depth - board / 2, z + board), frame, radius=0)
    gap = 3
    each = (width - 2 * board - gap * (drawers + 1)) / drawers
    for i in range(drawers):
        cx = x - width / 2 + board + gap + each / 2 + i * (each + gap)
        front(f"{name}-front{i}", each, height - board - 2 * gap, (cx, y + 20, z + board + gap), fronts, 18, scoop=(130, 20))
        box(f"{name}-tray{i}", (each - 14, depth - 60, 8), (cx, middle, z + board + gap + 4), frame, radius=0)


@furniture(
    id="desk-oak",
    name="Oak desk",
    category="Desks",
    size=(1400, 700, 740),
    fits=["desk"],
    surface=740,
    note="One shallow drawer, on the right.",
)
def desk_oak(item):
    w, d, h = item.size
    wood, fronts = slot("frame", "oak-light"), slot("fronts", "lacquer-white")
    top = 25
    rect_top("top", w, d, top, h, wood, corner=22, under=12)
    under = h - top
    x, y = w / 2 - 66, d / 2 - 60
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(f"leg{sx}{sy}", (sx * x, sy * y, under), (sx * (x + 30), sy * (y + 26), 0), 54, 30, wood, end=2)
    rail = 60
    box("back", (2 * x, 20, rail), (0, y, under - rail), wood, radius=3)
    for s in (-1, 1):
        box(f"side{s}", (20, 2 * y, rail), (s * x, 0, under - rail), wood, radius=3)
    drawer = 560
    left = x - 10 - drawer
    box("rail", (left + x, 20, rail), ((left - x) / 2, -y + 6, under - rail), wood, radius=3)
    drawer_box("drawer", drawer, 420, 96, (left + drawer / 2, -y - 14, under - 96), wood, fronts)
