import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { exportData } from './backup.ts'
import { dataDir, mainCheckout } from './data-dir.ts'
import { Storage } from './storage.ts'

// pnpm export [folder]   The default is `unflat-data`, next to the main checkout.
const [folder] = process.argv.slice(2).filter((a) => a !== '--')
const to = folder ? resolve(process.env.INIT_CWD ?? '.', folder) : join(dirname(mainCheckout()), 'unflat-data')
if (!existsSync(to)) {
  console.error(`There is no folder ${to}. Make it first, or name another: pnpm export <folder>`)
  process.exit(1)
}

const dir = dataDir()
const storage = new Storage(dir)
const { flats, items, designs, comments } = exportData(storage, dir, to)
storage.close()
console.log(
  `Exported to ${to}: ${flats.length} flats, ${designs.length} designs, ${items.length} added furniture items, ${comments.length} comments`,
)
