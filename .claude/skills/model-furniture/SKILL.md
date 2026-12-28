---
name: model-furniture
description: Make or revise a to-scale 3D model of a real piece of furniture from its listing photos and dimensions, using Blender, and export it as GLB. Use when asked to model, remake, resize or fix a furniture item for Unflat.
---

# Model a piece of furniture

You need the listing photos and the width, depth and height. Ask for any that are missing. Photos alone do not give the true size.

1. Set the size from the listing and lock it. Listings are usually in millimetres or centimetres; Blender and GLB use metres.
2. Get the overall shape right, then details, then materials.
3. Render from the same angle as the product photo under neutral lighting, compare, and fix the differences.
4. Stop after about four rounds. Then ask the user to approve it, give feedback, or try [TRELLIS.2](https://huggingface.co/spaces/microsoft/TRELLIS.2), which suits soft or sculpted shapes. Its models need scaling to the locked size.
5. Once approved, bake procedural materials into images, resize textures to 1K or 2K, compress, and export as GLB. The target is under 5 MB.

Keep photos, Blender files and models in `data/`, which is not in Git.
