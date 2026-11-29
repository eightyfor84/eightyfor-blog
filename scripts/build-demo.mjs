#!/usr/bin/env node
/**
 * Build the local demo content (`demo/`) into `dist-demo/`.
 *
 * Local-first: this command never fetches from the demo branch. Use
 * `npm run demo:fetch` (or `npm run demo:fetch -- --force`) explicitly when
 * you want to replace the local demo with the upstream copy.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO_DIR = path.join(ROOT, 'demo')

if (!fs.existsSync(DEMO_DIR)) {
  console.error('[build:demo] demo/ is missing — run: npm run demo:fetch')
  process.exit(1)
}

const result = spawnSync(
  process.execPath,
  [
    path.join(ROOT, 'packages', 'gen', 'bin', 'cli.mjs'),
    'build',
    '--dataDir',
    'demo',
    '--codeDir',
    'packages/template-astro',
    '--targetDir',
    'dist-demo',
    ...process.argv.slice(2),
  ],
  { cwd: ROOT, stdio: 'inherit', env: process.env },
)

process.exit(result.status ?? 1)
