import { resolve } from 'node:path'
import { loadData } from './backup.ts'
import { dataDir } from './data-dir.ts'
import { Storage } from './storage.ts'

// pnpm load <path> ...   Each path is a file with one flat, design or furniture item, or a folder from `pnpm export`.
// A flat replaces the one with the same ID. A design is only added: pass --replace to overwrite.
const args = process.argv.slice(2).filter((a) => a !== '--')
const replace = args.includes('--replace')
const paths = args.filter((a) => a !== '--replace')
if (paths.length === 0) {
  console.error('Usage: pnpm load [--replace] <file-or-folder> ...')
  process.exit(1)
}

const dir = dataDir()
const storage = new Storage(dir)
for (const path of paths) {
  // pnpm runs this in apps/web, but paths are typed where the command was.
  for (const line of loadData(storage, dir, resolve(process.env.INIT_CWD ?? '.', path), replace)) console.log(line)
}
storage.close()
