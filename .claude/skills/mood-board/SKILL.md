---
name: mood-board
description: Turn mood board pictures into an Unflat design, with colours, materials, lighting and furniture that fits the flat. Use when the user gives pictures of a style they like, asks to restyle a design or room to match pictures, or wants changes to a design made this way.
---

# Make a design from a mood board

You need the `unflat` tools. Go by what the user asks for now, not by where the open design came from:

- **A new board makes a new design.** Follow all the steps, even if the open design was made from a board too.
- **A change to a design made this way**, such as "make it warmer", changes that design. Look at the pictures in its folder first, if it has one. If the user adds a picture to explain the change, keep it there too. Change only what was asked, then go to step 5.
- **A new design, but no pictures**: ask for them.

`list_designs` gives the `moodBoards` folder. Each design's pictures are in there, in a folder named after the design's ID. Do not look for the folder yourself: the rest of the user's data is private.

Unless the user says which rooms, do the whole flat.

1. **Read the pictures.** Look at each one, then write a short brief in the chat: five to seven colours and where each goes, the materials, the light, the shapes, and what cannot be done here, such as a high ceiling. If the pictures disagree, follow what most of them share and say so. Go on without waiting.
2. **Copy the design** with `copy_design`, named after the mood. Only change the copy.
3. **Keep the pictures.** Copy the files to `<moodBoards>/<the copy's ID>/`. Never replace a file that is there: give the new one another name. If a picture was pasted and has no file, say that it was not kept. Never put the pictures, or a description of the user's home, in a commit, issue or pull request.
4. **Restyle one room at a time**, with a room's main changes in one `edit_design`. Start with floor, walls and doors, then large pieces, then small ones. Set the design's summary to the mood in a few words.
5. **Check** the numbers and the pictures, as below. Fix and check again, at most three times.
6. **Reply** with the link, which design you copied, the palette, the pieces that only stand in for something in the pictures, and anything that does not fit. Your pictures do not show lamplight or ceilings, so say that you have not seen them and suggest Walk with the time at 8 pm.

## Colours

- Use a listed finish if it is close. If not, add a colour to the listed finish with the right material: `oak-light#7a4e33` is oak grain in walnut brown.
- There is marble, terrazzo, herringbone and stainless steel. For any other pattern, such as printed wallpaper, use the nearest plain material and say so in your reply.
- A colour darkens the whole texture, so dark marble gets darker veins, not white ones.
- Judge a colour by the material in even light, not by its shadow or highlight.
- Fabric and wood come out a little darker and stronger than the code. Pick a colour slightly lighter and greyer than you see.
- Use the strongest colour in two or three small places, not on everything.

## Furniture

- Keep the kitchen, bathroom, laundry and air-con pieces, and the spots that already fit. Repaint them if they clash.
- Match the shape first with `choose`, then paint it. The parts have different names in each item.
- Offer one or two alternatives in the main spots. To paint one, `choose` it and paint it in one edit, check its `problems` in the reply, then `choose` the main one again in the next edit. Do the same for the alternatives that were already in those spots, or `withdraw` them.
- A new wall piece hangs with its middle at 1500 mm. Give full-height curtains an elevation of 0.
- `add_furniture` makes a plain box that cannot be removed. Use it only for a real product the user named, with its size.
- Lamps are the lighting. Give each room more than one if the pictures glow.

## Check the numbers

Finish with one `get_design`. `problems` should be empty for every spot, or explained in your reply. It does not check walkways, so use `clear`: leave 800 mm on the way between doors, and 400 mm between a sofa and its table.

## Look at it

Take a picture of each room you changed since the last one, and compare it with the board:

    npx -y playwright@1.66.1 screenshot --channel chrome --viewport-size 1400,900 --timeout 60000 --wait-for-selector ".stage:not(:has(.loading)) canvas" --wait-for-timeout 5000 "<link>&picture=<room ID>" <file>

- Save to the system's temporary folder, never in the repo, and delete the pictures when you finish.
- `&picture=` is only for you. Give the user the plain link.
- Take one picture at a time. Use `--channel msedge` if there is no Chrome.
- The name at the top left must be the design you are working on. If it is not, the link leads to an app with other data: stop and tell the user.
- The room's panel must be open on the right. If it is not, check the room ID. If that is right, the app was built before this feature: ask the user to run `pnpm build`, restart the app and reload the page.
- If furniture is missing or a floor is black, a file did not load. Take it again.
- If the link does not answer, run `pnpm build`, then `pnpm start` in the background. Wait until it prints its address, and tell the user that it stops with this session.
- If pictures do not work on this computer, say that you have not seen the design and ask the user to look.
