import { defineConfig } from 'vitest/config'

// Apart from the app's own config, which opens the user's data.
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } })
