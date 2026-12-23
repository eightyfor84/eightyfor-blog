import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseBuildPhaseProgress } from '../../shared/src/buildProgress.ts'

const root = new URL('../../', import.meta.url)
const manager = new URL('manager/', root)

test('build notification progress comes from the generator explicit phases', () => {
  assert.deepEqual(parseBuildPhaseProgress('[chronicle-gen] ▸ 1/3 content-model preflight'), { current: 1, total: 3, label: 'content-model preflight' })
  assert.deepEqual(parseBuildPhaseProgress('\u001b[32m[chronicle-gen] ▸ 2/3 astro build\u001b[0m'), { current: 2, total: 3, label: 'astro build' })
  assert.deepEqual(parseBuildPhaseProgress('[chronicle-gen] ▸ 3/3 sync output'), { current: 3, total: 3, label: 'sync output' })
  assert.equal(parseBuildPhaseProgress('[vite-data] generator build OK'), null)
  assert.equal(parseBuildPhaseProgress('[chronicle-gen] ▸ 9/3 invalid'), null)
})

test('both CMS build transports stream phase progress into notifications', () => {
  const viteData = fs.readFileSync(new URL('vite-data.mjs', manager), 'utf8')
  const main = fs.readFileSync(new URL('electron/main.cjs', manager), 'utf8')
  const preload = fs.readFileSync(new URL('electron/preload.cjs', manager), 'utf8')
  const client = fs.readFileSync(new URL('src/composables/useAstroBuild.ts', manager), 'utf8')
  const item = fs.readFileSync(new URL('src/components/NotificationItem.vue', manager), 'utf8')
  assert.match(viteData, /parseBuildPhaseProgress\(line\)/)
  assert.match(viteData, /buildProgress: buildState\.running \? buildState\.progress : null/)
  assert.match(main, /event\.sender\.send\('build:progress', progress\)/)
  assert.match(preload, /'build:progress'/)
  assert.match(client, /data\.buildProgress/)
  assert.match(client, /bridge\.on\('build:progress'/)
  assert.match(client, /progress:\s*\{\s*current,\s*total,\s*unit: '%',\s*label:/)
  assert.match(item, /p\.label \? `\$\{p\.label\} · \$\{v\}%`/)
})
