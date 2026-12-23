#!/usr/bin/env node
/**
 * One-command full test suite.
 *
 * Runs unit tests, the build/runtime performance benchmark and the encoding
 * check. Performance arguments are forwarded, for example:
 *
 *   npm run test:all -- --baseline HEAD~1 --build-runs 3 --runtime-runs 2 \
 *     --json reports/performance/latest.json --html reports/performance/latest.html
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const forwarded = process.argv.slice(2)
const started = Date.now()
const steps = [
  ['unit tests', ['--test', 'packages/gen/test/*.test.mjs', 'packages/create-chronicle-blog/test/*.test.mjs']],
  ['performance benchmark (build + runtime Web Vitals)', ['scripts/test-performance.mjs', ...forwarded]],
  ['encoding check', ['scripts/check-encoding.mjs']],
]

for (const [label, args] of steps) {
  console.log(`\n[test:all] ── ${label} ─────────────────────────────`)
  const result = spawnSync(process.execPath, args, { cwd: repo, stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(`\n[test:all] FAILED: ${label} (exit ${result.status ?? 'unknown'})`)
    process.exit(result.status || 1)
  }
}

console.log(`\n[test:all] PASS in ${((Date.now() - started) / 1000).toFixed(1)}s`)
