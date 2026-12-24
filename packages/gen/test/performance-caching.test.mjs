import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const template = new URL('../../template-astro/', import.meta.url)

test('rare symbols do not trigger the full 352KB font and the latin face keeps async loading', () => {
  const themeInit = fs.readFileSync(new URL('src/ui-runtime/aurora/components/UiInit.astro', template), 'utf8')
  assert.match(themeInit, /rel="stylesheet" href=\{withBase\("\/fonts\/inter.css"\)\} media="print"/)
  assert.doesNotMatch(themeInit, /rel="preload"[^>]+InterVariable-latin\.woff2/)
  const css = fs.readFileSync(new URL('public/fonts/inter.css', template), 'utf8')
  const faces = [...css.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)].map((match) => match[1])
  const full = faces.filter((face) => /src:\s*url\('InterVariable(?:-Italic)?\.woff2'\)/.test(face))
  assert.equal(full.length, 4)
  for (const face of full) {
    const range = face.match(/unicode-range:\s*([^;]+);/)?.[1] || ''
    assert.equal(range.includes('221E'), false, '∞ should fall back instead of fetching the full font')
    assert.match(range, /U\+0400-0479/, 'extended/Cyrillic coverage stays in the full face')
    assert.match(range, /U\+1F00-1F15|U\+1F80-1FB4|U\+1FF6-1FFE/, 'Greek extended coverage stays in the full face')
  }
})

test('recent-update git reads are memoized within a short lived build/dev window', () => {
  const source = fs.readFileSync(new URL('src/utils/site/recentUpdates.ts', template), 'utf8')
  assert.match(source, /async function computeRecentUpdates\(opts:/)
  assert.match(source, /const recentUpdatesCache = new Map/)
  assert.match(source, /RECENT_UPDATES_CACHE_TTL = 30_000/)
  assert.match(source, /export async function getRecentUpdates\(opts:[\s\S]*?const hit = recentUpdatesCache\.get\(key\)[\s\S]*?if \(hit\) return hit\.value/)
  assert.match(source, /if \(process\.env\.CHRONICLE_MOCK_RECENT_UPDATES\) return computeRecentUpdates\(opts\)/)
})

test('plugin/site YAML parsing is cached by file stat and the merged root does not mutate cached input', () => {
  const source = fs.readFileSync(new URL('src/utils/site/pluginConfigs.ts', template), 'utf8')
  assert.match(source, /const yamlFileCache = new Map/)
  assert.match(source, /hit\.mtimeMs === stat\.mtimeMs && hit\.ctimeMs === stat\.ctimeMs && hit\.size === stat\.size/)
  assert.match(source, /yamlFileCache\.set\(file, \{ mtimeMs: stat\.mtimeMs, ctimeMs: stat\.ctimeMs, size: stat\.size, value \}\)/)
  assert.match(source, /const site = \{ \.\.\.\(parseYaml\(siteFile\) \?\? \{\}\) \}/)
  assert.match(source, /catch \{\s*yamlFileCache\.delete\(file\)/)
})

test('rail-example plugin is not shipped, registered or configured in the starter', () => {
  const repo = new URL('../../../', import.meta.url)
  assert.equal(fs.existsSync(new URL('packages/template-astro/src/plugins/rail-example', repo)), false)
  assert.equal(fs.existsSync(new URL('data/plugins/rail-example', repo)), false)
  const registry = fs.readFileSync(new URL('packages/template-astro/src/plugins/generated-registry.ts', repo), 'utf8')
  const configs = fs.readFileSync(new URL('packages/template-astro/src/utils/site/pluginConfigs.ts', repo), 'utf8')
  assert.doesNotMatch(registry, /rail-example|rail_example|railExample/)
  assert.doesNotMatch(configs, /rail-example|railExample/)
})

test('CMS update and build-status checks stay off the event loop and defer until after first paint', () => {
  const repo = new URL('../../../', import.meta.url)
  const server = fs.readFileSync(new URL('packages/manager/vite-data.mjs', repo), 'utf8')
  assert.match(server, /function runProcess\(command, args, \{ timeout = 20000, env = process\.env \} = \{\}\) \{[\s\S]*?child = spawn\(command, args/)
  assert.match(server, /async function readGitProxy\(\)/)
  assert.match(server, /async function lsRemoteTags\(proxy\)/)
  assert.match(server, /async function resolveLatestTag\(\{ force = false \} = \{\}\)/)
  assert.match(server, /let latestTagInFlight = null/)
  assert.match(server, /if \(latestTagInFlight\) return latestTagInFlight/)
  assert.match(server, /const info = await resolveLatestTag\(/)
  const latestTagSection = server.slice(server.indexOf('const latestTagCache'), server.indexOf('export default function chronicleData'))
  assert.doesNotMatch(latestTagSection, /spawnSync|execSync|execFileSync/, 'remote version checks must not block the Vite request loop')
  assert.match(server, /const previewProbeCache = new Map\(\)/)
  assert.match(server, /const galleryProbeCache = new Map\(\)/)
  assert.match(server, /function cachedProbe\(cache, key, ttl, loader\)/)
  assert.match(server, /if \(hit\?\.pending\) return hit\.pending/)
  assert.match(server, /const probe = await cachedProbe\(galleryProbeCache, GALLERY_DEV_PORT, 1500/)
  assert.match(server, /const probe = await cachedProbe\(previewProbeCache, port, 1000/)

  const preview = fs.readFileSync(new URL('packages/manager/src/composables/usePreviewStatus.ts', repo), 'utf8')
  const gallery = fs.readFileSync(new URL('packages/manager/src/composables/useGalleryStatus.ts', repo), 'utf8')
  for (const hook of [preview, gallery]) {
    assert.match(hook, /let inFlight: Promise<void> \| null = null/)
    assert.match(hook, /if \(inFlight\) return inFlight/)
    assert.match(hook, /if \(typeof window\.requestIdleCallback === 'function'\) window\.requestIdleCallback\(start, \{ timeout: 1500 \}\)/)
    assert.match(hook, /\}, 1500\)/)
  }
  const updateCard = fs.readFileSync(new URL('packages/manager/src/components/TemplateUpdateCard.vue', repo), 'utf8')
  assert.match(updateCard, /window\.requestIdleCallback\(run, \{ timeout: 2500 \}\)/)
  assert.match(updateCard, /else window\.setTimeout\(run, 350\)/)
})
