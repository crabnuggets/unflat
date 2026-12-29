import { dataDir } from './data-dir.ts'
import { sampleDesign, sampleFlat } from './sample.ts'
import { Storage } from './storage.ts'

/** Opens the user's data. An empty database starts with the sample flat. */
export function openStorage() {
  const dir = dataDir()
  const storage = new Storage(dir)
  if (storage.flats().length === 0) {
    storage.saveFlat(sampleFlat)
    if (storage.designs().length === 0) storage.saveDesign(sampleDesign, 0)
  }
  // Not stdout, which the MCP server uses for its messages.
  console.error(`Using data in ${dir}`)
  return storage
}
