import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { HTML_PRESETS, HTML_TEXTURES, starfieldStars } from '../../shared/src/background.ts'

const root = new URL('../../', import.meta.url)
const runtimeCss = fs.readFileSync(new URL('template-astro/src/ui-runtime/aurora/styles/global.css', root), 'utf8')
const studio = fs.readFileSync(new URL('manager/src/components/BackgroundStudio.vue', root), 'utf8')
const layout = fs.readFileSync(new URL('template-astro/src/components/layout/Layout.astro', root), 'utf8')

test('Starfield is an FX preset with its own star, size, twinkle and seed controls', () => {
  const preset = HTML_PRESETS.find(item => item.id === 'starfield')
  assert.ok(preset, 'Starfield should be offered in the FX preset inspector')
  assert.deepEqual(preset.label, { en: 'Starfield', 'zh-CN': '星点' })
  assert.deepEqual(preset.params.map(param => param.key), ['color', 'density', 'size', 'twinkleSpeed', 'twinkleDensity', 'seed'])
  assert.equal(preset.params.find(param => param.key === 'color').type, 'color')
  assert.equal(preset.params.find(param => param.key === 'color').default, '#ffffff', 'the default stars are pure white')
  assert.equal(preset.params.find(param => param.key === 'seed').type, 'number')
  assert.equal(preset.params.find(param => param.key === 'seed').randomizable, true)
  assert.equal(HTML_TEXTURES.some(item => item.id === 'starfield'), false, 'animated stars are not a static texture')
})

test('Starfield generation is deterministic for a seed and responds to every visual control', () => {
  const base = { color: '#dbeafe', density: 120, size: 1.6, twinkleSpeed: 1, twinkleDensity: 60, seed: 42 }
  const first = starfieldStars(base)
  assert.equal(first.length, 120)
  assert.deepEqual(starfieldStars({ ...base, color: '#ffcc88' }), first, 'color must not reshuffle the seeded sky')
  assert.deepEqual(starfieldStars({ ...base, seed: 43 }).slice(0, 24).some((star, i) => star.x !== first[i].x || star.y !== first[i].y), true)
  assert.deepEqual(starfieldStars({ ...base, density: 160 }).slice(0, 120), first, 'adding stars keeps existing positions stable')
  assert.equal(starfieldStars({ ...base, twinkleDensity: 0 }).some(star => star.twinkle), false)
  assert.equal(starfieldStars({ ...base, twinkleDensity: 100 }).every(star => star.twinkle), true)
  for (const star of first) {
    assert.ok(star.x >= 0 && star.x <= 100 && star.y >= 0 && star.y <= 100)
    assert.ok(star.size >= 0.5 && star.opacity > 0 && star.opacity <= 1)
    assert.ok(star.twinkle && star.duration > 0 && star.delay <= 0 || !star.twinkle)
  }
  const fast = starfieldStars({ ...base, twinkleSpeed: 2 })
  for (let i = 0; i < first.length; i++) assert.ok(Math.abs(first[i].duration - fast[i].duration * 2) < 0.02)
  const bigger = starfieldStars({ ...base, size: 3.2 })
  for (let i = 0; i < first.length; i++) assert.ok(bigger[i].size >= first[i].size, 'larger base size must not shrink any star')
})

test('site and CMS preview share deterministic star markup, color clearing and reduced motion', () => {
  for (const source of [layout, studio]) {
    assert.match(source, /starfieldStars/)
    assert.match(source, /'bg-starfield-star'|bg-starfield-star/)
    assert.match(source, /starfield.*\{ color: color1 \|\| 'transparent' \}/s)
    assert.match(source, /--star-min/)
    assert.match(source, /--star-max/)
  }
  assert.match(layout, /layer\.preset === 'starfield'[\s\S]*?starfieldStars\(layer\.params \|\| \{\}\)/)
  assert.match(studio, /layer\.preset === 'starfield'[\s\S]*?starfieldPreviewStars\(layer\)/)
  for (const css of [runtimeCss, studio]) {
    assert.match(css, /\.bg-preset-starfield\s*\{[\s\S]*?overflow: hidden;/)
    assert.match(css, /\.bg-starfield-star\s*\{[\s\S]*?border-radius: 50%;[\s\S]*?background: currentColor;/)
    assert.match(css, /\.bg-starfield-star\.is-twinkling\s*\{[\s\S]*?animation-iteration-count: infinite;/)
    assert.doesNotMatch(css, /\.bg-starfield-star\.is-twinkling\s*\{[^}]*will-change/, 'per-star will-change must not promote hundreds of compositor layers')
    assert.match(css, /@keyframes\s+(?:chr|studio)-star-twinkle\s*\{[\s\S]*?opacity: var\(--star-min,[\s\S]*?opacity: var\(--star-max,/)
    assert.match(css, /prefers-reduced-motion: reduce\)[\s\S]*?\.bg-starfield-star\.is-twinkling\s*\{ animation: none; \}/)
  }
  assert.match(studio, /param\.type === 'number'[\s\S]*?type="number"/, 'seed is an editable integer rather than a coarse slider')
})

test('Starfield seed supports a time seed that is stable within one sampled render', () => {
  const params = { seed: 'time', density: 60, twinkleDensity: 60 }
  const at = { now: 1766500000000 }
  const first = starfieldStars(params, at)
  assert.deepEqual(starfieldStars(params, at), first, 'one sampled time seed renders one stable sky')
  assert.notDeepEqual(starfieldStars(params, { now: 1766500000123 }), first, 'a later time seed paints a different sky')
  assert.deepEqual(starfieldStars({ ...params, seed: 'random' }, at), first)
  assert.notDeepEqual(first, starfieldStars({ ...params, seed: 2026 }))
  const studioSource = fs.readFileSync(new URL('manager/src/components/BackgroundStudio.vue', root), 'utf8')
  assert.match(studioSource, /const starfieldTimeSeeds = new WeakMap<object, number>\(\)/, 'Studio freezes one time seed per layer while editing')
  assert.match(studioSource, /checked \? 'time' : param\.default/, 'the seed field offers a time-random checkbox')
  for (const file of ['en.json', 'zh-CN.json']) {
    const locale = JSON.parse(fs.readFileSync(new URL(`manager/src/locales/${file}`, root), 'utf8'))
    assert.ok(locale.backgroundEditor.randomTimeSeed)
  }
})
