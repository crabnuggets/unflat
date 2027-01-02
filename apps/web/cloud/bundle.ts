import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type Built, builtFile, codeTime, FORMAT } from '../server/sharing.ts'

// Runs after `vite build`. Puts what goes to Cloudflare in `dist/cloud`, so that `pnpm cloud` sends the
// same build that `Preview as guest` shows.

const web = resolve(import.meta.dirname, '..')
const dist = join(web, 'dist')
const out = join(dist, 'cloud')
const site = join(out, 'site')

rmSync(out, { recursive: true, force: true })
mkdirSync(site, { recursive: true })
for (const name of readdirSync(dist)) {
  if (!['cloud', 'guest', 'index.html'].includes(name)) cpSync(join(dist, name), join(site, name), { recursive: true })
}
cpSync(join(dist, 'guest/index.html'), join(site, 'index.html'))
cpSync(join(web, 'cloud/worker.ts'), join(out, 'worker.ts'))

// The page may only talk to its own address. Decoders for models need `wasm-unsafe-eval` and `blob:`.
const policy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')
writeFileSync(
  join(site, '_headers'),
  `/*
  Content-Security-Policy: ${policy}
  Referrer-Policy: same-origin
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`,
)

const files = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) =>
    join(entry.parentPath, entry.name)
      .slice(out.length + 1)
      .replaceAll('\\', '/'),
  )
  .sort()

// Pascal's own models, icons and sounds are not under its MIT licence, so none may be published.
const OURS = /^(worker\.ts|site\/(index\.html|_headers|favicon\.svg|assets\/[^/]+\.(js|css|wasm|woff2)|(textures|outside)\/[^.]+\.webp))$/
const strange = files.filter((file) => !OURS.test(file))
if (strange.length > 0)
  throw new Error(`These files are not expected on the guest page, so check that they may be published:\n${strange.join('\n')}`)

const hash = createHash('sha256')
for (const file of files) hash.update(`${file}\n`).update(readFileSync(join(out, file)))
const built: Built = { BUILD: hash.digest('hex').slice(0, 16), FORMAT: String(FORMAT), CODE_TIME: String(codeTime()) }
writeFileSync(builtFile, JSON.stringify(built))
