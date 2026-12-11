/**
 * Chronicle Gen — build profiler tests (node:test)
 *
 * The profiler must be a strict no-op unless enabled: identity wrapping, silent
 * recording, and a JSON payload that survives a merge from both build sides.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  withBuildProfile,
  setProfileEnabled,
  isProfileEnabled,
  recordPhase,
  recordHook,
  flushProfile,
  readProfile,
  printBuildReport,
} from '../src/builder/profile.mjs'

test('disabled: wraps nothing and records nothing', () => {
  const integrations = [{ name: 'a', hooks: { 'astro:build:done': async () => {} } }]
  assert.equal(withBuildProfile(integrations), integrations, 'returns the same array instance')
  assert.equal(isProfileEnabled(), false)

  const before = process.stdout.write
  let written = ''
  process.stdout.write = (chunk) => { written += String(chunk); return true }
  try {
    recordPhase('nope', 12)
    recordHook('nope', 34)
  } finally {
    process.stdout.write = before
  }
  assert.equal(written, '', 'no output while disabled')
})

test('enabled: times hooks, keeps arguments and return value', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chron-profile-'))
  process.env.CHRONICLE_PROFILE_OUT = path.join(dir, 'profile.json')
  setProfileEnabled(true)

  const log = console.log
  console.log = () => {}
  try {
    const seen = []
    const integrations = [{
      name: 'demo',
      hooks: {
        'astro:build:done': async ({ pages }) => { seen.push(pages); return 'done' },
        'astro:config:setup': 'not-a-function',
      },
    }]
    const [wrapped] = withBuildProfile(integrations)
    assert.notEqual(wrapped, integrations[0], 'integration is copied, not mutated')
    assert.equal(wrapped.hooks['astro:config:setup'], 'not-a-function', 'non-function hooks pass through')

    const result = await wrapped.hooks['astro:build:done']({ pages: 3 })
    assert.equal(result, 'done', 'return value is preserved')
    assert.deepEqual(seen, [3], 'arguments are preserved')

    recordPhase('phase', 5)
    const payload = flushProfile({ hooks: [{ name: 'demo', ms: 7 }] })
    assert.equal(payload.phases[0].name, 'phase')
    assert.equal(payload.hooks[0].ms, 7, 'explicit hooks win over recorded ones')

    const onDisk = readProfile()
    assert.equal(onDisk.version, 1)
    assert.ok(fs.existsSync(process.env.CHRONICLE_PROFILE_OUT))
    assert.doesNotThrow(() => printBuildReport())
  } finally {
    console.log = log
    setProfileEnabled(false)
    delete process.env.CHRONICLE_PROFILE_OUT
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('withBuildProfile tolerates non-array input', () => {
  setProfileEnabled(true)
  const log = console.log
  console.log = () => {}
  try {
    assert.equal(withBuildProfile(undefined), undefined)
    assert.equal(withBuildProfile(null), null)
  } finally {
    console.log = log
    setProfileEnabled(false)
  }
})
