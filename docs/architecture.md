# Architecture

## Glossary

| Term | Meaning |
|---|---|
| Flat | The home being planned: its rooms, walls and openings. Its designs can share these. |
| Design | One way of furnishing a flat. A flat can have many. |
| Spot | A furniture placement in a design, such as "sofa". It has a position, a list of candidates, and one selected candidate. |
| Candidate | A furniture item that could fill a spot. Switching candidates does not move the spot. |
| Furniture item | A piece in the furniture library, with its size and 3D model. Many spots can use the same one. |

## Decisions

| Area | Decision | Reason | Revisit if |
|---|---|---|---|
| Interactive view | Browser app: TypeScript, React, React Three Fiber | Blender does not suit walking around and swapping furniture | The live view is not good enough to judge size, colour and layout |
| Editor | [Pascal](https://github.com/pascalorg/editor) npm packages, pinned to an exact version | MIT licensed, and already has walls, openings, materials and an MCP server | The [first milestone](../README.md#first-milestone) fails |
| Fork Pascal? | No | Pascal changes often, so a fork would mean regular merge conflicts. Its packages and plugin system cover what Unflat needs | Unflat needs a change inside Pascal that Pascal will not accept |
| Furniture models | Claude + Blender first, [TRELLIS.2](https://huggingface.co/spaces/microsoft/TRELLIS.2) for soft or sculpted shapes | Exact dimensions, easy to edit, no per-model fee | Using TRELLIS.2 by hand gets tedious |
| Model format | GLB | Every modelling method can export it | A method we need cannot export it |
| Local storage | SQLite and files in `data/` | Free and private | |
| Shared storage | Cloudflare D1 (database) and R2 (files) | 10 GB of free file storage and no download charges | Cloudflare changes its free limits |
| Build order | Local first, sharing later | Hosting is not needed until a design is shared | |

## Data rules

- Every flat, design and furniture item has its own ID and owner.
- The structure is `Flat > Designs > Spots > Candidates`. Designs can share walls and the furniture library.
- Store lengths in millimetres, as floor plans and listings usually give them. Convert to metres for Blender, GLB and Pascal, which all use metres.
- Scenes refer to models by ID, never by a path on one computer.
- All loading and saving goes through one storage layer, so local and cloud storage are interchangeable.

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
