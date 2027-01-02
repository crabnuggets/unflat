import { existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handle } from './api.ts'
import { dataDir } from './data-dir.ts'
import { sendFile } from './files.ts'
import { live } from './live.ts'
import { openStorage } from './open.ts'
import { Sharing } from './sharing.ts'

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist')
if (!existsSync(join(dist, 'index.html'))) {
  console.error('Build the app first: pnpm build')
  process.exit(1)
}

const storage = openStorage()
const sharing = new Sharing(storage, dataDir())
const connect = live(storage)
const port = Number(process.env.PORT ?? 5180)

// Only this computer can reach it: the floor plan is private and there is no sign-in yet.
createServer((req, res) => {
  if (handle(storage, req, res, sharing)) return
  const path = (req.url ?? '/').split('?')[0]!
  const wanted = normalize(join(dist, path))
  const page = path.startsWith('/guest/') ? 'guest/index.html' : 'index.html'
  const inside = wanted.startsWith(dist + sep) && existsSync(wanted) && statSync(wanted).isFile()
  const named = path.startsWith('/assets/')
  if (named && !inside) return void res.writeHead(404).end()
  sendFile(req, res, inside ? wanted : join(dist, page), named ? 'public, max-age=31536000, immutable' : 'no-cache')
})
  .on('upgrade', (req, socket, head) => {
    if (!connect(req, socket, head)) socket.destroy()
  })
  .listen(port, '127.0.0.1', () => console.log(`Unflat is running at http://localhost:${port}`))
