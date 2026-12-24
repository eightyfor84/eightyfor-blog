#!/usr/bin/env node
/**
 * Real-build verification for the usage-aware media pipeline.
 *
 * Copies the demo data into a temporary fixture, adds controlled local images
 * for every placement (avatar, thumbnail, card, inline, carousel card/hero,
 * explicit Markdown size hints, background layers, unreferenced original),
 * runs the real generator + Astro build, then asserts the dist artifacts and
 * (optionally, default on) the actual desktop/mobile browser requests.
 *
 * Usage:
 *   node scripts/verify-media-pipeline.mjs [--no-browser] [--keep-fixture]
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import sharp from 'sharp'
import { findMissingCompressedReferences } from '../packages/template-astro/astro-media-pipeline.mjs'
import { startStaticPreview } from './lib/static-preview.mjs'
import { launchChrome, sleep, waitFor } from './lib/chrome-cdp.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const runBrowser = !args.has('--no-browser')
const keepFixture = args.has('--keep-fixture')

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-media-verify-'))
const dataDir = path.join(tmpRoot, 'data')
const distDir = path.join(tmpRoot, 'dist')
let preview = null
let browser = null
let passed = 0
const ok = (message) => { passed += 1; console.log(`  ok ${passed} - ${message}`) }
const read = (rel, base = dataDir) => fs.readFileSync(path.join(base, rel), 'utf8')
const parseYaml = (rel) => YAML.parse(read(rel))
const writeYaml = (rel, value) => fs.writeFileSync(path.join(dataDir, rel), YAML.stringify(value), 'utf8')
const copyFixture = (fromRel, toRel) => {
  const to = path.join(dataDir, toRel)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(path.join(repoRoot, fromRel), to)
}
const variants = (dirRel, base) => fs.readdirSync(path.join(distDir, dirRel))
  .map((name) => {
    const match = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(160|360|720|1440)w\\.(avif|webp)$`).exec(name)
    return match ? `${match[1]}w.${match[2]}` : ''
  })
  .filter(Boolean)
  .sort()
const widths = (dirRel, base) => [...new Set(variants(dirRel, base).map((name) => Number(name.split('w.')[0])))].sort((a, b) => a - b)
const pictureWidths = (html, needle) => {
  const blocks = html.match(/<picture\b[\s\S]*?<\/picture>/g) || []
  const matched = blocks.filter((block) => block.includes(needle) || block.includes(encodeURI(needle)))
  const found = new Set()
  for (const block of matched) {
    for (const attr of block.matchAll(/(?:srcset|imagesrcset)="([^"]*)"/g)) {
      for (const candidate of attr[1].matchAll(/-(160|360|720|1440)w\.(?:avif|webp)/g)) found.add(Number(candidate[1]))
    }
  }
  return [...found].sort((a, b) => a - b)
}
const hasPictureFor = (html, needle) => (html.match(/<picture\b[\s\S]*?<\/picture>/g) || [])
  .some((block) => block.includes(needle) || block.includes(encodeURI(needle)))
const exists = (rel, base = distDir) => fs.existsSync(path.join(base, rel))

try {
  // ── Fixture data ─────────────────────────────────────────────
  fs.cpSync(path.join(repoRoot, 'demo'), dataDir, { recursive: true })
  copyFixture('demo/assets/carousel-home-dark.png', 'assets/media-avatar.png') // 1440x1000
  copyFixture('demo/assets/carousel-aurora-night.png', 'assets/media-inline.png') // 1920 wide
  copyFixture('demo/branding/collection-release-notes.jpg', 'assets/media-explicit-tall.jpg') // 1280x1280
  copyFixture('demo/assets/meow.jpg', 'assets/media-explicit-wide.jpg') // 1280x960
  copyFixture('demo/assets/demo-mobile.png', 'assets/media-mobile.png') // 393 wide
  copyFixture('demo/assets/demo-desktop.png', 'assets/media-unused.png') // 1800 wide, never referenced
  copyFixture('demo/assets/demo-desktop.png', 'assets/media-cover.png') // 1800 wide, article cover
  copyFixture('demo/assets/carousel-violet-tide.png', 'assets/media-carousel-card.png') // 1920 wide
  copyFixture('demo/assets/collection-cover.png', 'assets/media-friend-small.png') // 1440 wide
  copyFixture('demo/assets/collection-cover.png', 'assets/media-friend-top.png') // 1440 wide
  copyFixture('demo/assets/demo-desktop.png', 'background/media-cover.png') // 1800 wide
  copyFixture('demo/assets/meow.jpg', 'background/media-tile.jpg') // 1280 wide
  copyFixture('demo/assets/carousel-home-dark.png', 'background/media-custom.png') // 1440 wide

  const fixtureSizes = {
    'assets/media-avatar.png': 1440, 'assets/media-inline.png': 1920,
    'assets/media-explicit-tall.jpg': 1280, 'assets/media-explicit-wide.jpg': 1280,
    'assets/media-mobile.png': 393, 'assets/media-unused.png': 1800,
    'assets/media-cover.png': 1800,
    'assets/media-carousel-card.png': 1920, 'assets/media-friend-small.png': 1440,
    'assets/media-friend-top.png': 1440, 'background/media-cover.png': 1800,
    'background/media-tile.jpg': 1280, 'background/media-custom.png': 1440,
  }
  for (const [rel, expected] of Object.entries(fixtureSizes)) {
    const meta = await sharp(path.join(dataDir, rel)).metadata()
    assert.equal(meta.width, expected, `${rel} fixture width`)
  }

  // Profile avatar (home AuthorCard → avatar 160w).
  const profile = parseYaml('profile.yml')
  profile.avatar = '/assets/media-avatar.png'
  writeYaml('profile.yml', profile)

  // Local friend cards: small/large are avatar 160w; top-lg is a large inline 720w cover.
  const friends = parseYaml('plugins/friends/content.yml')
  friends.cards = [
    ...(Array.isArray(friends.cards) ? friends.cards : []),
    { name: 'Media Small', avatar: '/assets/media-friend-small.png', intro: 'small avatar', homeUrl: 'https://example.com', style: 'left-sm' },
    { name: 'Media Top', avatar: '/assets/media-friend-top.png', intro: 'top cover', homeUrl: 'https://example.com', style: 'top-lg' },
  ]
  writeYaml('plugins/friends/content.yml', friends)
  // Drop the global layout override so each card keeps its explicit style
  // (left-sm/left-lg → avatar 160w; top-lg → inline 720w cover).
  for (const rel of ['plugins/friends/config.yml', 'friends.yml']) {
    if (!fs.existsSync(path.join(dataDir, rel))) continue
    const config = parseYaml(rel)
    delete config.globalStyle
    writeYaml(rel, config)
  }
  const site = parseYaml('site.yml')
  site.homepage = site.homepage || {}
  site.homepage.cardColumns = Array.isArray(site.homepage.cardColumns) ? site.homepage.cardColumns : []
  if (site.homepage.cardColumns[0] && Array.isArray(site.homepage.cardColumns[0].cards)) {
    site.homepage.cardColumns[0].cards.push({
      type: 'carousel',
      config: {
        source: 'slides',
        slides: [{
          image: 'asset://media-carousel-card.png',
          title: 'Card media', alt: 'Card media', description: 'Card-size carousel image',
          link: '/post/markdown-showcase/', cta: 'Read',
        }],
      },
    })
  }
  writeYaml('site.yml', site)

  // Explicit background layers: cover (picture), tile + custom (CSS image-set).
  const background = parseYaml('background/background.yml')
  background.layers = [
    { type: 'image', src: '/data/background/media-cover.png', mode: 'cover', opacity: 85 },
    { type: 'image', src: '/data/background/media-tile.jpg', mode: 'tile', size: 50, opacity: 100 },
    { type: 'image', src: '/data/background/media-custom.png', mode: 'custom', size: 40, posX: 30, posY: 70, opacity: 100 },
  ]
  writeYaml('background/background.yml', background)

  // Article body: default inline, no-tier mobile-width, explicit =x300 and =500x300.
  const postDir = path.join(dataDir, 'posts', 'media-fixture')
  fs.mkdirSync(postDir, { recursive: true })
  fs.writeFileSync(path.join(postDir, 'index.md'), [
    '---',
    'title: "Media Fixture"',
    'lang: en',
    'date: 2026-12-24',
    'tags: demo, media',
    'status: published',
    'author: Eightyfor',
    'cover: /assets/media-cover.png',
    '---',
    '',
    'Default inline image:',
    '',
    '![inline default](/assets/media-inline.png)',
    '',
    'Small original (no legal inline tier, no upscaling):',
    '',
    '![inline mobile no tier](/assets/media-mobile.png)',
    '',
    'Height-only explicit hint (=x300 on a 1280x1280 source → 300px display → 360w):',
    '',
    '![explicit x300](/assets/media-explicit-tall.jpg =x300)',
    '',
    'Both-dimension hint (=500x300 → 500px display → 720w):',
    '',
    '![explicit 500x300](/assets/media-explicit-wide.jpg =500x300)',
    '',
  ].join('\n'), 'utf8')

  // ── Real build ───────────────────────────────────────────────
  console.log(`\n[verify-media] fixture: ${tmpRoot}`)
  console.log('[verify-media] running real generator + Astro build...')
  const build = spawnSync(process.execPath, [
    path.join(repoRoot, 'packages', 'gen', 'bin', 'cli.mjs'), 'build',
    '--dataDir', dataDir,
    '--codeDir', 'packages/template-astro',
    '--targetDir', distDir,
    '--force',
  ], { cwd: repoRoot, stdio: 'inherit', env: { ...process.env, CHRONICLE_IMAGE_CONCURRENCY: process.env.CHRONICLE_IMAGE_CONCURRENCY || '4' } })
  if (build.status !== 0) throw new Error(`build failed with exit code ${build.status}`)

  const home = read('en/index.html', distDir)
  const blogs = read('en/blogs/index.html', distDir)
  const post = read('en/post/media-fixture/index.html', distDir)
  const coverPost = read('en/post/cover-and-carousel/index.html', distDir)
  const collectionIndex = read('en/collection/index.html', distDir)
  const collectionDetail = read('en/collection/4-x-manual/index.html', distDir)
  const collectionDetail720 = read('en/collection/3-x-manual/index.html', distDir)
  const friendsPage = read('en/friends/index.html', distDir)

  // ── Assertions: each placement emits exactly its single tier ──
  assert.deepEqual(pictureWidths(home, '/assets/media-avatar.png'), [160])
  assert.deepEqual(widths('assets', 'media-avatar'), [160])
  ok('avatar (home AuthorCard) emits only 160w')

  // Thumbnail pictures use the desktop-only placeholder branch, so the original
  // URL is absent from the markup; identify the picture by its variant path.
  assert.deepEqual(pictureWidths(blogs, '/assets/carousel-aurora-night-'), [360])
  assert.deepEqual(pictureWidths(home, '/assets/carousel-aurora-night-'), [360])
  ok('thumbnail (blog list + home RecentCard cover) emits only 360w')

  assert.deepEqual(pictureWidths(collectionIndex, '/branding/collection-4-0.png'), [360])
  assert.deepEqual(pictureWidths(collectionDetail, '/branding/collection-4-0.png'), [1440])
  assert.deepEqual(widths('branding', 'collection-4-0'), [360, 1440])
  ok('card collection cover is 360w on the index; fullscreen detail is 1440w only (union generated once)')

  assert.deepEqual(pictureWidths(collectionIndex, '/branding/og-aurora.png'), [360])
  assert.deepEqual(pictureWidths(collectionDetail720, '/branding/og-aurora.png'), [720])
  assert.deepEqual(widths('branding', 'og-aurora'), [360, 720])
  ok('fullscreen source in 720–1439 range chooses the single 720w tier')

  assert.deepEqual(pictureWidths(post, '/assets/media-inline.png'), [720])
  assert.deepEqual(widths('assets', 'media-inline'), [720])
  ok('inline Markdown default emits only 720w')

  assert.deepEqual(pictureWidths(post, '/assets/media-explicit-tall.jpg'), [360])
  assert.deepEqual(widths('assets', 'media-explicit-tall'), [360])
  ok('explicit Markdown =x300 selects 360w from the derived display width')

  assert.deepEqual(pictureWidths(post, '/assets/media-explicit-wide.jpg'), [720])
  assert.deepEqual(widths('assets', 'media-explicit-wide'), [720])
  ok('explicit Markdown =500x300 selects 720w')

  assert.deepEqual(pictureWidths(post, '/assets/media-cover.png'), [720])
  assert.deepEqual(pictureWidths(blogs, '/assets/media-cover-'), [360])
  assert.deepEqual(widths('assets', 'media-cover'), [360, 720])
  ok('article cover (inline 720w) and card thumbnail (360w) share the source without extra tiers')

  assert.deepEqual(pictureWidths(coverPost, '/assets/carousel-aurora-night.png'), [720])
  assert.deepEqual(widths('assets', 'carousel-aurora-night'), [360, 720])
  ok('article cover hero image requests only 720w plus the list thumbnail 360w (union, no 1440)')

  assert.deepEqual(pictureWidths(home, '/assets/media-carousel-card.png'), [720])
  assert.deepEqual(widths('assets', 'media-carousel-card'), [720])
  ok('carousel card emits only 720w')

  assert.deepEqual(pictureWidths(home, '/assets/carousel-ember-dawn.png'), [1440])
  assert.deepEqual(widths('assets', 'carousel-ember-dawn'), [1440])
  ok('fullscreen carousel hero (>=1440 source) emits only 1440w')

  assert.deepEqual(pictureWidths(home, '/assets/carousel-violet-tide.png'), [1440])
  ok('other carousel hero slides also emit only 1440w')

  assert.deepEqual(pictureWidths(friendsPage, '/assets/media-friend-small.png'), [160])
  assert.deepEqual(pictureWidths(friendsPage, '/assets/media-friend-top.png'), [720])
  assert.deepEqual(widths('assets', 'media-friend-small'), [160])
  assert.deepEqual(widths('assets', 'media-friend-top'), [720])
  ok('friend small avatar is 160w; top-lg large avatar uses inline 720w')

  // ── Assertions: no upscaling, no unreferenced compression ─────
  assert.deepEqual(widths('assets', 'media-explicit-tall'), [360], '1280px source must never get 1440w')
  assert.deepEqual(widths('assets', 'media-explicit-wide'), [720], '1280px source must never get 1440w')
  assert.deepEqual(widths('branding', 'collection-release-notes'), [360, 720], '1280px source must never get 1440w')
  ok('sources below 1440 never produce a 1440w tier')

  assert.equal(hasPictureFor(post, '/assets/media-mobile.png'), false)
  assert.deepEqual(widths('assets', 'media-mobile'), [])
  assert.equal(exists('assets/media-mobile.png'), true)
  ok('393px source gets no inline variant and stays on the original (no upscaling)')

  assert.deepEqual(widths('assets', 'media-unused'), [])
  assert.equal(exists('assets/media-unused.png'), true)
  assert.equal(exists('assets/media-unused.avif'), false)
  assert.equal(exists('assets/media-unused.webp'), false)
  ok('unreferenced image keeps only its original; no compressed variants are encoded/copied')

  assert.equal(widths('assets', 'demo-desktop').length, 0)
  assert.equal(widths('assets', 'carousel-cover-story').length, 0)
  ok('other unreferenced data images also produce no compressed output')

  // Old width ladder must be gone from the built output.
  const allDistFiles = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(abs)
      else allDistFiles.push(path.relative(distDir, abs).replace(/\\/g, '/'))
    }
  }
  walk(distDir)
  assert.equal(allDistFiles.some((name) => /-(?:480|960)w\.(?:avif|webp)$/.test(name)), false)
  ok('no 480w/960w variants are produced')

  // ── Assertions: background layers use compressed candidates ──
  assert.deepEqual(pictureWidths(home, '/data/background/media-cover.png'), [1440])
  assert.deepEqual(widths('data/background', 'media-cover'), [1440])
  assert.match(home, /<source srcset="\/data\/background\/media-cover-1440w\.avif 1440w"/)
  assert.match(home, /<source srcset="\/data\/background\/media-cover-1440w\.webp 1440w"/)
  ok('explicit cover background layer renders <picture> with AVIF/WebP 1440w candidates')

  const cssQuote = '(?:&quot;|")'
  assert.match(home, new RegExp(`image-set\\(url\\(${cssQuote}/data/background/media-tile-720w\\.avif${cssQuote}\\) type\\(${cssQuote}image/avif${cssQuote}\\), url\\(${cssQuote}/data/background/media-tile-720w\\.webp${cssQuote}\\) type\\(${cssQuote}image/webp${cssQuote}\\)\\)`))
  assert.deepEqual(widths('data/background', 'media-tile'), [720])
  assert.match(home, new RegExp(`image-set\\(url\\(${cssQuote}/data/background/media-custom-1440w\\.avif${cssQuote}\\) type\\(${cssQuote}image/avif${cssQuote}\\), url\\(${cssQuote}/data/background/media-custom-1440w\\.webp${cssQuote}\\) type\\(${cssQuote}image/webp${cssQuote}\\)\\)`))
  assert.deepEqual(widths('data/background', 'media-custom'), [1440])
  ok('tile/custom background layers use compressed image-set candidates (no direct original request)')

  assert.equal(exists('data/background/media-cover.png'), true)
  assert.equal(exists('data/background/media-tile.jpg'), true)
  assert.equal(exists('data/background/media-custom.png'), true)
  assert.equal(hasPictureFor(home, '/data/background/media-tile.jpg'), false)
  assert.equal(hasPictureFor(home, '/data/background/media-custom.png'), false)
  ok('background originals remain fallback files only, not picture srcsets')

  // ── Assertions: every compressed URL referenced by HTML/CSS exists ──
  const missing = findMissingCompressedReferences(distDir, '/')
  assert.deepEqual(missing, [])
  ok('every compressed URL referenced by built HTML/CSS exists in dist (build-end validation also ran)')

  // ── Browser checks: real desktop/mobile network requests ──────
  if (runBrowser) {
    console.log('\n[verify-media] browser request checks...')
    preview = await startStaticPreview(distDir)
    browser = await launchChrome()
    const checkPage = async ({ name, viewport, mobile, pathName, expect, forbid }) => {
      const page = await browser.newPage()
      try {
        await page.send('Page.enable')
        await page.send('Runtime.enable')
        await page.send('Network.enable')
        await page.send('Network.setCacheDisabled', { cacheDisabled: true })
        await page.send('Emulation.setDeviceMetricsOverride', {
          width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile,
        })
        const requests = []
        page.on('Network.requestWillBeSent', (event) => requests.push(event.request.url))
        await page.send('Page.navigate', { url: `${preview.url}${pathName}` })
        await waitFor(() => page.evaluate('document.readyState'), (state) => state === 'complete', { timeout: 20000, label: `${name} load` })
        await sleep(1800)
        const paths = [...new Set(requests.map((url) => {
          try { return new URL(url).pathname } catch { return url }
        }))]
        for (const wanted of expect) {
          assert.ok(paths.some((value) => wanted.test(value)), `${name}: expected request matching ${wanted}; got ${paths.filter((p) => /\.(?:avif|webp|png|jpe?g)$/.test(p)).join(', ')}`)
        }
        for (const unwanted of forbid) {
          assert.ok(!paths.some((value) => unwanted.test(value)), `${name}: unexpected request matching ${unwanted}`)
        }
        ok(`${name}: compressed sources requested, originals not fetched`)
      } finally {
        await page.close()
      }
    }

    const desktop = { width: 1440, height: 1000 }
    const mobile = { width: 390, height: 844 }
    const homeExpect = [
      /\/assets\/media-avatar-(?:160w)\.(?:avif|webp)$/,
      /\/data\/background\/media-cover-1440w\.(?:avif|webp)$/,
      /\/data\/background\/media-tile-720w\.(?:avif|webp)$/,
      /\/data\/background\/media-custom-1440w\.(?:avif|webp)$/,
    ]
    const homeForbid = [
      /\/assets\/media-avatar\.png$/,
      /\/data\/background\/media-cover\.png$/,
      /\/data\/background\/media-tile\.jpg$/,
      /\/data\/background\/media-custom\.png$/,
    ]
    await checkPage({ name: 'desktop home', viewport: desktop, mobile: false, pathName: '/en/', expect: homeExpect, forbid: homeForbid })
    await checkPage({ name: 'mobile home', viewport: mobile, mobile: true, pathName: '/en/', expect: homeExpect, forbid: homeForbid })

    await checkPage({
      name: 'desktop blogs (thumbnail 360w)', viewport: desktop, mobile: false, pathName: '/en/blogs/',
      expect: [/\/assets\/carousel-aurora-night-360w\.(?:avif|webp)$/],
      forbid: [/\/assets\/carousel-aurora-night(?:-720w|-1440w)?\.(?:avif|webp|png)$/],
    })
    await checkPage({
      name: 'mobile blogs (thumbnail hidden, zero cover requests)', viewport: mobile, mobile: true, pathName: '/en/blogs/',
      expect: [/\/data\/background\/media-cover-1440w\.(?:avif|webp)$/],
      forbid: [/\/assets\/carousel-aurora-night(?:-\d+w)?\.(?:avif|webp|png)$/],
    })

    await checkPage({
      name: 'desktop article (cover 720w)', viewport: desktop, mobile: false, pathName: '/en/post/cover-and-carousel/',
      expect: [/\/assets\/carousel-aurora-night-720w\.(?:avif|webp)$/],
      forbid: [/\/assets\/carousel-aurora-night-360w\.(?:avif|webp)$/, /\/assets\/carousel-aurora-night(?:-1440w)?\.(?:avif|webp|png)$/],
    })
    await checkPage({
      name: 'mobile article (cover 720w)', viewport: mobile, mobile: true, pathName: '/en/post/cover-and-carousel/',
      expect: [/\/assets\/carousel-aurora-night-720w\.(?:avif|webp)$/],
      forbid: [/\/assets\/carousel-aurora-night-360w\.(?:avif|webp)$/, /\/assets\/carousel-aurora-night(?:-1440w)?\.(?:avif|webp|png)$/],
    })

    // Regression: a background layer with a high local z-index must stay inside
    // the isolated #chr-bg-layer stack, below the fullscreen collection cover.
    {
      const page = await browser.newPage()
      try {
        await page.send('Page.enable')
        await page.send('Runtime.enable')
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
        await page.send('Page.navigate', { url: `${preview.url}/en/collection/4-x-manual/` })
        await waitFor(() => page.evaluate('document.readyState'), (state) => state === 'complete', { timeout: 20000, label: 'collection detail load' })
        await sleep(800)
        const stack = await page.evaluate(`(() => {
          const bg = document.querySelector('#chr-bg-layer')
          const layer = bg?.querySelector('.bg-layer')
          const cover = document.querySelector('.detail-cover-bg')
          if (!bg || !layer || !cover) return { error: 'missing background layer or collection cover' }
          const isolation = getComputedStyle(bg).isolation
          layer.style.pointerEvents = 'auto'
          layer.style.zIndex = '9999'
          cover.style.pointerEvents = 'auto'
          const elements = document.elementsFromPoint(Math.floor(innerWidth / 2), Math.floor(innerHeight / 2))
          return {
            isolation,
            coverOpacity: getComputedStyle(cover).opacity,
            coverIndex: elements.indexOf(cover),
            layerIndex: elements.indexOf(layer),
            top: elements.slice(0, 6).map((element) => String(element.className || element.tagName)),
          }
        })()`)
        assert.equal(stack.isolation, 'isolate')
        assert.equal(stack.coverOpacity, '1', `collection cover must be opaque: ${JSON.stringify(stack)}`)
        assert.ok(stack.coverIndex >= 0 && stack.layerIndex >= 0, `cover/layer not in hit-test stack: ${JSON.stringify(stack)}`)
        assert.ok(stack.coverIndex < stack.layerIndex, `background layer painted above collection cover: ${JSON.stringify(stack)}`)
        ok('high z-index background layer stays below the collection fullscreen cover')
      } finally {
        await page.close()
      }
    }
  } else {
    console.log('\n[verify-media] browser checks skipped (--no-browser)')
  }

  console.log(`\n[verify-media] PASS — ${passed} real-build/browser assertions`)
  if (keepFixture) console.log(`[verify-media] fixture kept at ${tmpRoot}`)
} finally {
  try { await browser?.close() } catch {}
  try { await preview?.close() } catch {}
  if (!keepFixture) {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }) } catch {}
  }
}
