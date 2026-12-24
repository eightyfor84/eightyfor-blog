import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = path => fs.readFileSync(new URL(path, root), 'utf8')
const globalCss = read('template-astro/src/ui-runtime/aurora/styles/global.css')
const criticalBase = read('template-astro/src/ui-runtime/aurora/styles/critical/critical-base.css')
const criticalCollection = read('template-astro/src/plugins/magazine/styles/critical.css')
const collection = read('template-astro/src/plugins/magazine/CollectionDetail.astro')

const tokens = {
  '--chr-z-background': '0',
  '--chr-z-content': '1',
  '--chr-z-app-backdrop': '0',
  '--chr-bg-surface-level': '0',
  '--chr-bg-image-level': '1',
  '--chr-bg-effect-level': '2',
  '--chr-bg-video-level': '3',
  '--chr-bg-overlay-level': '4',
}

test('critical and async CSS share one semantic background/content stacking scale', () => {
  for (const css of [globalCss, criticalBase]) {
    for (const [name, value] of Object.entries(tokens)) {
      assert.match(css, new RegExp(`${name}:\\s*${value}\\s*;`), `${name} must be present with the same value for first-paint parity`)
    }
  }
  assert.match(criticalBase, /#app\s*\{[\s\S]*?z-index:var\(--chr-z-content\);\s*isolation:isolate;/)
  assert.match(criticalBase, /#chr-bg-layer\s*\{[^}]*z-index:var\(--chr-z-background\);\s*isolation:isolate;/)
  assert.match(globalCss, /#app\s*\{\s*position:\s*relative;\s*z-index:\s*var\(--chr-z-content\);\s*isolation:\s*isolate;/)
  assert.match(globalCss, /#chr-bg-layer\s*\{[\s\S]*?z-index:\s*var\(--chr-z-background\);\s*isolation:\s*isolate;/)
})

test('background slots ascend from local zero inside an isolated stack below content', () => {
  const slots = [
    [/\.bg-surface\s*\{[^}]*z-index:\s*var\(--chr-bg-surface-level\);/s, 'surface'],
    [/\.bg-image\s*\{[^}]*z-index:\s*var\(--chr-bg-image-level\);/s, 'image'],
    [/\.bg-layer\s*\{[^}]*z-index:\s*var\(--chr-bg-effect-level\);/s, 'effect layer'],
    [/\.bg-video\s*\{[^}]*z-index:\s*var\(--chr-bg-video-level\);/s, 'video'],
    [/\.bg-overlay\s*\{[^}]*z-index:\s*var\(--chr-bg-overlay-level\);/s, 'overlay'],
  ]
  for (const [pattern, name] of slots) assert.match(globalCss, pattern, `${name} uses its semantic local slot`)
  assert.ok(Number(tokens['--chr-z-background']) < Number(tokens['--chr-z-content']))
  for (const name of ['--chr-bg-surface-level', '--chr-bg-image-level', '--chr-bg-effect-level', '--chr-bg-video-level', '--chr-bg-overlay-level']) {
    assert.ok(Number(tokens[name]) >= 0, `${name} must be non-negative; order ascends inside the isolated background`)
  }
  assert.match(criticalBase, /#app\s*[\s\S]*?position:relative;\s*z-index:var\(--chr-z-content\);\s*isolation:isolate;/, 'critical app rule creates the top-level content context on first paint')
})

test('background layer markup keeps a hard stacking context independent of theme CSS', () => {
  const layout = read('template-astro/src/components/layout/Layout.astro')
  // Even if a host theme omits the #chr-bg-layer isolation rule (or a cascade
  // override changes it), the inline style traps every .bg-layer z-index inside
  // the background stack below #app and the collection detail cover.
  assert.match(layout, /id="chr-bg-layer"[^>]*style="isolation:isolate;z-index:var\(--chr-z-background\)"/)
  const detail = read('template-astro/src/plugins/magazine/CollectionDetail.astro')
  assert.match(detail, /\.detail-cover-bg\s*\{[\s\S]*?z-index:\s*var\(--chr-z-app-backdrop\);[\s\S]*?isolation:\s*isolate;/)
})

test('collection detail cover uses the semantic app-backdrop slot in both component and critical CSS', () => {
  for (const css of [collection, criticalCollection]) {
    assert.match(css, /\.detail-cover-bg\s*\{[\s\S]*?z-index:\s*var\(--chr-z-app-backdrop\);\s*isolation:\s*isolate;/)
    assert.doesNotMatch(css, /\.detail-cover-bg\s*\{[^}]*opacity\s*:/s, 'the fullscreen cover must not let background layers show through')
  }
  assert.match(collection, /\.collection-container\s*\{[\s\S]*?z-index:\s*1;/)
  assert.match(collection, /\.collection-main,\s*\n\s*\.layer-detail\s*\{[\s\S]*?z-index:\s*1;/)
})

test('single-language 404 is a real error page, not a locale redirect', () => {
  const single = read('template-astro/src/routes/preset-single.ts')
  const notFound = read('template-astro/src/pages/404.astro')
  assert.match(single, /redirects:\s*false/)
  assert.match(notFound, /class="error-shell"/)
  assert.match(notFound, /页面未找到/)
  assert.match(notFound, /Page not found/)
  assert.doesNotMatch(notFound, /http-equiv=["']refresh|window\.location\.(?:replace|assign|href)\s*=/, '404 content must not redirect away or replace the URL')
})
