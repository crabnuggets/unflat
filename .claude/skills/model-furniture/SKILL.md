---
name: model-furniture
description: Make or revise a to-scale 3D model of a real piece of furniture from its listing photos and dimensions, using Blender, and export it as GLB. Use when asked to model, remake, resize or fix a furniture item for Unflat.
---

# Model a piece of furniture

You need the listing photos and the width, depth and height. Ask for any that are missing. Photos alone do not give the true size.

1. Set the size from the listing and lock it. Listings are usually in millimetres or centimetres.
2. Write a function that builds the piece in the module under `packages/pipeline/furniture/` that suits it. Get the overall shape right, then details, then materials.
3. Build it and render it from the same angle as the product photo, compare, and fix the differences.
4. Stop after about four rounds. Then ask the user to approve it, give feedback, or try [TRELLIS.2](https://huggingface.co/spaces/microsoft/TRELLIS.2), which suits soft or sculpted shapes. Its models need scaling to the locked size.

Keep photos and Blender files in `data/`, which is not in Git. A script may say what a product looks like, but not where the user lives or what they paid.

## Write it

[`kit.py`](../../../packages/pipeline/kit.py) has the shapes, materials and axes, and its opening comment gives the rules. Read an item like the one you are making first. What the code does not tell you:

- **ID.** If the user already added the piece by its size, use that item's ID, which is its file name in `data/models/`. The model then replaces the box in every design, and keeps the shop link and price.
- **`fits`.** Reuse the word that similar items use, such as `sofa`. Otherwise it cannot be swapped with them.
- **Finishes.** Colours come from the app, in [`finishes.ts`](../../../apps/web/src/model/finishes.ts), so models hold no textures. Add a new finish there and in `kit.py`, with the same colour and roughness in both.
- **Parts.** Make a separate slot for each part someone may want in another finish, such as legs and seat. The app shows slot names to the user.
- **Soft parts.** Make cushions and covers with `cover` in `furniture/_cloth.py`, which cuts, sews and fills them. A rounded box never looks like cloth, however it is bent. Give each one its own `seed`, and use `hide` for faces nobody sees, which saves the most space. A long cover creeps towards its open end as it settles, so hold both ends with `limits`. Firm, tight upholstery needs only `knead`.
- **Wood.** Grain has to run along each part, and boards need end grain where they are cut. Bent and round parts need `follow` in `furniture/_forms.py`, or the grain runs in rings.
- **Too perfect.** What gives a model away is evenness: identical cushions, straight hems, sharp edges. Vary what a hand would have made.
- **Thin sheets.** The app only draws the front of a face. The realistic view draws both, so it hides a face turned the wrong way: look at the model in the plain view too. Give cloth and leaves a back with `both_sides` from `furniture/_forms.py`.
- **Size.** The build stops if the piece is more than 3 mm off its locked size. Fix the shape, never the size. Aim for under 5 MB.

## Build it

```
blender --background --factory-startup --python packages/pipeline/build.py -- --out <folder> --preview <folder> <id>
```

`python packages/pipeline/build.py` takes the same options if `bpy` is installed. `--preview` renders the piece from the front and the back. Use `--out` while trying things. Without it, the build goes straight into the user's `data/models/`.

After the final build, reload the app and look at the piece from above and while walking. Then stand still about a metre away until the picture settles. That is where flaws show.
