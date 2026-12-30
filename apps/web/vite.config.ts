import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { handle } from './server/api.ts'
import { openStorage } from './server/open.ts'

const api: Plugin = {
  name: 'unflat-api',
  configureServer(server) {
    const storage = openStorage()
    server.middlewares.use((req, res, next) => {
      if (!handle(storage, req, res)) next()
    })
  },
}

export default defineConfig({
  plugins: [react(), api],
  server: { port: 5180 },
  build: { target: 'esnext', chunkSizeWarningLimit: 6000, rolldownOptions: { input: ['index.html', 'guest/index.html'] } },
})
