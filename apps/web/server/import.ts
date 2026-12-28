import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Design, Flat } from '../src/model/schema.ts'
import { dataDir } from './data-dir.ts'
import { Conflict, Storage } from './storage.ts'

// pnpm import <file.json> ...   Each file holds one flat or one design.
// A flat replaces the one with the same ID. A design is only added: pass --replace to overwrite.
const args = process.argv.slice(2).filter((a) => a !== '--')
const replace = args.includes('--replace')
const files = args.filter((a) => a !== '--replace')
if (files.length === 0) {
  console.error('Usage: pnpm import [--replace] <flat-or-design.json> ...')
  process.exit(1)
}

const storage = new Storage(dataDir())
for (const file of files) {
  // pnpm runs this in apps/web, but paths are typed where the command was.
  const data = JSON.parse(readFileSync(resolve(process.env.INIT_CWD ?? '.', file), 'utf8'))
  if ('walls' in data) {
    const flat = Flat.parse(data)
    storage.saveFlat(flat)
    console.log(`Saved flat ${flat.id}`)
    continue
  }
  const design = Design.parse(data)
  const existing = storage.designs().find((d) => d.id === design.id)
  if (existing && !replace) throw new Conflict(`Design ${design.id} exists. Use --replace to overwrite it.`)
  storage.saveDesign(design, existing?.version ?? 0)
  console.log(`Saved design ${design.id}`)
}
storage.close()
