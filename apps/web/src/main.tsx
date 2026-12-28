import '@fontsource-variable/familjen-grotesk'
import './ui/styles.css'
import { loadPlugin } from '@pascal-app/core'
import { renderPlugin } from '@pascal-app/nodes/render'
import { configureViewer } from '@pascal-app/viewer'
import { createRoot } from 'react-dom/client'
import { load } from './state/store.ts'
import { App } from './ui/app.tsx'

configureViewer({ assetsBaseUrl: window.location.origin })
await Promise.all([loadPlugin(renderPlugin), load()])
createRoot(document.getElementById('root')!).render(<App />)
