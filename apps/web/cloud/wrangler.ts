import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { bundle } from '../server/sharing.ts'

/** What the Worker is called on Cloudflare. */
export const NAME = 'unflat'
export const config = join(bundle, 'wrangler.json')

/** Tells Wrangler what to deploy, and where the data is. Without that it looks, and makes what it does not find. */
export function configure(vars: Record<string, string>, { database, files }: { database?: string; files?: string } = {}) {
  writeFileSync(
    config,
    JSON.stringify({
      name: NAME,
      main: 'worker.ts',
      compatibility_date: '2026-12-17',
      workers_dev: true,
      preview_urls: false,
      assets: { directory: 'site', run_worker_first: ['/api/*', '/models/*', '/comments/*'] },
      d1_databases: [{ binding: 'DB', database_name: 'unflat', database_id: database }],
      kv_namespaces: [{ binding: 'FILES', id: files }],
      vars,
    }),
  )
}

export function wrangler(args: string[], env: NodeJS.ProcessEnv = {}, stdio: 'inherit' | 'ignore' = 'inherit') {
  const program = join(createRequire(import.meta.url).resolve('wrangler/package.json'), '../bin/wrangler.js')
  return spawn(process.execPath, [program, ...args], { stdio, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...env } })
}

export const done = (child: ReturnType<typeof wrangler>) =>
  new Promise<boolean>((resolve) => child.on('close', (code) => resolve(code === 0)))
