import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { RESPONSIVE_WIDTHS, responsiveSrcset, responsiveVariant } from '../../template-astro/src/utils/content/responsiveImage.ts'

const root = new URL('../../', import.meta.url)
const read = path => fs.readFileSync(new URL(path, root), 'utf8')
const carouselCss = read('template-astro/src/plugins/carousel/styles.css')
const carouselMeta = read('template-astro/src/plugins/carousel/meta.ts')
const config = read('template-astro/astro.config.mjs')
const chronicleImage = read('template-astro/src/components/content/ChronicleImage.astro')
const recentCard = read('template-astro/src/components/home/RecentCard.astro')
const friends = read('template-astro/src/plugins/friends/FriendsPage.astro')
const collections = read('template-astro/src/plugins/magazine/CollectionPage.astro')
const blogCard = read('template-astro/src/components/content/BlogPostCard.astro')

test('carousel paint follows the site accent with emerald only as a missing-token fallback', () => {
  assert.match(carouselCss, /--carousel-accent:\s*var\(--accent,\s*#10b981\)/)
  assert.match(carouselCss, /--carousel-accent-dark:\s*var\(--accent-dark,\s*#0b6958\)/)
  assert.match(carouselCss, /--carousel-cta:\s*color-mix\(in srgb,\s*var\(--carousel-accent\) 24%,\s*#fff\)/)
  assert.match(carouselCss, /--carousel-dot-active:\s*color-mix\(in srgb,\s*var\(--carousel-accent\) 42%,\s*#fff\)/)
  assert.match(carouselCss, /--carousel-surface:\s*color-mix\(in srgb,\s*var\(--carousel-accent\) 8%,\s*#080f11\)/)
  assert.match(carouselCss, /--carousel-cta:\s*var\(--carousel-accent-dark\)/)
  assert.match(carouselCss, /radial-gradient\([^\n]*var\(--carousel-accent\) 22%/)
  assert.doesNotMatch(carouselCss, /#d9fff1|#b6ffe8|#063e34|#e8efec|#10211f|#0b1718|#0e7662/i, 'old fixed mint palette must not survive outside emerald var() fallbacks')
  assert.match(carouselMeta, /tone:\s*'var\(--accent, #10b981\)'/)
})

test('responsive image pipeline emits a 360w tier before the larger compression steps', () => {
  assert.deepEqual([...RESPONSIVE_WIDTHS], [360, 480, 960, 1440])
  assert.match(config, /const IMAGE_WIDTHS = \[360, 480, 960, 1440\];/)
  assert.equal(responsiveVariant('/assets/cover.png', 360, 'avif'), '/assets/cover-360w.avif')
  const srcset = responsiveSrcset('/assets/cover.png', 'webp')
  assert.match(srcset, /\/assets\/cover-360w\.webp 360w/)
  assert.match(srcset, /\/assets\/cover-1440w\.webp 1440w/)
})

test('decorative card covers use the 360w source instead of full-size original artwork', () => {
  assert.match(chronicleImage, /responsiveVariant\(imageSrc, 360, 'avif'\)/)
  assert.match(chronicleImage, /responsiveVariant\(imageSrc, 360, 'webp'\)/)
  assert.doesNotMatch(chronicleImage, /responsiveVariant\(imageSrc, 480/)
  assert.match(blogCard, /\bthumbnail\b/)
  assert.match(recentCard, /\bthumbnail\b/, 'recent-cover overlay opts into the lightweight thumbnail path')
  assert.match(recentCard, /fetchpriority="low"/)
  assert.doesNotMatch(recentCard, /sizes="\(max-width: 720px\) 100vw, 600px"/, 'a 112-150px overlay must not advertise a 600px slot')
})

test('internal collection and friend images advertise their rendered sizes so compressed sources are selected', () => {
  assert.match(collections, /sizes="\(max-width: 720px\) calc\(100vw - 64px\), 240px"/)
  assert.match(friends, /sizes=\{card\.style === 'left-sm' \? '84px' : card\.style === 'left-lg' \? '\(max-width: 768px\) 96px, 156px' : '\(max-width: 768px\) 100vw, 500px'\}/)
  assert.match(friends, /<ChronicleImage[\s\S]*?src=\{card\.avatar\}[\s\S]*?sizes=\{card\.style[\s\S]*?loading="lazy"/, 'friend image component receives responsive sizes')
  const carousel = read('template-astro/src/plugins/carousel/SiteCarousel.astro')
  assert.match(carousel, /\(max-width: 720px\) 100vw, 360px/)
})
