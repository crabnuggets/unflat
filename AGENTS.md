# Unflat

A to-scale 3D model of a BTO flat for planning interiors. See [README.md](README.md) for what it does and how to run it.

## Do not

- Delete, reset or overwrite anything in `data/` unless asked. It is not in Git, so it cannot be restored from there.
- Test with the `unflat` MCP tools or `pnpm load` on the user's data. Both write to it. Set `UNFLAT_DATA` to a temporary folder first. Give `pnpm export` a temporary folder too, or it writes to the user's backup.
- Put floor plans, photos, addresses or anything else from `data/` in commits, issues or pull requests. This repo is public.
- Fork or patch Pascal. Use its packages and plugin system. If they are not enough, stop and say so.
- Change a furniture item's locked size to make it look right.
- Run `pnpm cloud`, or Wrangler, against the user's Cloudflare account. To work on sharing, set `UNFLAT_DATA` to a temporary folder and run `pnpm cloud --local`, which stays on this computer. Then start the app with the same `UNFLAT_DATA`.

## Read first

| Before working on | Read |
|---|---|
| Data, units, storage, sharing or Pascal | [docs/architecture.md](docs/architecture.md) |
| A furniture model | [model-furniture skill](.claude/skills/model-furniture/SKILL.md) |

## Before a pull request

Run `pnpm format`, then `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`. CI runs the same checks.

To silence a lint rule on one line, give the reason after `--`. If a rule keeps refusing good code, turn it off in `.oxlintrc.json`.

## Documentation

- Write down decisions, their reasons, and traps the code cannot show. Leave out what reading the code would answer.
- When a decision changes, rewrite it in place. Do not append a second account.
- Do not commit plans or research notes. Use GitHub issues.
