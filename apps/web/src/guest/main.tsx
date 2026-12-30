import '@fontsource-variable/familjen-grotesk'
import '../ui/styles.css'
import { loadPlugin } from '@pascal-app/core'
import { renderPlugin } from '@pascal-app/nodes/render'
import { configureViewer } from '@pascal-app/viewer'
import { createRoot } from 'react-dom/client'
import { api } from '../state/api.ts'
import { showCopy, useStore } from '../state/store.ts'
import { GuestPage } from './page.tsx'

const id = new URLSearchParams(location.search).get('design') ?? ''
let shown = 0

async function load() {
  try {
    const { copy, version } = await api.copy(id)
    if (version === shown) return
    shown = version
    document.title = copy.design.name
    showCopy(copy)
  } catch (error) {
    // What is on screen stays there.
    if (!shown) useStore.setState({ status: 'failed', failure: (error as Error).message })
  }
}

configureViewer({ assetsBaseUrl: window.location.origin })
await Promise.all([loadPlugin(renderPlugin), load()])
document.addEventListener('visibilitychange', () => !document.hidden && void load())
createRoot(document.getElementById('root')!).render(<GuestPage />)
