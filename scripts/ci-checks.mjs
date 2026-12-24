#!/usr/bin/env node
/**
 * Chronicle — aggregate independent CI quality checks.
 *
 * GitHub Actions stops later steps after the first failing one. That makes a
 * small advisory failure hide all the checks that would have run after it. This
 * runner executes every independent check, prints each result, and only fails
 * the process when a blocking check fails. Non-blocking checks are still
 * reported (and their logs stay visible) without hiding the other results.
 *
 * Usage:
 *   node scripts/ci-checks.mjs                 # all checks
 *   node scripts/ci-checks.mjs commands unit  # selected ids (for local use)
 *
 * Build-dependent gates (the demo build, base-path link audit and plugin
 * isolation matrix) stay in the workflow because they need the fetched demo
 * fixtures and build artifacts.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * `blocking: false` means an advisory failure is reported but does not fail the
 * job. Keep correctness gates blocking; docs drift and encoding audits are
 * advisory here. Edit this table to change a gate's severity.
 */
const checks = [
  { id: 'typecheck', label: 'Typecheck (manager / gen / shared)', args: ['run', 'typecheck'], blocking: true },
  { id: 'astro', label: 'Check Astro types (astro check)', args: ['run', 'check:astro'], blocking: true },
  { id: 'encoding', label: 'Check text encoding', args: ['run', 'check:encoding'], blocking: false },
  { id: 'commands', label: 'Check command docs', args: ['run', 'check:commands'], blocking: false },
  { id: 'markdown', label: 'Check markdown renderer parity (SSG vs CMS)', args: ['run', 'check:markdown'], blocking: true },
  { id: 'export', label: 'Check export packaging and print output', args: ['run', 'check:export'], blocking: true },
  { id: 'unit', label: 'Unit tests', args: ['test'], blocking: true },
]

const requested = new Set(process.argv.slice(2))
const selected = requested.size ? checks.filter((check) => requested.has(check.id)) : checks
if (selected.length === 0) {
  console.error(`[ci-checks] no matching check id. Available: ${checks.map((check) => check.id).join(', ')}`)
  process.exit(2)
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const results = []
for (const check of selected) {
  console.log(`\n[ci-checks] ▶ ${check.label}${check.blocking ? '' : ' (non-blocking)'}`)
  const started = Date.now()
  // Pass one command string to the shell (all argument fragments here are
  // static, safe words) so Node 24 does not emit its DEP0190 shell+args warning.
  const result = spawnSync(`${npm} ${check.args.join(' ')}`, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
    shell: true,
  })
  const status = result.status ?? 1
  const ms = Date.now() - started
  results.push({ id: check.id, label: check.label, blocking: check.blocking, status, ms })
  console.log(`[ci-checks] ${status === 0 ? 'PASS' : 'FAIL'} ${check.id} (${ms} ms)`)
}

console.log('\n[ci-checks] summary')
for (const result of results) {
  const state = result.status === 0 ? 'PASS' : result.blocking ? 'FAIL' : 'WARN'
  console.log(`  ${state.padEnd(4)} ${result.id.padEnd(10)} ${String(Math.round(result.ms / 100) / 10).padStart(6)}s  ${result.label}`)
}
const blockingFailed = results.filter((result) => result.blocking && result.status !== 0)
const advisoryFailed = results.filter((result) => !result.blocking && result.status !== 0)
if (advisoryFailed.length) {
  console.warn(`[ci-checks] ${advisoryFailed.length} non-blocking check(s) failed: ${advisoryFailed.map((result) => result.id).join(', ')}`)
}
if (blockingFailed.length) {
  console.error(`[ci-checks] FAILED (${blockingFailed.length} blocking): ${blockingFailed.map((result) => result.id).join(', ')}`)
  process.exit(1)
}
console.log(`[ci-checks] PASS — ${results.length} check(s) completed${advisoryFailed.length ? `, ${advisoryFailed.length} advisory failure(s)` : ''}`)
