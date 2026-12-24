import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

import {
  RESPONSIVE_WIDTHS,
  RESPONSIVE_USAGE_WIDTHS,
  responsiveSrcset,
  responsiveVariant,
  responsiveWidthsForIntrinsic,
  tierForRequestedWidth,
} from '../../shared/src/responsiveImage.ts'
import {
  backgroundVideoMaxHeight,
  isDecorativeVideoLayer,
  isLayerVideoOutputAtHeight,
  layerVideoOutputBase,
} from '../../shared/src/background.ts'
import { responsiveWidthsForSource } from '../../template-astro/src/utils/content/responsiveImageSource.ts'
import {
  IMAGE_WIDTHS,
  createMarkupReader,
  findMissingCompressedReferences,
  planImageWork,
  variantCacheKey,
} from '../../template-astro/astro-media-pipeline.mjs'

const require = createRequire(import.meta.url)
const videoConvert = require('../../manager/electron/video-convert.cjs')
const repoRoot = new URL('../../../', import.meta.url)
const read = (rel) => fs.readFileSync(new URL(rel, repoRoot), 'utf8')

// Self-contained image fixtures: downstream repos have their own data/ and no
// demo/ checkout, so the source-width tests must not depend on demo assets.
const fixtureDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-media-test-'))
const writePngHeader = (rel, width, height) => {
  const file = path.join(fixtureDataDir, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const header = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0)
  header.writeUInt32BE(width, 16)
  header.writeUInt32BE(height, 20)
  fs.writeFileSync(file, header)
}
writePngHeader('assets/meow.jpg', 1280, 960)
writePngHeader('assets/demo-desktop.png', 1800, 1125)
writePngHeader('assets/demo-mobile.png', 393, 852)
process.env.CHRONICLE_DATA_DIR = fixtureDataDir
after(() => fs.rmSync(fixtureDataDir, { recursive: true, force: true }))

test('each placement declares only its legal tiers and fullscreen narrows to one choice', () => {
  assert.deepEqual([...RESPONSIVE_WIDTHS], [160, 360, 720, 1440])
  assert.deepEqual([...RESPONSIVE_USAGE_WIDTHS.avatar], [160])
  assert.deepEqual([...RESPONSIVE_USAGE_WIDTHS.thumbnail], [360])
  assert.deepEqual([...RESPONSIVE_USAGE_WIDTHS.card], [360])
  assert.deepEqual([...RESPONSIVE_USAGE_WIDTHS.inline], [720])
  assert.deepEqual([...RESPONSIVE_USAGE_WIDTHS.carousel], [720])
  assert.deepEqual([...RESPONSIVE_USAGE_WIDTHS.default], [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('avatar', 2000), [160])
  assert.deepEqual(responsiveWidthsForIntrinsic('thumbnail', 2000), [360])
  assert.deepEqual(responsiveWidthsForIntrinsic('card', 2000), [360])
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 2000), [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('carousel', 2000), [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('default', 2000), [720])
})

test('no placement ever emits a tier wider than the source', () => {
  assert.deepEqual(responsiveWidthsForIntrinsic('avatar', 120), [])
  assert.deepEqual(responsiveWidthsForIntrinsic('card', 300), [])
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 719), [])
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 720), [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 1439), [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 5000), [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('card', 359), [])
  assert.deepEqual(responsiveWidthsForIntrinsic('card', 360), [360])
})

test('fullscreen uses exactly one of 720 or 1440 based on the intrinsic width', () => {
  assert.deepEqual(responsiveWidthsForIntrinsic('hero', 1440), [1440])
  assert.deepEqual(responsiveWidthsForIntrinsic('hero', 4000), [1440])
  assert.deepEqual(responsiveWidthsForIntrinsic('fullscreen', 1439), [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('cover', 720), [720])
  assert.deepEqual(responsiveWidthsForIntrinsic('hero', 719), [])
  for (const width of [4000, 1440, 1439, 720, 719, 300]) {
    const widths = responsiveWidthsForIntrinsic('hero', width)
    assert.ok(widths.length <= 1, `hero at ${width}px must never output both tiers`)
  }
})

test('explicit Markdown pixel hints select the next tier up, bounded by the source', () => {
  assert.equal(tierForRequestedWidth(1), 160)
  assert.equal(tierForRequestedWidth(160), 160)
  assert.equal(tierForRequestedWidth(161), 360)
  assert.equal(tierForRequestedWidth(300), 360)
  assert.equal(tierForRequestedWidth(500), 720)
  assert.equal(tierForRequestedWidth(720), 720)
  assert.equal(tierForRequestedWidth(721), 1440)
  assert.equal(tierForRequestedWidth(2000), 1440)
  // =x300 on a 1580x810 source derives ~585px display width → 720w.
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 1580, 585), [720])
  // =500x300 on a 1580px source → 720w.
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 1580, 500), [720])
  // Constrained by the source: 1000px requested on a 1280px source cannot use 1440.
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 1280, 1000), [720])
  // 380px requested from a 393px source would need 720 (too wide) → largest legal 360.
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 393, 380), [360])
  assert.deepEqual(responsiveWidthsForIntrinsic('inline', 100, 50), [])
})

