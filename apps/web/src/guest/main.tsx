import '@fontsource-variable/familjen-grotesk'
import '../ui/styles.css'
import { loadPlugin } from '@pascal-app/core'
import { renderPlugin } from '@pascal-app/nodes/render'
import { configureViewer } from '@pascal-app/viewer'
import { createRoot } from 'react-dom/client'
import type { Me } from '../../cloud/worker.ts'
import { SharedCopy } from '../model/snapshot.ts'
import { api, guestApi } from '../state/api.ts'
import { refreshComments, showCopy, useStore } from '../state/store.ts'
import { GuestPage } from './page.tsx'

// On the owner's computer this page is at `/guest/`, as a preview. On Cloudflare it is the first page.
const preview = location.pathname.startsWith('/guest')
let id = new URLSearchParams(location.search).get('design') ?? ''
let shown = 0

/** Finds out who is looking. The part of the link after `#` signs them in, and then leaves the address bar. */
async function meet(): Promise<Me | null> {
  if (preview) return null
  if (location.hash.length > 1) {
    await guestApi.signIn(location.hash.slice(1))
    history.replaceState(null, '', location.pathname + location.search)
  }
  const me = await guestApi.me()
  if (!id && me.designs.length === 1) id = me.designs[0]!.id
  useStore.setState({ host: me.owner })
  return me
}

async function load() {
  try {
    const answer = await api.copy(id)
    if (answer.version === shown) return
    const copy = SharedCopy.safeParse(answer.copy)
    // The page and the copy are from different versions of Unflat, until the owner updates the copy.
    if (!copy.success) throw new Error('This design is being updated. Try again later.')
    shown = answer.version
    document.title = copy.data.design.name
    // Comments go by the ID that Cloudflare knows the design by. The copy does not say what it is on the owner's computer.
    showCopy({ ...copy.data, design: { ...copy.data.design, id } })
  } catch (error) {
    // What is on screen stays there.
    if (!shown) fail(error)
  }
}

const fail = (error: unknown) => useStore.setState({ status: 'failed', failure: (error as Error).message })

configureViewer({ assetsBaseUrl: window.location.origin })
const [me] = await Promise.all([
  meet().catch((error: unknown) => {
    fail(error)
    return null
  }),
  loadPlugin(renderPlugin),
])
if (id && useStore.getState().status !== 'failed') {
  const look = () => Promise.all([load(), refreshComments()])
  await load()
  void refreshComments()
  document.addEventListener('visibilitychange', () => !document.hidden && void look())
}
createRoot(document.getElementById('root')!).render(<GuestPage me={me} id={id} />)
