import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { dataDir } from '../server/data-dir.ts'
import { openStorage } from '../server/open.ts'
import { sampleDesign, sampleFlat } from '../server/sample.ts'
import { builtNow, ownersOwn, Settings, settingsFile, Sharing } from '../server/sharing.ts'
import { snapshot } from '../src/model/snapshot.ts'
import type { CloudState } from './worker.ts'
import { config, configure, done, wrangler } from './wrangler.ts'

// `pnpm cloud` puts the guest page on the owner's Cloudflare account. The first time, it also sets it up.
// `pnpm cloud --local` runs the same thing on this computer, for trying out changes to it.
// After that, `deploy-from-github.ts` can replace the page for every change on `main`.

const LOCAL_PORT = 8788
/** The design that a first setup shares, so that the first thing on Cloudflare is not someone's home. */
const TRIAL = 'made-up-flat'

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

const { values } = parseArgs({ options: { local: { type: 'boolean', default: false }, name: { type: 'string' } } })
const { local } = values
if (local && !process.env.UNFLAT_DATA) stop('Set UNFLAT_DATA to a temporary folder first, so that your own data is not used.')
if (!local && !ownersOwn())
  stop('Only the main checkout can change what guests see, and only with UNFLAT_DATA unset. For a trial, add --local.')
const built = builtNow() ?? stop('Build the app first: pnpm build')

const dir = dataDir()
const file = settingsFile(dir)
const before = existsSync(file) ? Settings.parse(JSON.parse(readFileSync(file, 'utf8'))) : null
const owner = values.name ?? before?.owner ?? (local ? 'Owner' : await ask('What do your guests call you? '))
const key = before?.key ?? randomBytes(32).toString('hex')

async function ask(question: string) {
  const lines = createInterface({ input: process.stdin, output: process.stdout })
  const answer = (await lines.question(question)).trim()
  lines.close()
  return answer || stop('Give a name with --name.')
}

configure({ OWNER: owner, ...built })

/** Asks as the owner's computer would. Null while the page is not there yet. */
async function tables({ address }: Settings) {
  try {
    const response = await fetch(new URL('/api/owner/tables', address), { method: 'POST', headers: { authorization: `Bearer ${key}` } })
    return response.ok ? ((await response.json()) as CloudState) : null
  } catch {
    return null
  }
}

/** Waits until this build answers, and makes sure its database has every table. */
async function live(settings: Settings) {
  for (let tries = 0; tries < 60; tries++) {
    const state = await tables(settings)
    if (state?.build === built.BUILD) return state
    await sleep(2000)
  }
  stop(`${settings.address} does not answer yet. New addresses can take a few minutes. Run this again later.`)
}

async function refusesStrangers({ address }: Settings) {
  for (const path of ['/api/me', '/api/owner/state', `/api/designs/${TRIAL}/copy`]) {
    const { status } = await fetch(new URL(path, address))
    if (status !== 401) stop(`${path} answered ${status} to someone without a link. Do not share anything, and report this as a bug.`)
  }
}

/** Shares a made-up flat with the owner, to look at before sharing a real one. */
async function shareTrial(settings: Settings) {
  const storage = openStorage()
  const sharing = new Sharing(storage, dir)
  const items = new Map(storage.items().map((i) => [i.id, i]))
  await sharing.publish(TRIAL, snapshot(sampleFlat, { ...sampleDesign, name: 'Made-up flat' }, items), 1)
  // Last, because having a guest is what says that the setup is done.
  const view = await sharing.addGuest(owner)
  if (!view.ready) return
  const me = view.guests.at(-1)!
  await sharing.changeGuest('PUT', `${me.id}/designs/${TRIAL}`)
  storage.close()
  console.log(`\nA made-up flat is shared with you, to try it. Open your link, on another device too:\n  ${me.link}`)
  console.log(
    `\nWhen that works, open a design in Unflat and choose Share in the menu on its name. ${settings.address} is the page's address.`,
  )
}

async function finish(settings: Settings) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 })
  const { guests } = await live(settings)
  await refusesStrangers(settings)
  console.log('The guest page is up to date, and refuses anyone without a link.')
  if (guests.length === 0) await shareTrial(settings)
  else console.log('Restart Unflat if it is running. Then open Share for each design you share, and press Update.')
}

/** Returns the address of the page. */
async function deploy(): Promise<string | undefined> {
  const temporary = mkdtempSync(join(tmpdir(), 'unflat-'))
  const secrets = join(temporary, 'secrets.json')
  const output = join(temporary, 'output.ndjson')
  try {
    writeFileSync(secrets, JSON.stringify({ OWNER_KEY: key }), { mode: 0o600 })
    const args = ['deploy', '--config', config, '--secrets-file', secrets]
    if (!(await done(wrangler(args, { WRANGLER_OUTPUT_FILE_PATH: output })))) return
    const lines = readFileSync(output, 'utf8').trim().split('\n')
    return lines.map((line) => JSON.parse(line)).find((line) => line.type === 'deploy')?.targets?.[0]
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

if (local) {
  const args = ['dev', '--config', config, '--port', String(LOCAL_PORT), '--persist-to', join(dir, 'cloud'), '--var', `OWNER_KEY:${key}`]
  wrangler([...args, '--show-interactive-dev-session=false'])
  await finish({ address: `http://localhost:${LOCAL_PORT}`, key, owner })
} else {
  if (!(await done(wrangler(['whoami', '--json'], {}, 'ignore'))) && !(await done(wrangler(['login']))))
    stop('Sign in to Cloudflare first.')
  const address = await deploy()
  if (!address) stop('Cloudflare did not take it, so guests still see what they saw before.')
  await finish({ address, key, owner })
}
