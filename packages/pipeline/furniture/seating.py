"""Sofas and armchairs."""

from kit import box, cushion, cylinder, furniture, mirrored, pillow, slot


@furniture(
    id="sofa-linen-oak",
    name="Linen sofa, oak base",
    category="Sofas",
    size=(2200, 920, 760),
    fits=["sofa"],
    note="3 seats. Loose linen covers on a low oak plinth.",
)
def sofa_linen_oak(item):
    w, d, h = item.size
    wood, fabric, accent = slot("base", "oak-light"), slot("fabric", "linen-oatmeal"), slot("cushion", "linen-white")

    box("plinth", (w - 60, d - 60, 60), (0, 0, 110), wood, radius=6)
    for x in (-1, 1):
        for y in (-1, 1):
            box(f"leg{x}{y}", (70, 70, 110), (x * (w / 2 - 130), y * (d / 2 - 110), 0), wood, radius=6)

    arm = 170
    mirrored(lambda s: cushion(f"arm{s}", (arm, d, 410), (s * (w - arm) / 2, 0, 170), fabric, radius=55, puff=8))
    cushion("back", (w - 2 * arm + 20, 200, 500), (0, d / 2 - 100, 170), fabric, radius=60, puff=8)
    seat = (w - 2 * arm) / 3
    for i in (-1, 0, 1):
        cushion(f"seat{i}", (seat, d - 190, 190), (i * seat, -95, 170), fabric, radius=45, puff=16)
        cushion(f"rest{i}", (seat - 6, 190, 402), (i * seat, d / 2 - 262, 358), fabric, radius=70, puff=26, rot=(-9, 0, 0))
    pillow("scatter", (420, 420, 140), (-w / 2 + arm + 250, -60, 480), accent, rot=(68, 0, 12))
