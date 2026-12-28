# Unflat

Unflat is a to-scale 3D model of a BTO flat that you can walk through in the browser. It is for planning the interior: upload a floor plan and a mood board, get a furnished mockup, then swap in real furniture and compare the options.

**Status:** planning. There is no application code yet.

## How it will work

1. **Floor plan.** Claude reads the plan and builds the rooms. You check them against the printed dimensions.
2. **Mood board.** Claude turns the images into a palette, materials, lighting and placeholder furniture.
3. **Furniture.** You supply listing photos and the width, depth and height. Claude models the piece in Blender.
4. **Compare.** Each spot in the flat, such as "sofa", holds several candidates you can switch between.
5. **Share.** You can invite people to a design as viewers or editors.

## Decisions

| Area | Decision | Reason |
|---|---|---|
| Interactive view | Browser app: TypeScript, React, React Three Fiber | Blender does not suit walking around and swapping furniture |
| Editor | [Pascal](https://github.com/pascalorg/editor) npm packages, pinned to an exact version | MIT licensed, and already has walls, openings, materials and an MCP server |
| Fork Pascal? | No | Pascal changes often, so a fork would mean regular merge conflicts. Its packages and plugin system cover what Unflat needs |
| Furniture models | Claude + Blender first, [TRELLIS.2](https://huggingface.co/spaces/microsoft/TRELLIS.2) for soft or sculpted shapes | Exact dimensions, easy to edit, no per-model fee |
| Model format | GLB | Every modelling method can export it |
| Local storage | SQLite and files in `data/` | Free and private |
| Shared storage | Cloudflare D1 (database) and R2 (files) | 10 GB of free file storage and no download charges |
| Build order | Local first, sharing later | Hosting is not needed until a design is shared |

## Data rules

- Every flat, design and furniture item has its own ID and owner.
- The structure is `Flat > Designs > Furniture placements`. Designs can share walls and the furniture library.
- Scenes refer to models by ID, never by a path on one computer.
- All loading and saving goes through one storage layer, so local and cloud storage are interchangeable.

## Making a furniture model

1. Set the size from the listing and lock it.
2. Get the overall shape right, then details, then materials.
3. Render from the same angle as the product photo under neutral lighting, compare, and fix the differences.
4. Stop after about four rounds. Then approve it, give feedback, or try TRELLIS.2.
5. Bake procedural materials into images, resize textures to 1K or 2K, compress, and export as GLB. The target is under 5 MB.

## Sharing

- Private designs stay on the local machine.
- Sharing uploads the layout and only the models that design uses, skipping any already uploaded.
- While a design is shared, the cloud copy is the main one and the local copy syncs from it.
- The server checks viewer and editor roles. Hiding buttons in the app is not enough.
- One person edits at a time. Saving over a newer version shows a warning.
- A model that no shared design uses is deleted from the cloud after 7 days. The local original is kept.
- Stopping sharing saves the latest version locally, then removes the cloud copy.
- Claude and Blender run only on the owner's machine.
- Pascal's bundled 3D models are [not covered by its MIT licence](https://github.com/pascalorg/editor/blob/main/ASSETS.md), so shared designs must not include them.

## Planned layout

```
apps/web/             The app: Pascal editor, furniture library, compare view
packages/furniture/   Pascal plugin for a spot with swappable furniture
packages/pipeline/    Blender scripts: build, render, compare, export
.claude/skills/       Instructions for floor plans and furniture
.mcp.json             Connects Claude Code to Pascal and Blender
data/                 Floor plan, photos, models, database (not in Git)
```

`data/` is not in Git, so it needs its own backup.

## First milestone

Embed Pascal in a small app, load one sofa made in Blender, and swap it for another in the same spot without changing Pascal's code. If that fails, revisit the choice of editor before building anything else.

Pascal's local tools need Node.js 22.23.4+ (22.x), 24.22.1+ (24.x) or 26.12.1+.

## Accuracy

The floor plan is a starting point. Measure the flat after key collection before ordering carpentry or anything with a tight fit.

## License

The code is released under the [MIT License](LICENSE). Third-party packages and 3D models keep their own licences.
