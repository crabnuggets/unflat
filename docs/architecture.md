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
| 3D engine | [Pascal](https://github.com/pascalorg/editor)'s `core`, `viewer` and `nodes` npm packages, pinned to an exact version | MIT licensed, and already draws walls, openings, doors, daylight and walking | An upgrade breaks something Unflat cannot work around |
| Editor | Our own, not Pascal's | Pascal edits buildings. Unflat edits spots and options in a finished flat, and its designs must not depend on Pascal's format | |
| Fork Pascal? | No | Pascal changes often, so a fork would mean regular merge conflicts. Its packages cover what Unflat needs, and no plugin was needed | Unflat needs a change inside Pascal that Pascal will not accept |
| Server | Node's own HTTP server, SQLite and TypeScript support | Nothing to compile or install, which is why Node 24.18 is the minimum | Sharing needs a hosted server |
| Claude's access to designs | An MCP server that Claude Code starts, `server/mcp.ts`. It opens the same database as the app | It works when the app is closed, and the private server gets no new way in | Something other than Claude Code on this computer needs it |
| Colours outside the list of finishes | A finish is an ID, or an ID and a colour, such as `oak-light#7a4e33` | Every mood board has its own colours. In the text of a finish they need no storage, and copying and undo already work. A longer list would crowd every row of swatches | The user wants to name and reuse their own colours |
| Mood boards | A skill for Claude Code, not a screen in the app | The app cannot read a picture, and the MCP tools could already make the changes | |
| Furniture models | Claude + Blender first, [TRELLIS.2](https://huggingface.co/spaces/microsoft/TRELLIS.2) for soft or sculpted shapes | Exact dimensions, easy to edit, no per-model fee | Using TRELLIS.2 by hand gets tedious |
| Model format | GLB | Every modelling method can export it | A method we need cannot export it |
| Local storage | SQLite and files in `data/` | Free and private | |
| Shared storage | Cloudflare D1 (database) and R2 (files) | 10 GB of free file storage and no download charges | Cloudflare changes its free limits |
| Build order | Local first, sharing later | Hosting is not needed until a design is shared | |

## Data rules

- Every flat, design and furniture item has its own ID and owner.
- The structure is `Flat > Designs > Spots > Candidates`. Designs can share walls and the furniture library.
- Store lengths in millimetres, as floor plans and listings usually give them. Convert to metres for Blender, GLB and Pascal, which all use metres.
- On the plan, x runs right and y runs down the page. Rotation is clockwise in degrees, and at 0 a piece faces down the page. Pascal turns the other way.
- A design is the only source of truth. `sync.ts` writes it to Pascal's scene, and nothing reads the scene back.
- Scenes refer to models by ID, never by a path on one computer.
- All loading and saving goes through one storage layer, so local and cloud storage are interchangeable.
- A design is saved with the version it was loaded as. If another window or Claude saved in between, the save is refused and the app offers to load the newer one.
- The app asks for newer versions every second, because they can come from another process. It loads one by itself only if nothing is unsaved, and the change can be undone.
- The app and the MCP server change designs through `model/changes.ts`, so that Claude cannot do what the app would not.
- The MCP server's messages go through stdout. Anything else printed there breaks it, so server code logs to stderr.
- Deleting a design only hides it.
- The pictures a design was made from are in `mood-boards/<design ID>/` in the data folder. Nothing else links them to it. `list_designs` gives Claude the folder, because looking for it means looking through the user's private files.
- `&picture=<room ID>` in a link frames that room and does not mark the design as the open one. Claude uses it to look at its work, and marking it would change which design Claude works on next.
- Git worktrees all use the main checkout's `data/`, because deleting a worktree would delete anything saved in it. Set `UNFLAT_DATA` to use another folder, for example a copy for testing.
- The server only listens on this computer, and refuses requests from other sites and host names. There is no sign-in, and the floor plan is private.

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

## Working with Pascal

These are for version 1.1.6. Check them when upgrading.

**Walls**

- A wall's face `a` in Pascal is the side that a flat's openings call `b`.
- Wall ends and the edges of openings get a material that daylight does not reach, so they show black. `reveals.ts` covers them.
- Window frames as deep as the wall show white lines around them, so frames are at most 70 mm deep.

**Light**

- Pascal's daylight look is made for rooms with ceilings. From above, it tints the floors blue. So the overview and plan use a studio look, and only walking uses daylight.
- Edges are only smoothed when the scene has a sky. The studio look has a sky of one colour, the same as its background.
- Mirrors and metal stay black unless `<SceneEnvironment />` is mounted inside the viewer.
- A fully metallic finish has little to reflect, so anything large comes out almost black. The steel finishes are only partly metallic.
- Sunlight leaks in along the tops of the walls because ceilings have no thickness. `FloorAbove` blocks it.
- The wall around a window gets almost no light. `Fill` adds some.
- See-through materials get no room light, and below 0.6 opacity Pascal treats them as glass. That is why the sheer curtains are solid.
- Pascal counts time from solar midnight, which is about an hour behind Singapore's clocks.

**Furniture and walking**

- Only the front of a face is drawn, even if its material asks for both sides. Cloth and leaves need a back in the model.
- Selection outlines add light, so they cannot be seen in a pale room. `tape.tsx` marks the selected piece on the floor instead.
- While a piece is dragged, items follow `useLiveNodeOverrides`, not `useLiveTransforms`.
- Without a spawn node, a walk can start on top of a ceiling light. A spawn node's position is only read once, so each walk needs a new ID.

## Layout

```
apps/web/src/model/   Flats, designs and furniture: the format, and the rules for what fits
apps/web/src/scene/   Turns a design into a Pascal scene, plus the camera and lighting
apps/web/src/state/   The open design, undo and saving
apps/web/src/ui/      Panels and controls
apps/web/server/      Storage, the API, backups and the MCP server
packages/pipeline/    Blender scripts that build the furniture
.claude/skills/       Instructions for making furniture and for mood boards
data/                 Floor plan, photos, mood boards, models, database (not in Git)
```

`data/` is not in Git. `pnpm export` copies what the scripts cannot rebuild to a private repo. Never sync `data/` itself with something like Google Drive: copying the database while it is in use can corrupt it.
