# Architecture

## Glossary

| Term | Meaning |
|---|---|
| Flat | The home being planned: its rooms, walls and openings. Its designs can share these. |
| Design | One way of furnishing a flat. A flat can have many. |
| Spot | A furniture placement in a design, such as "sofa". It has a position, a list of candidates, and one selected candidate. |
| Candidate | A furniture item that could fill a spot. Switching candidates does not move the spot. |
| Furniture item | A piece in the furniture library, with its size and 3D model. Many spots can use the same one. |
| Fitting | A power socket or a light switch, where the flat really has one. |
| Cove | A quarter circle that hollows out the line where a room's walls meet its ceiling. |
| Comment | A change that the user asks for, pinned to a place in a design. Claude marks it done, and the user resolves it. |
| Guest | Someone the owner shows a design to. They can look at it and comment, but not change it. |
| Message | What a guest wrote, until the owner approves it. Then it is a comment, or a reply on one. |
| Shared copy | What a guest gets of a design: what is drawn, and the names of things. |
| Bend | How far the middle of a wall is moved sideways to make it an arc. |

## Decisions

| Area | Decision | Reason | Revisit if |
|---|---|---|---|
| Interactive view | Browser app: TypeScript, React, React Three Fiber | Blender does not suit walking around and swapping furniture | The live view is not good enough to judge size, colour and layout |
| 3D engine | [Pascal](https://github.com/pascalorg/editor)'s `core`, `viewer` and `nodes` npm packages, pinned to an exact version | MIT licensed, and already draws walls, openings, doors, daylight and walking | An upgrade breaks something Unflat cannot work around |
| Realistic view | Our own path tracer, in `scene/still/`. It draws over Pascal's picture once you stand still in a walk | Pascal gives a custom material only a colour, and its room light is approximate, so cloth, paper, shadows under furniture and lamplight never looked real. Following real light paths fixes all of these, but takes seconds, not milliseconds | Pascal can do this itself |
| When to draw | Only when something changes, and until that has settled. `scene/draw-on-change.tsx` holds the last picture the rest of the time | Pascal draws all the time, up to 50 pictures a second. Without a graphics card that kept 4 processor cores busy while nobody touched the page | Something in the flat moves by itself |
| Graphics programs | Built side by side in the background, with the last whole picture on screen until they are done. `scene/programs.ts` | three builds them one after another, and the browser's window stands still for each. It keeps finished ones, but in a new profile the flat took 10 to 21 seconds to answer, and the first walk as long again | three or Pascal does this itself |
| Side panel | Lies over the right side of the view. Opening it moves nothing, so it can cover what was clicked. Framing a room or the flat uses the part that is left free | It used to take its width from the view. Each new size needs new graphics programs, so the view stood still for about half a second whenever a panel opened or closed. A comment's own picture still shows what it is about | People lose track of what they clicked |
| Without a graphics card | No shadows, post-processing or daylight, so a walk has the same light as the overview | The processor has to draw everything. With them, a furnished flat took about half a minute to show, and a walk as long again | Pascal gets a lighter daylight |
| Editor | Our own, not Pascal's | Pascal edits buildings. Unflat edits spots and options in a finished flat, and its designs must not depend on Pascal's format | |
| Coves, bent walls and rounded corners | Numbers in a design, on top of a flat that stays as imported | They are choices about the renovation, like finishes, so designs can differ in them, and comparing, copying and undo already work. The flat stays a record of the floor plan | The user wants to draw or move walls |
| What can curve | Light walls between two rooms, up to the ceiling, with no door, window or other wall along them. Corners where two such walls meet, except that these can have a door or window away from the corner | Structural and outside walls cannot be changed. Doors and windows are flat, and a wall that meets a bend would need a new length and end | The user needs a door in a curved wall |
| Sockets and light switches | Real positions in the flat's data, or none at all | They decide where lamps and the TV can go, so a made-up one could be planned around. Like doors, they are a record of the flat and not a choice in a design | The user wants to plan new ones |
| Adding fittings to a flat | In the flat's JSON, with `pnpm load` | A flat already comes in this way. It is done once, after measuring, so it did not need a screen or an MCP tool | They need changing often |
| Fork Pascal? | No | Pascal changes often, so a fork would mean regular merge conflicts. Its packages cover what Unflat needs, and no plugin was needed | Unflat needs a change inside Pascal that Pascal will not accept |
| Server | Node's own HTTP server, SQLite and TypeScript support. `ws` for WebSockets, which Node can only open and not accept | Nothing to compile, which is why Node 24.18 is the minimum | |
| Showing what was saved elsewhere | The server tells the open windows over a WebSocket, and they load it through the API. A window only asks by itself while it has no connection | Asking every second was 3 requests a second from every window, all day, which adds up once Unflat is hosted. A WebSocket and not server-sent events, because a Durable Object can sleep while it holds one | |
| Server for guests | One Cloudflare Worker, `cloud/worker.ts`, with its own small API | It only hands out copies and keeps what guests write, so the app's server and `Storage` do not have to run in both places | The owner wants to change designs from a second device |
| Guests' access | A personal link for each guest, and a list of who may see what | No accounts, passwords or emails for family to deal with. Cloudflare Access with an emailed PIN needs a payment card, and can still be put in front | Links get passed around |
| Comments from guests | They wait for the owner to approve them before they are comments | Claude does what a comment asks, so a guest's words must not reach it unread | Reading each one gets tedious |
| Answers to guests | They go out with Update, after the owner has seen each reply in full | Claude writes replies too, and could mention a price or something about the home | |
| Claude's access to designs | An MCP server that Claude Code starts, `server/mcp.ts`. It opens the same database as the app | It works when the app is closed, and the private server gets no new way in | Something other than Claude Code on this computer needs it |
| Colours outside the list of finishes | A finish is an ID, or an ID and a colour, such as `oak-light#7a4e33` | Every mood board has its own colours. In the text of a finish they need no storage, and copying and undo already work. A longer list would crowd every row of swatches | The user wants to name and reuse their own colours |
| Comments | Stored beside the design, not in it | Undo would take them back, and writing one while Claude edits would be a save conflict | |
| What a comment is pinned to | The IDs of what was clicked, and a picture of the view | Claude edits by ID and in millimetres, so it does not have to find the place in a picture. The picture is for comments about how something looks | |
| Mood boards | A skill for Claude Code, not a screen in the app | The app cannot read a picture, and the MCP tools could already make the changes | |
| Furniture models | Claude + Blender first, [TRELLIS.2](https://huggingface.co/spaces/microsoft/TRELLIS.2) for soft or sculpted shapes | Exact dimensions, easy to edit, no per-model fee | Using TRELLIS.2 by hand gets tedious |
| Model format | GLB | Every modelling method can export it | A method we need cannot export it |
| Local storage | SQLite and files in `data/` | Free and private | |
| Shared storage | Cloudflare D1 (database) and Workers KV (files) | Both work without a payment card, so nothing can be charged. R2 has more room but needs a card | Models outgrow 1 GB, or Cloudflare changes its free limits |

## Data rules

- Every flat, design and furniture item has its own ID and owner.
- The structure is `Flat > Designs > Spots > Candidates`. Designs can share walls and the furniture library.
- Store lengths in millimetres, as floor plans and listings usually give them. Convert to metres for Blender, GLB and Pascal, which all use metres.
- On the plan, x runs right and y runs down the page. Rotation is clockwise in degrees, and at 0 a piece faces down the page. Pascal turns the other way.
- A design is the only source of truth. `sync.ts` writes it to Pascal's scene, and nothing reads the scene back.
- `state.flat` is the flat as imported. Draw and measure in `shaped(flat, design)` instead, which has the bent walls and the room outlines that follow them. `applyChanges` takes the imported flat, because one change can alter the shape that the next is measured in.
- A curve is refused when it is made if it does not fit. If the flat is loaded again with other walls, a curve that no longer fits is left out of the picture and kept in the design, with the reason shown.
- Corners are rounded before walls are bent, and a wall can have only one of the two. The corner is named by where it is in the imported flat.
- Walls on a real floor plan differ by a few millimetres in thickness. A rounded corner takes the thicker one, so its outside is smooth and the small step is inside.
- Pieces that hang on a wall move with it when it bends, straight across, so that straightening it puts them back. Floor pieces stay where they are and get a warning.
- A fitting is not drawn on a bent wall or where a rounded corner replaces the wall, and the app and Claude say that it has to move. Sockets are rarely put on curved walls, because plates are flat, and bending a wall means building it again. There is no limit below which a bend can keep one, because any number would be made up. A new place for it would be made up too, and refusing the curve would be wrong, because an electrician can move a socket.
- `pnpm load` refuses a flat with a fitting that is not on a wall, is in a doorway or window, or faces no room. It cannot tell if `side` is wrong on a wall between two rooms, so check those in the plan.
- With no fittings recorded, `get_design` leaves the field out. An empty list would say that the flat has no sockets.
- Saving a design drops fields that the running code does not know. Worktrees share `data/`, so an older server still running in one of them removes the curves of any design it saves.
- Scenes refer to models by ID, never by a path on one computer.
- All loading and saving on this computer goes through `Storage`. Everything to and from the cloud goes through `server/sharing.ts`.
- A design is saved with the version it was loaded as. If another window or Claude saved in between, the save is refused and the app offers to load the newer one.
- The answer to a save can get lost after the save arrived. So the same save sent again counts as saved, and the app sends nothing newer until it knows. Otherwise it would report a conflict with itself.
- What is not saved yet is also kept in the browser, and goes on from there when the design is opened again. If the design was changed somewhere else meanwhile, the user chooses. That is also what saves a large design when the page closes, because browsers refuse to send more than 64 KB then.
- The app loads a newer version by itself only if nothing is unsaved, and the change can be undone.
- The app and the MCP server change designs through `model/changes.ts`, so that Claude cannot do what the app would not.
- The MCP server's messages go through stdout. Anything else printed there breaks it, so server code logs to stderr.
- Deleting a design only hides it. It is refused while guests can see the design. `Storage` keeps its own list of those, because it also has to work without a connection.
- A pin on a piece is kept from the piece's own position, and one on a wall by the wall and its side. The side cannot be worked out later, because a wall can bend past where the pin was.
- A comment has no version. `changeComment` reads and writes it in one step, because the user and Claude can reply at the same moment.
- A process that started before guests could comment cannot read a comment with a guest's reply on it. The app and Claude Code both have to be restarted after an update.
- A `pnpm export` from before there were comments or fittings leaves them out without saying so. So does an older `pnpm load` with fittings.
- The pictures a design was made from are in `mood-boards/<design ID>/` in the data folder. Nothing else links them to it. `list_designs` gives Claude the folder, because looking for it means looking through the user's private files.
- `&picture=<room ID>` in a link frames that room and does not mark the design as the open one. Claude uses it to look at its work, and marking it would change which design Claude works on next.
- Git worktrees all use the main checkout's `data/`, because deleting a worktree would delete anything saved in it. Set `UNFLAT_DATA` to use another folder, for example a copy for testing.
- The server only listens on this computer, and refuses requests from other sites and host names. There is no sign-in, and the floor plan is private.

## Keeping windows up to date

`model/live.ts` has the messages, `state/live.ts` the window's side and `server/live.ts` the server's. A hosted server only has to answer the same messages, and the window's side stays as it is.

- A browser lets any website open a WebSocket to this computer, and the request for one does not pass through `handle`. So `server/live.ts` has to check where it comes from too.
- Changes also come from other processes, such as the MCP server, and SQLite does not announce those. While a window is connected, the server looks 5 times a second at two counters: `data_version` only counts what others saved, and `total_changes()` only what it saved itself.
- A message has no version numbers but tags, because comments have no version. A window only compares them. It sends the ones it has when it connects, so the answer to that is all it needs after a gap.
- A tag counts as had only once its data is loaded. What could not be taken in, because of a drag or a save, is tried again when that ends. Nothing else would show it, as the server tells each change once.
- The signal every 30 seconds is a fixed text, because Cloudflare can answer one without waking the Durable Object. Browsers cannot send the pings that WebSockets have for this.
- Closing a dead connection still waits for the other end, which will not answer. So the window lets go of it at once, and does not wait for its `close` event.
- A connection counts as back when the server answers, not when it opens. Otherwise a server that lets a window in and then fails would be asked again without a pause.
- A hidden window closes its connection. Browsers slow its timers down and phones stop them, so it could not tell if the connection still works.
- The design that Claude takes for the open one is set when it is opened and when its window gets the focus. Not with each change, or two windows on different designs would take turns.

## Sharing

- A design is only changed on the owner's computer. A guest gets a copy of it, which is replaced whole, so there is nothing to merge and the cloud never has the only version.
- `model/snapshot.ts` makes the copy. It lists every field of a flat, a design and an item and says whether it leaves the computer, so the typecheck fails when someone adds a field without deciding that.
- Hidden pieces, options that were not chosen, prices, shop links, notes and the flat's own name stay behind. Names of rooms, pieces and the design go out, because a guest needs them. The preview is where the owner checks them.
- The place is rounded to whole degrees, which is enough for the sun. It hides less than it sounds: the layout and the exact compass bearing can still tell which block it is.
- The guest page only reads the copy, so the preview shows what a guest would see. It uses the app's own store and scene. `guest` in the store is what stops changes, and a new way to change a design has to go through `edit()` for that to hold.
- It fetches nothing from other addresses, and on Cloudflare its Content-Security-Policy stops it from trying. None of our models are compressed. Compressed ones would make Pascal fetch a decoder from another site, unless `configureViewer` says where ours is.

**Who can look**

- The secret in a link comes after `#`, so it is not sent to a chat app that makes a preview, or written to a log. The page swaps it for a cookie that its own code cannot read. The Worker checks the guest and the design on every request, also for each model.
- The secrets are stored as they are, so that the Share panel can copy a link again. The owner's key is different from all of them.
- Whoever has a link can look until it is replaced. A page that is already open stays open.
- Opening another link replaces the cookie, so the owner who tries out a guest's link counts as that guest.

**What the code enforces**

- Only the main checkout, with `UNFLAT_DATA` unset, can reach the real cloud. Everything else may only use this computer, whatever its `cloud.json` says, because a copied data folder brings that file along. Two cases get past this: a second full clone with the data folder copied into it counts as the owner's computer, and `wrangler deploy` typed by hand does not ask.
- The app and the guest page can come from different builds, because the program changes much more often than what the two exchange. They only need the same `FORMAT`, a number in `server/sharing.ts` that says when to raise it. Sharing is refused if it differs, and the Share panel asks for an update of copies in an older one.
- New code always has to read old designs, because they are never converted. So a new page can also show a copy from before, and a new field with a default is no new format. `test/sharing.test.ts` has such a copy and the tables, and fails when one of them no longer works.
- The Share panel says when guests are behind, which is when the code in `apps/web` or the lockfile changed after what is on Cloudflare. It compares the times of the commits and not the builds, because a page from GitHub is often the newer one, and `pnpm cloud` would then put the old page back.

**Deploying from GitHub**

- A merge to `main` gives guests the new page, if the owner has turned that on. Nobody is there to press Update, so GitHub refuses a new format: that would break the links guests have until the owner's computer shared again.
- It does not have the owner's key, and Cloudflare keeps the one it has. So it cannot make new tables either, which is why those need a new format.
- The token is in an environment that only `main` can use. Agents push branches, and a workflow on a branch could otherwise deploy. A token for the one Worker is still worth protecting: a Worker can read all that is shared, and the links.
- It never replaces newer code, so starting an old run again does nothing. To go back to an older page, revert the change.
- The repository is public, and so is what a run prints. Wrangler only prints errors there, because it would show the address of the page.
- `cloud/bundle.ts` refuses files it does not expect. Pascal's bundled 3D models are [not covered by its MIT licence](https://github.com/pascalorg/editor/blob/main/ASSETS.md), so they must never be on the page.

**Comments from guests**

- Each piece of data has one writer. The cloud has what guests wrote, which nobody edits there. The owner's computer has the approvals, the replies and the states, and sends each guest a copy of those with an Update. So nothing has to be merged.
- The computer collects messages every time it looks at Cloudflare, which the app does once a minute. It goes by their IDs, so it does not matter how often it sees one.
- Messages wait in their own table and their pictures in `unread/`, and the MCP server reads neither. An approved one leaves both. A rejected one keeps its row, or it would be collected again.
- A guest's words cannot be edited, because the guest and Claude both take them for what the guest said.
- A guest sees their own comments and the replies on them, never another guest's.
- Stopping, or removing a guest, first shuts out whoever could still write, then collects, then deletes. If something could not be collected, nothing is deleted.
- A reply the owner has seen in the Share panel is remembered by a hash of all that is in it, as sent or held back. Update only sends what was on the list, so a reply that Claude writes meanwhile waits for the next one.
- The Worker sets the time and the ID of a message, and only checks its size and that the picture is a JPEG. The computer checks the rest when it collects.
- Guests' pictures are JPEG and the owner's are WebP, because Safari cannot make a WebP. `pictureOf` gives the name of the file.
- A guest can write 50 messages a day, so that a link in the wrong hands cannot fill the free storage.

Approving holds for the MCP tools, and against instructions hidden in a guest's text. It is not a lock: the local API has no sign-in, so any program on this computer could approve or send, and so could Claude Code through a shell.

**Models**

- A model's name in the cloud is the hash of its contents, so it is uploaded once and a browser never asks for it again. `item.file` has that name, and only in a shared copy.
- A model that no shared design uses is deleted at the next Update or Stop.
- The Worker may only compute for 10 ms per request on the free plan. So it passes copies on as text, without parsing them.

## Working with Pascal

These are for version 1.1.6. Check them when upgrading.

**Walls**

- A wall's face `a` in Pascal is the side that a flat's openings call `b`.
- Wall ends and the edges of openings get a material that daylight does not reach, so they show black. `reveals.ts` covers them.
- Window frames as deep as the wall show white lines around them, so frames are at most 70 mm deep.
- A positive `curveOffset` bends a wall towards our side `a`, though Pascal's face `a` is our `b`. Below 30 mm Pascal draws the wall straight, so 40 mm is the smallest bend.
- Pascal draws a bent wall as 24 flat strips. `strips` in `geometry.ts` cuts at the same places, or floors and coves would show gaps along the wall. Strong sunlight along a wall shows the strips faintly.
- Two walls are only cut to fit each other if they end at the same point. A bent wall that ends against a longer wall runs half its thickness into it instead.
- Paint on a bent wall is measured along the straight line between its ends, which the strips do not follow. So each side has one paint for its whole length.
- Give `curveOffset` even when it is 0. `sync.ts` only writes the fields it is given, so a wall would stay bent after an undo.
- Ceilings hang 10 mm below the height they are given. The coves are lowered to match, or they would meet the ceiling at an angle.
- Coves are our own mesh, because Pascal has no such shape. They are left out of the views from above, which look down through the ceiling.
- Pascal builds walls as soon as its wall system mounts, but starts listening for built walls a moment later. On a busy page, a wall built in between keeps too few materials for its finishes. Daylight then throws `Cannot read properties of undefined (reading 'side')`, so `WallRepair` has such walls built again.

**Drawing**

- While the picture is held, everything that runs on each frame still does. Only the drawing stops. A change shows if it goes through a store, moves the camera or loads a texture. Anything else that changes the scene has to ask for a frame itself.
- Pascal has no signal for when its light has finished fading, so the 3 seconds in `draw-on-change.tsx` are measured. Shorter leaves a walk too dark. Without a graphics card nothing fades, but Pascal merges furniture 0.2 seconds after a change, and until then the plan still shows ceiling fans.
- `programs.ts` wraps `createRenderPipeline` of three's WebGPU backend, which is not a public function. Check it when upgrading three.
- three leaves out whatever has no program yet. That is fine for what every frame draws again. Shadows and the light around the flat are drawn once and kept, so their programs are still built at once, or they would stay incomplete.
- Every new size of the view, and every change between the overview and a walk, needs new programs. Until those are there, `view` in the store is the view that was asked for and `drawn` is the one on screen. Anything placed over the picture has to follow `drawn`.
- The first picture waits until the furniture is there and merged. Drawing earlier makes the browser build programs for the separate pieces too, which no later picture uses.
- A picture that comes from an `<img>`, as all of Pascal's textures do, is decoded by the page itself when it is first drawn. For the first picture that took about 2 seconds, during which nothing answered. So `surface-maps.ts` also has the browser decode those in the background, and sends them to the graphics card before Pascal draws. Only with WebGPU, because WebGL ignores `flipY` for a picture decoded this way and would show it upside down.
- Asking for the furniture and for Pascal's own code earlier was measured and left out. It saved nothing, not even at 30 Mbit/s with a delay of 60 ms.
- Pascal decides that there is no graphics card before its first frame, and sets `softwareRenderer`. Chrome still offers WebGPU then, but gives no adapter, so `'gpu' in navigator` is not a test for it.
- Without post-processing, Pascal's daylight look draws the sky and nothing else.

**Light**

- Pascal's daylight look is made for rooms with ceilings. From above, it tints the floors blue. So the overview and plan use a studio look, and only walking uses daylight.
- Edges are only smoothed when the scene has a sky. The studio look has a sky of one colour, the same as its background.
- Mirrors and metal stay black unless `<SceneEnvironment />` is mounted inside the viewer.
- A fully metallic finish has little to reflect, so anything large comes out almost black. The steel finishes are only partly metallic.
- Sunlight leaks in along the tops of the walls because ceilings have no thickness. `FloorAbove` blocks it.
- The wall around a window gets almost no light. `Fill` adds some.
- See-through materials get no room light, and below 0.6 opacity Pascal treats them as glass. That is why the sheer curtains are solid.
- Pascal finds the room a wall belongs to by looking 30 cm out from it. In a corner much sharper than 90 degrees, such as beside a deep bend, that lands in the next room, and a thin strip along the corner gets the wrong light. The still view does not have this.
- Pascal counts time from solar midnight, which is about an hour behind Singapore's clocks.

- Pascal hands out one material for all equal ones, so `surface-maps.ts` adds shade and roughness maps to that. This is also why a lit lamp's finish differs slightly from the plain one: equal finishes would glow together.
- Pascal lights up a lamp's own parts only in the daylight look, and only if their material already glows a little.

**Furniture and walking**

- Only the front of a face is drawn, even if its material asks for both sides. Cloth and leaves need a back in the model.
- Selection outlines add light, so they cannot be seen in a pale room. `tape.tsx` marks the selected piece on the floor instead.
- While a piece is dragged, items follow `useLiveNodeOverrides`, not `useLiveTransforms`.
- Pascal's walker listens for keys twice. One listener also hears what is typed in a text box, and the other misses a key that is let go there. So `Walker` pauses it while a text box has the focus, and lets go of its keys first. `WALK_KEYS` has to match Pascal's own list.
- Without a spawn node, a walk can start on top of a ceiling light. A spawn node's position is only read once, so each walk needs a new ID.

## The still view

- It reads the scene that Pascal has built and shares nothing else with it, not even the graphics device, so a failure leaves Pascal's picture as it was. Without WebGPU, or on low quality, it never starts.
- It works in slices of about 40 ms, so looking around again is never held up. Sorting the furniture's triangles takes seconds, so a worker does it. The graphics programs are built in the background, and light tests share one call to `trace`, because the compiler copies that function in at every call.
- Light that has settled on a patch of the room is kept while you turn, and forgotten when something moves. That is why the second view of a room is quicker.
- Finishes are chosen to look right on screen, which is lighter than such paint and wool really are. The tracer darkens them a little, by 8% to the eye and 3% more for light that bounces. Much more makes shadows sooty and pale cloth brown. Much less washes shadows out.
- Exposure and white balance are measured from each view, as a camera does. So two views can show the same wall a little differently.
- White balance takes out only part of the lamplight's colour, or the evening would feel neutral. After dark it corrects blue more than red and green. With one power for all three, the warmth that is left is yellow, and pale linen turns khaki before white walls look warm. With a much lower power for red and green than for blue, the walls turn pink.
- Strong light is held back before it is multiplied by the colour of things, and the view through a window is shown darker than it is. Photographers of rooms blend exposures for the same reason: boards in the sun and the buildings outside would both be white.
- The buildings outside are one picture made by `packages/pipeline/outside.py`, seen from 36 m up. It does not follow the flat's floor. Shade and sunshine are kept apart in it, because if the sun comes in through a window, the walls you see from that window are in shade.
- A rug's loops are a height map, not triangles. A ray that enters the pile first looks for legs standing in it, or they would end in a clean cut. The rug's edge is real yarn, so its slot must be called `border`, which the tracer leaves out of this.
- Legs press the pile down around them (`pressed.ts`). What stands in each rug is drawn from above into a texture, because the tracer already uses all 10 storage buffers it asks for, and some devices give no more. Only the parts between 1 mm above the rug's bottom and its top count, so a leg standing on the floor shows as an outline, which is filled in. A shelf above the pile and the floor below it leave no mark.
- Skirting boards and window handles (`trim.ts`) are only for looks. They are not in the flat's data, and nothing measures against them. Sockets and switches are drawn there too, but only the ones in the flat's data. The look of the plate is made up, and its place never is.

## Layout

```
apps/web/src/model/   Flats, designs and furniture: the format, and the rules for what fits
apps/web/src/scene/   Turns a design into a Pascal scene, plus the camera and lighting
apps/web/src/state/   The open design, undo and saving
apps/web/src/ui/      Panels and controls
apps/web/server/      Storage, the API, backups, sharing and the MCP server
apps/web/src/guest/   The page for guests
apps/web/cloud/       What runs on Cloudflare, and the command that puts it there
packages/pipeline/    Blender scripts that build the furniture
.claude/skills/       Instructions for making furniture, for mood boards and for comments
data/                 Floor plan, photos, mood boards, comment pictures, models, database (not in Git)
```

`data/` is not in Git. `pnpm export` copies what the scripts cannot rebuild to a private repo. Never sync `data/` itself with something like Google Drive: copying the database while it is in use can corrupt it.
