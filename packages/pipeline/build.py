"""Build furniture models into data/models.

With Blender:  blender --background --factory-startup --python packages/pipeline/build.py -- [options] [id ...]
With bpy:      python packages/pipeline/build.py [options] [id ...]

Give no IDs to build everything. Options:
  --out DIR      where to write (default: data/models)
  --preview DIR  also render each item from the front-left and the back-right, for checking
"""

import argparse
import importlib
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import kit  # noqa: E402

for module in sorted((HERE / "furniture").glob("[a-z]*.py")):
    importlib.import_module(f"furniture.{module.stem}")

parser = argparse.ArgumentParser()
parser.add_argument("ids", nargs="*")
parser.add_argument("--out", type=Path, default=HERE.parents[1] / "data" / "models")
parser.add_argument("--preview", type=Path)
args = parser.parse_args(kit.script_args())

unknown = set(args.ids) - set(kit.CATALOGUE)
if unknown:
    raise SystemExit(f"No such item: {', '.join(sorted(unknown))}")

failed = []
for item_id in args.ids or sorted(kit.CATALOGUE):
    item, build = kit.CATALOGUE[item_id]
    kit.reset()
    try:
        build(item)
        kit.export(item, args.out)
    except (Exception, SystemExit) as error:
        failed.append(f"{item_id}: {error}")
        continue
    if args.preview:
        kit.render(item, args.preview / f"{item_id}.png")
        kit.render(item, args.preview / f"{item_id}-back.png", view=(0.9, 0.8, 0.7), size=(600, 450), samples=24)

if failed:
    raise SystemExit("Not built:\n" + "\n".join(failed))
