import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const template = path.resolve(here, '../../template-astro')
const read = (rel) => fs.readFileSync(path.join(template, rel), 'utf8')

test('the page scroller keeps the native scrollbar with symmetric gutters', () => {
  for (const rel of [
    'src/ui-runtime/aurora/styles/critical/critical-base.css',
    'src/ui-runtime/aurora/styles/global.css',
  ]) {
    const css = read(rel)
    assert.match(css, /\.main-content:not\(\.main-content--full-bleed\)\s*\{[^}]*scrollbar-gutter:\s*stable both-edges;/)
    assert.doesNotMatch(css, /\.main-content\s*\{[^}]*scrollbar-gutter/)
    assert.doesNotMatch(css, /scrollbar-gutter[^}]*home-hero-page|home-hero-page[^}]*scrollbar-gutter/)
    assert.match(css, /\.main-content::-webkit-scrollbar-track\s*\{[^}]*margin-top:\s*var\(--nav-h\)/)
    assert.doesNotMatch(css, /\.site-scrollbar/)
  }
  // The full-bleed homepage hero keeps the native full-width scroll area so
  // the cover/split carousel never shows background strips on its sides. It
  // opts out through the generic Layout prop rather than a page-specific
  // selector in the scroll-gutter rule.
  const layout = read('src/components/layout/Layout.astro')
  assert.match(layout, /fullBleed\?: boolean/)
  assert.match(layout, /fullBleed \? 'main-content--full-bleed'/)
  assert.match(layout, /fullBleed = false/)
  assert.match(read('src/pages/index.astro'), /fullBleed=\{homepageMode !== "cards"\}/)
  assert.match(read('src/ui-runtime/aurora/styles/critical/critical-home.css'), /\.main-content\.home-hero-page\s*\{[^}]*padding-top:\s*0;/)
  assert.doesNotMatch(layout, /site-scrollbar|__chronicleSiteScrollbar/)
})

test('mobile metadata keeps the AI-generated disclosure label visible', () => {
  for (const rel of [
    'src/ui-runtime/aurora/styles/pages/post.css',
    'src/ui-runtime/aurora/styles/critical/critical-post.css',
  ]) {
    const css = read(rel)
    assert.match(css, /\.meta-item:not\(\.warning\):not\(\.critical\)\s+\.meta-label\s*\{[^}]*display:\s*none;/)
    assert.doesNotMatch(css, /\.meta-item:not\(\.warning\)\s+\.meta-label\s*\{[^}]*display:\s*none;/)
  }
  const page = read('src/pages/post/[id].astro')
  assert.match(page, /class="meta-item critical"[^>]*aria-label=\{t\('inblog\.aiGeneratedTip'\)\}/)
})
