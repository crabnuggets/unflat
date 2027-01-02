# Unflat

Unflat is a to-scale 3D model of a BTO flat that you can walk through in the browser. It is for planning the interior: furnish a few designs, swap one sofa for another in the same spot, and compare how the designs look.

It runs on your own computer. Your floor plan, designs and furniture stay in `data/`, which is not in Git. Nothing leaves it unless you [share a design](#share-a-design).

## Run it

You need [Node.js](https://nodejs.org) 24.18 or later, [pnpm](https://pnpm.io), and a browser with WebGPU, such as Chrome or Edge.

```
pnpm install
pnpm build
pnpm start
```

Then open http://localhost:5180. While changing the code, use `pnpm dev` instead of the last two commands.

With no data it opens a made-up one-bedroom flat. The flat is empty until you [build the furniture](#build-the-furniture).

## Use it

- **Overview** shows the whole flat from a corner. **Plan** looks straight down and shows sizes, clearances, and the [sockets and light switches](#add-your-sockets-and-light-switches) you have added. **Walk** puts you in the room at eye level, with a slider for the time of day.
- Without a graphics card, everything is drawn without shadows and daylight, so there is no slider. Looking around is slow, but it works.
- Click a room on the small plan to go there, or click a piece of furniture to select it. Drag a piece to move it. It snaps to walls and warns you when it does not fit.
- Each place for a piece is a spot, such as "Sofa". A spot holds several options, and switching between them never moves the spot. Point at an option to see it in place before you choose it.
- Click a room and go to **Curves** to change its shape. You can add a cove, which is a curve between the walls and the ceiling, bend a wall, or round an outside corner. Curves belong to the design, so your other designs keep straight walls. Coves only show in **Walk**.
- Open the menu on the design's name to compare two designs side by side, or to see one as a guest would: without prices, shop links, hidden pieces or the options you did not choose.
- If you only know the size of a piece, add it by its width, depth and height. It shows as a plain box until it is modelled.
- Your changes save as you make them. Copy a design to try something without losing the original.

Structural walls, outside walls, low walls and walls with a door or window stay straight. The app says why when a curve does not fit.

After you update Unflat, restart the app and Claude Code. An older copy that is still running removes the curves from any design it saves.

## Let Claude change a design

Start [Claude Code](https://claude.com/claude-code) in this folder and allow the `unflat` server when it asks. It does not connect from a subfolder. Then ask for what you want, such as "move the sofa under the window", "offer two more dining tables" or "bend the wall between the living room and the bedroom".

Claude works on the design you have open. The app shows each change about a second after it is saved, and Undo takes it back. If the app is closed there is no undo, so ask Claude to make a copy first.

## Leave comments for Claude

Press **Comment**, or C, then click what you want to change: a piece, a wall, a door or window, the floor or the ceiling. In a walk, C comments on what the crosshair is on. Write what you want, and add as many as you like.

Then tell Claude Code "address my comments". It changes the design you have open and replies on each one. A green pin is done and waits for you: resolve it, or reply to ask for more. If a comment is not clear, Claude asks on the pin.

- A pin follows its piece when that moves. It keeps a picture of what you saw when you wrote it.
- Undo does not remove comments, and a copy of a design starts without any.
- You can edit a comment until it has a reply.

## Share a design

Family can look around a design in their own browser, also when your computer is off. They cannot change anything, and they never see prices, shop links, notes, hidden pieces or the options you did not choose. What they get is a copy on your own Cloudflare account. The free plan is enough, and needs no payment card.

Set it up once, in your main checkout and not in a Git worktree:

1. Make a free account at [cloudflare.com](https://dash.cloudflare.com/sign-up). Then open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) there, and choose your **Subdomain** under **Account details**. Every link you send shows it, so leave your address out of it. Changing it later breaks those links.
2. Run `pnpm build`, then `pnpm cloud`. It opens Cloudflare in your browser to sign in, and asks what your guests call you.
3. It shares a made-up flat with you and shows your link to it. Open that before you share your own flat.

Then restart Unflat, open the menu on a design's name and choose **Share**. Press **Share this design**, add a person, and send them their link. There are no accounts or passwords: whoever has the link can look, so **New link** and **Remove** shut out the old one at once. Check **See what they get** first, because the names of the design, its rooms and its pieces do go out.

- Guests keep seeing the same copy until you press **Update**.
- Walking around needs a computer. A phone shows Overview and Plan.
- **Stop sharing** deletes the copy, its comments and the models that only it used. Comments you have not read are collected first. Cloudflare keeps older versions of the database for 7 days, and a page that a guest has open stays open.
- After you update Unflat, run `pnpm build` and `pnpm cloud` again, and restart it. Until then, guests keep the old page, and the Share panel says so. It also says when a design needs an Update to keep working.
- `data/cloud.json` holds the key to all this. `pnpm export` leaves it out. If you lose it, run `pnpm cloud` again.

### Let GitHub update the guest page

If you keep Unflat in your own GitHub repository, GitHub can give guests each change on `main` by itself. Your computer does not have to be on, and can stay on an older version. Share a design from your computer first, because this only replaces a page that is there.

1. In Cloudflare, open [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) and create a token. Set its scope to **Specified Workers**, choose `unflat`, and give it the role **Editor**.
2. In the settings of your repository, add an environment called `cloudflare`, and allow only the branch `main` to deploy to it. Give it two secrets: the token as `CLOUDFLARE_API_TOKEN`, and your [account ID](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/) as `CLOUDFLARE_ACCOUNT_ID`.
3. Add a repository variable `DEPLOY_GUEST_PAGE` with the value `true`.

The key in `data/cloud.json` stays on your computer. But whoever can change `main` can then change what your guests see, and could read what you share.

Now and then a version cannot work with what you shared before. GitHub leaves that one to you: its run fails, guests keep the page they have, and the message says what to run on your computer.

### Comments from guests

Guests can press **Comment** too, on a phone as well. While Unflat is open, it collects what they write once a minute and lists it on the left under **Comments**.

Open one to read it and see the picture it came with, then choose **Approve** or **Not planned**. Claude sees nothing from a guest until you approve it. After that it is a comment like your own, except that you cannot change its words. A guest's reply waits for you in the same way.

You answer with your next **Update**. The Share panel lists every new reply, yours and Claude's, in full. Untick the ones that should stay here. Guests see only their own comments: that you have read one, that it is done or not planned, and the replies you sent.

There are no notifications, for you or for them.

## Start from a mood board

Give Claude Code some pictures of a style you like and say "make a design from this mood board". It copies the design you have open, then gives the copy the colours, materials, furniture and lamps in the pictures. Your own design does not change. Say what to keep, such as the kitchen, or which rooms to do.

Afterwards ask for changes, such as "make it warmer", or give it a second board and compare the two designs. The pictures are kept in `data/`.

- Claude looks at its work by taking pictures of the app in Chrome or Edge, without opening a window. They show the rooms from above, so walk through at 8 pm to judge the lamps.
- It can use any colour, on the materials and furniture that Unflat has. It tells you which pieces only stand in for something in the pictures.
- The small pictures of the furniture options keep their usual colours.

## Bring in your own flat

Ask Claude Code to read your floor plan and write it as JSON, then load the file:

```
pnpm load data/flats/my-flat.json
```

[`schema.ts`](apps/web/src/model/schema.ts) describes the format and [`sample.ts`](apps/web/server/sample.ts) is a small example. Check the rooms against the dimensions printed on the plan. The same command loads a design. Do not type `pnpm import`: that is a command of pnpm itself, and it deletes `pnpm-lock.yaml`.

### Add your sockets and light switches

Unflat shows none until you add them, because it does not know where yours are. Measure each one in millimetres: from a corner of the room to the middle of the plate, and from the floor up to the middle of the plate. Then give Claude Code the list, such as "bedroom, window wall, double socket, 450 from the left corner, 300 up", and ask it to add them to your flat.

Claude adds them to `fittings` in the flat's JSON, which [`schema.ts`](apps/web/src/model/schema.ts) describes, and loads the file again. To get that JSON as it is now, run `pnpm export <folder>` and use the file in `<folder>/flats/`. Loading a flat again does not change its designs. If one cannot be where the file says, such as in a doorway, nothing is loaded and you are told which.

Reload the page, then check them in **Plan**. A half disc on the wall is a socket and a dot on a stem is a switch, with one for each on the plate. In **Walk** you see the plates themselves.

Sockets and switches only go on straight walls. If you bend a wall that has one, or round a corner where one is, that design does not show it and **Curves** says that it has to move.

## Back up your flat

Your flat, designs, comments, mood boards and the furniture you add by size are only in `data/`, which is not in Git because this repo is public. Make a **private** repo called `unflat-data` next to this one, then run:

```
pnpm export
```

It leaves out guests' comments that you have not approved, and which replies you sent them or held back. Guests' comments that Cloudflare still has are collected again, and the Share panel lists the replies again.

Commit and push that repo afterwards. To use another folder, run `pnpm export <folder>`. Exporting never deletes files from the folder, so remove a deleted design's file yourself.

To load the backup on another computer, clone both repos and run `pnpm load ../unflat-data`. Add `--replace` to overwrite designs that are already there, or to bring back ones you deleted. Then [build the furniture](#build-the-furniture). Load first, because building keeps the shop links and prices that come with the backup. Nothing merges two versions of a design, so change designs on one computer at a time.

## Build the furniture

The models are built by Python scripts, so the files are not in Git. With [Blender](https://www.blender.org) installed:

```
blender --background --factory-startup --python packages/pipeline/build.py
```

Without Blender, `pip install bpy` in a Python version that `bpy` supports, then run `python packages/pipeline/build.py`. Add item IDs to build only those.

To add a real piece from its listing, ask Claude Code to use the [model-furniture skill](.claude/skills/model-furniture/SKILL.md).

## Docs

- [Architecture](docs/architecture.md): glossary, decisions, data and sharing rules, and what to know about Pascal
- [Making a furniture model](.claude/skills/model-furniture/SKILL.md)
- [Making a design from a mood board](.claude/skills/mood-board/SKILL.md)
- [Addressing comments](.claude/skills/address-comments/SKILL.md)
- [Rules for coding agents](AGENTS.md)

## Accuracy

The floor plan is a starting point. Measure the flat after key collection before ordering carpentry or anything with a tight fit.

## License

The code is released under the [MIT License](LICENSE). Third-party packages and 3D models keep their own licences.

The jute, plaster and herringbone textures, and the wood that the oak and floorboards are made from, are from [Poly Haven](https://polyhaven.com), and the marble, terrazzo and steel ones are from [ambientCG](https://ambientcg.com). Both release them under CC0. The linen, wool, bouclé, paint, paper and tile textures and the view outside were made for this project.