test('source-aware helper resolves local widths and never references missing variants', () => {
  // meow.jpg is 1280 wide: below 1440 → hero is the 720 tier.
  assert.deepEqual(responsiveWidthsForSource('/assets/meow.jpg', 'hero'), [720])
  assert.deepEqual(responsiveWidthsForSource('/assets/demo-desktop.png', 'hero'), [1440])
  assert.deepEqual(responsiveWidthsForSource('/assets/demo-mobile.png', 'hero'), [])
  assert.deepEqual(responsiveWidthsForSource('/assets/demo-mobile.png', 'inline'), [])
  assert.deepEqual(responsiveWidthsForSource('/assets/meow.jpg', 'avatar'), [160])
  assert.deepEqual(responsiveWidthsForSource('/assets/meow.jpg', 'card'), [360])
  assert.deepEqual(responsiveWidthsForSource('/assets/meow.jpg', 'inline'), [720])
  assert.deepEqual(responsiveWidthsForSource('/assets/meow.jpg', 'inline', { requestedWidth: 500 }), [720])
  assert.deepEqual(responsiveWidthsForSource('/assets/missing.jpg', 'inline'), [])
  assert.deepEqual(responsiveWidthsForSource('https://example.com/a.jpg', 'inline'), [])
  assert.deepEqual(responsiveWidthsForSource('/assets/meow.webp', 'inline'), [])
  const srcset = responsiveSrcset('/assets/meow.jpg', 'webp', responsiveWidthsForSource('/assets/meow.jpg', 'inline'))
  assert.equal(srcset, '/assets/meow-720w.webp 720w')
  assert.doesNotMatch(srcset, /(?:160|360|1440)w/)
})

test('unreferenced images are not planned for encoding', () => {
  const plan = planImageWork({ name: 'photo.jpg', relDir: 'assets', intrinsicWidth: 2000, hasFile: () => false })
  assert.equal(plan.needBaseWebp, false)
  assert.equal(plan.needBaseAvif, false)
  assert.deepEqual(plan.variantFiles, [])
})

test('only actual usage tiers are planned, and each requested variant is planned once', () => {
  const referenced = new Set(['photo-160w.avif', 'photo-160w.webp', 'photo-360w.webp'])
  const plan = planImageWork({
    name: 'photo.jpg', relDir: 'assets', intrinsicWidth: 2000,
    hasFile: (_dir, file) => referenced.has(file),
  })
  assert.deepEqual(plan.variantFiles.map((v) => v.width), [160, 360])
  assert.equal(plan.variantFiles[0].needAvif, true)
  assert.equal(plan.variantFiles[0].needWebp, true)
  assert.equal(plan.variantFiles[1].needAvif, false)
  assert.equal(plan.variantFiles[1].needWebp, true)
  assert.equal(plan.needBaseWebp, false)
  assert.equal(plan.needBaseAvif, false)
})

test('planning never upscales beyond the intrinsic width', () => {
  const hasFile = () => true
  assert.deepEqual(planImageWork({ name: 'a.jpg', relDir: '.', intrinsicWidth: 400, hasFile }).variantFiles.map((v) => v.width), [160, 360])
  assert.deepEqual(planImageWork({ name: 'a.jpg', relDir: '.', intrinsicWidth: 100, hasFile }).variantFiles, [])
  assert.deepEqual(planImageWork({ name: 'a.jpg', relDir: '.', intrinsicWidth: 0, hasFile }).variantFiles, [])
  assert.deepEqual(planImageWork({ name: 'a.gif', relDir: '.', intrinsicWidth: 4000, hasFile }).variantFiles, [])
})

test('cache keys include source path, width, format and quality', () => {
  const keys = [
    variantCacheKey('a.jpg', 160, 'webp', 80),
    variantCacheKey('a.jpg', 360, 'webp', 80),
    variantCacheKey('a.jpg', 160, 'avif', 80),
    variantCacheKey('a.jpg', 160, 'webp', 50),
    variantCacheKey('a.jpg', null, 'webp', 80),
  ]
  assert.equal(new Set(keys).size, keys.length)
  assert.match(keys[0], /a\.jpg\|160\|webp\|q80$/)
  assert.match(keys[4], /a\.jpg\|full\|webp\|q80$/)
})

