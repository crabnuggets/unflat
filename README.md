# Unflat

Unflat is a to-scale 3D model of a BTO flat that you can walk through in the browser. It is for planning the interior: upload a floor plan and a mood board, get a furnished mockup, then swap in real furniture and compare the options.

**Status:** planning. There is no application code yet.

## How it will work

1. **Floor plan.** Claude reads the plan and builds the rooms. You check them against the printed dimensions.
2. **Mood board.** Claude turns the images into a palette, materials, lighting and placeholder furniture.
3. **Furniture.** You supply listing photos and the width, depth and height. Claude models the piece in Blender.
4. **Compare.** Each spot in a design, such as "sofa", holds several candidates you can switch between.
5. **Share.** You can invite people to a design as viewers or editors.

## First milestone

Embed [Pascal](https://github.com/pascalorg/editor) in a small app, load one sofa made in Blender, and swap it for another in the same spot without changing Pascal's code. If that fails, revisit the choice of editor before building anything else.

Pascal's local tools need Node.js 22.23.4+ (22.x), 24.22.1+ (24.x) or 26.12.1+.

## Docs

- [Architecture](docs/architecture.md): glossary, decisions, data and sharing rules, planned layout
- [Making a furniture model](.claude/skills/model-furniture/SKILL.md)
- [Rules for coding agents](AGENTS.md)

## Accuracy

The floor plan is a starting point. Measure the flat after key collection before ordering carpentry or anything with a tight fit.

## License

The code is released under the [MIT License](LICENSE). Third-party packages and 3D models keep their own licences.
