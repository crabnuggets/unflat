import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/**
 * Git worktrees share the main checkout's data, because `data/` is not in Git and deleting a
 * worktree would delete anything saved in it.
 */
export function mainCheckout() {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return dirname(common)
  } catch {
    return repo
  }
}

export function dataDir() {
  const { UNFLAT_DATA, INIT_CWD = '.' } = process.env
  // pnpm runs this in apps/web, but a path is typed where the command was.
  return UNFLAT_DATA ? resolve(INIT_CWD, UNFLAT_DATA) : join(mainCheckout(), 'data')
}
