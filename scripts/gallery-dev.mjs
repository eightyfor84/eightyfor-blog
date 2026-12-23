#!/usr/bin/env node
/**
 * Start the Astro development server for the development-only gallery page at
 * /__gallery.
 *
 * The gallery content is a static fixture, but appearance and background
 * settings come from the active site data directory. This command enables the
 * dev-only route automatically; production builds never include it.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const forwarded = process.argv.slice(2)
const noOpen = forwarded.includes('--no-open') || process.env.GALLERY_NO_OPEN === '1'
const cliArgs = forwarded.filter((arg) => arg !== '--no-open')
const portFlag = cliArgs.findIndex((arg) => arg === '--port' || arg === '-p')
const requestedPort = portFlag >= 0 ? cliArgs[portFlag + 1] : undefined
// Keep a dedicated default port so the gallery can run alongside a normal
// Astro dev server or a static preview on 4321.
const port = requestedPort || process.env.CHRONICLE_GALLERY_PORT || '8322'
const args = [...cliArgs]
if (portFlag < 0) args.unshift('--port', port)
if (!noOpen && !args.includes('--open')) args.push('--open')

console.log(`[gallery] Astro dev server (static content + actual site settings) → http://localhost:${port}/__gallery`)
console.log(`[gallery] ${noOpen ? 'Browser auto-open disabled.' : 'Opening the gallery in your browser…'}`)

const result = spawnSync(
  'npm',
  ['run', 'dev', '--workspace=@chronicle/template-astro', '--', ...args],
  {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      CHRONICLE_GALLERY: '1',
    },
    shell: process.platform === 'win32',
  },
)

process.exit(result.status ?? 1)
