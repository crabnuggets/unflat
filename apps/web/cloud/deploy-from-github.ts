import { builtNow } from '../server/sharing.ts'
import { config, configure, done, NAME, wrangler } from './wrangler.ts'

// GitHub runs this after each change on `main`, to replace the guest page that `pnpm cloud` once set up. Cloudflare
// keeps the owner's key and name, so GitHub has neither. Anyone can read what this prints.

function stop(message: string): never {
  console.error(`::error::${message}`)
  process.exit(1)
}

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
if (!account || !token) stop('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not both set.')
const built = builtNow() ?? stop('Build the app first: pnpm build')

const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${NAME}/settings`, {
  headers: { authorization: `Bearer ${token}` },
})
if (response.status === 404) stop('There is no guest page yet. Run pnpm cloud on your computer first.')
if (!response.ok) stop(`Cloudflare answered ${response.status}. Check CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.`)
interface Binding {
  name: string
  text?: string
  id?: string
  namespace_id?: string
}
const { result } = (await response.json()) as { result: { bindings: Binding[] } }
const live = Object.fromEntries(result.bindings.map((binding) => [binding.name, binding]))

if (live.FORMAT?.text !== built.FORMAT)
  stop(
    'Guests keep the page they have, because this version cannot work with what is shared now. In your main checkout, run git pull, pnpm install, pnpm build and pnpm cloud. Then restart Unflat and press Update on each design you share.',
  )
// Such as when an old run is started again.
if (Number(live.CODE_TIME?.text) > Number(built.CODE_TIME)) {
  console.log('::notice::Guests already have a newer version.')
  process.exit()
}

const [database, files] = [live.DB?.id, live.FILES?.namespace_id]
if (!database || !files) stop('The guest page has no database or no storage. Run pnpm cloud on your computer.')
configure({ ...built }, { database, files })
// Wrangler would print the address of the page.
if (!(await done(wrangler(['deploy', '--config', config, '--keep-vars'], { WRANGLER_LOG: 'error' }))))
  stop('Cloudflare did not take it, so guests still see what they saw before.')
console.log('Guests now get this version.')