test('markup reader sees HTML and CSS references, encodings, and filename boundaries', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-markup-'))
  try {
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true })
    fs.mkdirSync(path.join(dir, '_astro'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), '<img srcset="/assets/cat%20photo-720w.avif 720w, /assets/cat%20photo-720w.webp 720w">')
    fs.writeFileSync(path.join(dir, '_astro', 'page.css'), '.x{background-image:url("/assets/bg-1440w.webp")}')
    const markup = createMarkupReader(dir)
    assert.equal(markup.has('assets', 'cat photo-720w.avif'), true)
    assert.equal(markup.has('assets', 'cat photo-720w.webp'), true)
    assert.equal(markup.hasSource('assets', 'cat photo'), true)
    assert.equal(markup.hasSource('assets', 'cat'), false)
    assert.equal(markup.has('assets', 'cat photo-360w.webp'), false)
    assert.equal(markup.has('assets', 'bg-1440w.webp'), true)
    assert.equal(markup.has('assets', 'bg-720w.webp'), false)
    assert.equal(markup.hasSource('assets', 'bg'), true)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('build-end validation reports missing compressed references and ignores external URLs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-validate-'))
  try {
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'blog'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'assets', 'ok-720w.avif'), 'x')
    fs.writeFileSync(path.join(dir, 'blog', 'index.html'), [
      '<img src="/assets/ok-720w.avif">',
      '<img src="/assets/missing-1440w.webp">',
      '<img src="https://cdn.example.com/ext-1440w.avif">',
      '<div style="background-image:url(&quot;/assets/missing-360w.avif&quot;)"></div>',
      // Script constants and prose/code samples are not network requests.
      '<script>const sample = "photo.webp"; const srcset = "photo.avif 720w";</script>',
      '<pre><code><span class="hljs-tag">&lt;<span class="hljs-name">source</span> <span class="hljs-attr">srcset</span>=<span class="hljs-string">&quot;photo.avif&quot;</span>&gt;</span></code></pre>',
    ].join(''))
    const missing = findMissingCompressedReferences(dir, '/')
    assert.deepEqual(missing.map((m) => m.url).sort(), ['/assets/missing-1440w.webp', '/assets/missing-360w.avif'])
    // A deploy base prefix is stripped before the dist lookup.
    fs.writeFileSync(path.join(dir, 'blog', 'index.html'), '<img src="/chronicle/assets/ok-720w.avif">')
    assert.deepEqual(findMissingCompressedReferences(dir, '/chronicle/'), [])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('background layers request compressed candidates for all fit modes', () => {
  const layout = read('packages/template-astro/src/components/layout/Layout.astro')
  const studio = read('packages/manager/src/components/BackgroundStudio.vue')
  const layerRenderer = read('packages/manager/src/components/BackgroundLayerRenderer.vue')
  assert.match(layout, /responsiveWidthsForSource\(imageUrl, 'hero'\)/)
  assert.match(layout, /<source srcset=\{responsiveSrcset\(imageUrl, 'avif', imageWidths\)\}/)
  assert.match(layout, /<source srcset=\{responsiveSrcset\(imageUrl, 'webp', imageWidths\)\}/)
  assert.match(layout, /image-src/)
  assert.match(layout, /bgCssImageDeclarations/)
  assert.match(layout, /image-set\(/)
  assert.match(layout, /background-image:\$\{bgCssUrl\(webp\)\}/)
  assert.doesNotMatch(layout, /style=\{\{\s*opacity:\s*mediaOpacity,\s*backgroundImage:\s*`url\("\$\{imageUrl\}"\)`/)
  assert.match(layout, /posterWidths = responsiveWidthsForSource\(posterUrl, 'hero'\)/)
  assert.match(layout, /<video\s+class="bg-video"/)
  assert.match(studio, /previewMediaSrcset\(layer\.src \|\| layer\.fallback, 'avif', 'hero'\)/)
  assert.match(studio, /previewCssImage\(url, 'hero'\)/)
  assert.match(layerRenderer, /previewCssImage\(url, 'hero'\)/)
  assert.match(layerRenderer, /previewMediaSrcset\(layer\.fallback, 'avif', 'hero'\)/)
  // Legacy directory background + legacy candidate fields stay in 4.x.
  assert.match(layout, /explicitBackgroundLayers\.length/)
  assert.match(layout, /settings\?\.backgroundCandidates/)
  assert.match(layout, /backgroundPosterCandidates/)
})

test('background video target height follows layer geometry, not global blur', () => {
  assert.equal(backgroundVideoMaxHeight({}), 1080)
  assert.equal(backgroundVideoMaxHeight({ mode: 'cover' }), 1080)
  assert.equal(backgroundVideoMaxHeight({ mode: 'contain' }), 1080)
  assert.equal(backgroundVideoMaxHeight({ mode: 'fill' }), 1080)
  assert.equal(backgroundVideoMaxHeight({ mode: 'custom', size: 50 }), 540)
  assert.equal(backgroundVideoMaxHeight({ mode: 'tile', size: 25 }), 360)
  assert.equal(backgroundVideoMaxHeight({ mode: 'custom', size: 100 }), 1080)
  assert.equal(isDecorativeVideoLayer({ mode: 'custom', size: 50 }), true)
  assert.equal(isDecorativeVideoLayer({ mode: 'cover' }), false)
  const helper = read('packages/shared/src/background.ts')
  assert.doesNotMatch(helper, /backgroundVideoMaxHeight[\s\S]{0,200}blur/i)
})

test('layer video conversion output names and ffmpeg args are usage-aware', () => {
  const names = videoConvert.resolveVideoOutputNames('/out', { outputBase: 'video-abc-h1080', maxHeight: 1080 })
  assert.equal(names.videoUrl, '/data/background/video-abc-h1080.mp4')
  assert.equal(names.posterUrl, '/data/background/video-abc-h1080-poster.jpg')
  assert.notEqual(names.videoAbs, names.tmpAbs)
  const legacy = videoConvert.resolveVideoOutputNames('/out', {})
  assert.equal(legacy.videoUrl, '/data/background/background.mp4')
  assert.equal(legacy.posterUrl, '/data/background/background_alt.jpg')
  const args = videoConvert.buildVideoArgs('/src.mov', '/out/tmp.mp4', { maxHeight: 540, crf: 24 })
  assert.ok(args.includes("scale=-2:'min(540,ih)'"))
  assert.ok(args.includes('-an'))
  assert.ok(args.includes('+faststart'))
  const poster = videoConvert.buildPosterArgs('/src.mov', '/out/poster.webp', 'webp')
  assert.ok(poster.includes('libwebp'))
  assert.equal(layerVideoOutputBase('/data/assets/my video.mov', 1080), 'my-video-h1080')
  assert.equal(isLayerVideoOutputAtHeight('/data/background/my-video-h1080.mp4', 1080), true)
  assert.equal(isLayerVideoOutputAtHeight('/data/assets/my-video-h1080.mp4', 1080), false)
})

test('CMS saves layer videos through the usage-aware transcode and poster path', () => {
  const field = read('packages/manager/src/components/schema/fields/BackgroundStudioField.vue')
  assert.match(field, /backgroundVideoMaxHeight\(layer\)/)
  assert.match(field, /convertBackgroundVideo\(placed, \{[\s\S]*?maxHeight,[\s\S]*?outputBase: layerVideoOutputBase\(placed, maxHeight\)/)
  assert.match(field, /prepared\.poster/)
  assert.match(field, /ensureBackgroundMedia/)
  const main = read('packages/manager/electron/main.cjs')
  assert.match(main, /const \{ sourceUrl, posterExt, crf, maxHeight, outputBase \} = options \|\| \{\}/)
  assert.match(main, /convertBackgroundVideo\(srcAbs, targetDir, \{ posterExt, crf, maxHeight, outputBase \}\)/)
  const server = read('packages/manager/vite-data.mjs')
  assert.match(server, /outputBase: body\.outputBase/)
  assert.match(server, /\/api\/image-meta/)
  assert.match(server, /PREVIEW_WIDTHS = \[160, 360, 720, 1440\]/)
})

test('Astro build pipeline scans finished markup, checks per-variant cache and validates references', () => {
  const config = read('packages/template-astro/astro.config.mjs')
  const pipeline = read('packages/template-astro/astro-media-pipeline.mjs')
  assert.match(config, /createMarkupReader\(distDir, BASE_PATH\)/)
  assert.match(config, /variantCacheKey\(src, item\.width, item\.format, item\.quality\)/)
  assert.match(config, /planImageWork\(/)
  assert.match(config, /if \(!markup\.hasSource\(rel, base\)\) continue;/)
  assert.match(config, /markup\.missingReferences\(\)/)
  assert.match(config, /throw new Error\(`\[chronicle-asset-pipeline\]/)
  assert.match(config, /if \(!Number\(metadata\.width\) \|\| width > Number\(metadata\.width\)\) return next\(\)/)
  assert.doesNotMatch(config, /even\s+beyond the source width/)
  // One-pass reference Set instead of per-candidate full-text scans.
  assert.match(pipeline, /const referenced = new Set\(\)/)
  assert.match(pipeline, /const sourceBases = new Set\(\)/)
  assert.match(pipeline, /hasSource\(dirRel, baseName\)/)
  assert.match(pipeline, /missingReferences\(\)/)
  assert.doesNotMatch(pipeline, /pieces\.join|text\.indexOf/)
  assert.match(read('packages/template-astro/src/utils/content/chronicleMarkdown.ts'), /responsiveWidthsForIntrinsic\('inline', getLocalImageSize\(src\)\?\.width, explicitWidth\)/)
})
