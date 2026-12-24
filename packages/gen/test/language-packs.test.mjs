import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { languagePacks } from '../../template-astro/src/locales/packs.ts'
import { resolveLanguageSettings } from '../../template-astro/src/utils/site/languageSettings.ts'
import { normalizeColorTintStrength, resolveColorTintStrength } from '../../template-astro/src/utils/site/colorTint.ts'
import { getGalleryCssStats } from '../../template-astro/src/dev/gallery-css-stats.ts'
import { buildTagCloud } from '../../manager/src/utils/tagCloudLayout.ts'
import { resolvePostCoverUrl } from '../../template-astro/src/utils/content/postCover.ts'
import { pickGreetingLine, resolveHomeGreetingPeriod } from '../../manager/src/utils/homeGreeting.ts'
import { resolveCoverDeckSource } from '../../template-astro/src/utils/site/coverDeck.ts'
import { isCarouselRecentActivity, normalizeCarousel, pickCarouselDefaults } from '../../template-astro/src/plugins/carousel/data.ts'
import { carouselMeta } from '../../template-astro/src/plugins/carousel/meta.ts'

const template = fileURLToPath(new URL('../../template-astro/', import.meta.url))
const repo = fileURLToPath(new URL('../../../', import.meta.url))

test('every installed language pack has a valid UI dictionary and unique metadata', () => {
  assert.ok(languagePacks.length > 0)
  const codes = new Set()
  const segments = new Set()
  for (const pack of languagePacks) {
    assert.match(pack.code, /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/)
    assert.ok(pack.segment, `${pack.code} needs a URL segment`)
    assert.ok(pack.label, `${pack.code} needs a native label`)
    assert.equal(codes.has(pack.code), false, `duplicate locale code ${pack.code}`)
    assert.equal(segments.has(pack.segment), false, `duplicate URL segment ${pack.segment}`)
    codes.add(pack.code)
    segments.add(pack.segment)

    const dictionary = `${template}src/locales/${pack.code}.json`
    assert.ok(fs.existsSync(dictionary), `missing UI dictionary for ${pack.code}`)
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(dictionary, 'utf8')))
  }
})

test('language mode and color locking live in CMS data, not source site.config', () => {
  const source = fs.readFileSync(`${template}src/site.config.ts`, 'utf8')
  assert.match(source, /nonLocalizedRoutes/)
  assert.doesNotMatch(source, /languageMode|defaultLocale|locales:\s*languagePacks|ColorMode|colorMode/)
})

test('language settings derive single or multi mode from enabled packs', () => {
  const single = resolveLanguageSettings({ enabled: ['en'] })
  assert.equal(single.mode, 'single')
  assert.equal(single.defaultLocale, 'en')
  assert.deepEqual(single.enabledPacks.map((pack) => pack.code), ['en'])
  assert.deepEqual(single.activePacks.map((pack) => pack.code), ['en'])

  const multi = resolveLanguageSettings({ enabled: ['zh-CN', 'en'] })
  assert.equal(multi.mode, 'multi')
  assert.equal(multi.defaultLocale, 'zh-CN')
  assert.deepEqual(multi.enabledPacks.map((pack) => pack.code), ['zh-CN', 'en'])
  assert.deepEqual(multi.activePacks.map((pack) => pack.code), ['zh-CN', 'en'])
})

test('legacy singleLang remains readable and preserves old single-mode behavior', () => {
  const legacySingle = resolveLanguageSettings({ singleLang: true, enabled: ['en', 'zh-CN'] })
  assert.equal(legacySingle.mode, 'single')
  assert.equal(legacySingle.defaultLocale, 'en')
  assert.deepEqual(legacySingle.enabledPacks.map((pack) => pack.code), ['en'])

  const legacyMulti = resolveLanguageSettings({ singleLang: false, enabled: ['zh-CN', 'en'] })
  assert.equal(legacyMulti.mode, 'multi')
  assert.deepEqual(legacyMulti.activePacks.map((pack) => pack.code), ['zh-CN', 'en'])

  const oneEnabled = resolveLanguageSettings({ singleLang: false, enabled: ['zh-CN'] })
  assert.equal(oneEnabled.mode, 'single')
})

test('language settings ignore unknown and duplicate enabled codes', () => {
  const settings = resolveLanguageSettings({ enabled: ['xx', 'en', 'en', 'zh-CN'] })
  assert.deepEqual(settings.enabledPacks.map((pack) => pack.code), ['en', 'zh-CN'])
  assert.equal(settings.defaultLocale, 'en')
  assert.equal(settings.activePacks.length, 2)
})

test('multi-language builds inject localized routes into one Astro pass', () => {
  const builder = fs.readFileSync(`${repo}packages/gen/src/builder/astro.mjs`, 'utf8')
  const config = fs.readFileSync(`${template}astro.config.mjs`, 'utf8')
  assert.match(builder, /CHRONICLE_MULTI_SINGLE_BUILD/)
  assert.match(builder, /single Astro build for/)
  assert.match(config, /chronicle-localized-routes/)
  assert.match(config, /injectRoute\(\{/)
})

test('critical CSS page detection follows the active route locale', () => {
  const layout = fs.readFileSync(`${template}src/components/layout/Layout.astro`, 'utf8')
  assert.match(layout, /stripRouteLocale\(pathname\)/)
  assert.match(layout, /stripRouteLocale\(pathname\)\.replace\(\/\\\/\+\$\/, ''\)/)
  assert.match(layout, /isHome = routePath === '\/'/)
  assert.doesNotMatch(layout, /\(en\|zh\)/, 'single-language and custom locale segments must not be hard-coded')
})

test('critical post CSS fixes static-page width and reserves the right rail', () => {
  const critical = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-post.css`, 'utf8')
  const page = fs.readFileSync(`${template}src/pages/post/[id].astro`, 'utf8')
  assert.match(critical, /\.post-detail-container \{ max-width:1000px/)
  assert.match(critical, /\.post-detail-container--rails \{ max-width:1440px/)
  assert.match(critical, /\.post-shell\.post-shell--has-right-rail/)
  assert.match(page, /railRightSlots\.length > 0 \? ' post-shell--has-right-rail'/)
})

test('slideshow CSS and fit zoom are seeded before first paint', () => {
  const slideshow = fs.readFileSync(`${template}src/plugins/slides/Slideshow.astro`, 'utf8')
  const slideCss = fs.readFileSync(`${repo}packages/shared/src/styles/chronicle-slides.css`, 'utf8')
  assert.match(slideshow, /data-render-blocking/)
  assert.match(slideshow, /--chronicle-slide-fit/)
  assert.match(slideCss, /--slide-zoom: var\(--chronicle-slide-fit/)
})

test('bold Inter fallback keeps the regular fallback width scale', () => {
  const tokens = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-tokens.css`, 'utf8')
  assert.match(tokens, /font-weight: 700;[\s\S]*?size-adjust: 106%;/)
})

test('collection detail critical CSS mirrors the fixed cover layer', () => {
  const critical = fs.readFileSync(`${template}src/plugins/magazine/styles/critical.css`, 'utf8')
  assert.match(critical, /\.detail-cover-bg\s*\{[^}]*position:\s*fixed/s)
  assert.match(critical, /\.detail-cover-bg \.detail-cover-img\s*\{[^}]*position:\s*absolute/s)
  assert.match(critical, /\.collection-main,\s*\.layer-detail\s*\{[^}]*position:\s*relative/s)
})

test('theme CSS stays free of magazine panel selectors and the plugin owns its pinned appearance', () => {
  const theme = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/pages/post.css`, 'utf8')
  assert.doesNotMatch(theme, /\.cn-(?:panel|switcher|card|tree|header|body)\b|has-collection-nav/)
  for (const file of [
    'src/plugins/magazine/styles/collection-nav.css',
    'src/plugins/magazine/styles/critical/collection-nav.css',
  ]) {
    const css = fs.readFileSync(`${template}${file}`, 'utf8')
    assert.match(css, /\.post-rail--left\[data-state="pinned"\] \.cn-panel,[\s\S]*?backdrop-filter:\s*none;/)
  }
})

test('single-language and locked-color navigation switches are actually hidden', () => {
  const header = fs.readFileSync(`${template}src/components/layout/NavHeader.astro`, 'utf8')
  const navCss = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/components/nav-header.css`, 'utf8')
  assert.match(header, /id="locale-row"[^>]*hidden=\{languageMode !== 'multi'\}/)
  assert.match(header, /id="color-row"[^>]*hidden=\{lockColorScheme === true\}/)
  assert.match(header, /\{\(languageMode === 'multi' \|\| lockColorScheme !== true\) && <hr \/>\}/)
  assert.match(navCss, /\.nav-settings-menu \[hidden\]\s*\{[^}]*display:\s*none\s*!important/s)
})

test('appearance config uses colorScheme, color lock and the CMS language manager', () => {
  const schema = JSON.parse(
    fs.readFileSync(`${template}schemas/appearance.schema.json`, 'utf8'),
  )
  const appearance = schema.properties.appearance.properties
  assert.ok(appearance.colorScheme, 'appearance.colorScheme must exist')
  assert.equal(appearance.lockColorScheme?.type, 'boolean')
  assert.equal(appearance.lockColorScheme?.default, false)
  assert.equal(appearance.theme, undefined)
  assert.equal(appearance.locale, undefined)
  assert.equal(schema['x-groups']?.locale, undefined)
  assert.ok(schema.properties.language, 'language manager is on the Appearance page')
  assert.equal(schema.properties.language['x-widget'], 'language-manager')
  assert.equal(schema['x-groups'].language.order, 0, 'language settings are shown before the other appearance groups')
  assert.equal(schema.properties.language['x-order'], 0, 'language settings come first in the schema')
  assert.equal(schema.properties.language.default.singleLang, undefined)
  assert.deepEqual(schema.properties.language.default.enabled, ['zh-CN'])
  assert.equal(schema.properties.language.properties.singleLang, undefined)
  assert.equal(schema.properties.language.properties.enabled.type, 'array')
})

test('color wash is one shared source for background and container in both modes', () => {
  const schema = JSON.parse(
    fs.readFileSync(`${template}schemas/appearance.schema.json`, 'utf8'),
  )
  const appearance = schema.properties.appearance.properties
  const layout = fs.readFileSync(`${template}src/components/layout/Layout.astro`, 'utf8')
  const criticalBase = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-base.css`, 'utf8')
  const globalCss = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/global.css`, 'utf8')
  const themeVars = fs.readFileSync(`${template}src/ui-runtime/aurora/components/UiVars.astro`, 'utf8')
  const localFs = fs.readFileSync(`${template}src/data/adapters/localFs.ts`, 'utf8')
  const nativeRange = fs.readFileSync(`${repo}packages/manager/src/components/schema/fields/NativeRange.vue`, 'utf8')

  assert.deepEqual(appearance.colorTint.enum, ['off', 'theme', 'custom'])
  assert.equal(appearance.colorTint.default, 'off')
  assert.equal(appearance.colorTintColor['x-visible-when'].field, 'appearance.colorTint')
  assert.equal(appearance.colorTintColor['x-visible-when'].equals, 'custom')
  assert.equal(appearance.colorTintStrength.type, 'number')
  assert.equal(appearance.colorTintStrength.default, 20)
  assert.equal(appearance.colorTintStrength.minimum, 1)
  assert.equal(appearance.colorTintStrength.maximum, 100)
  assert.deepEqual(appearance.colorTintStrength['x-range'], { min: 1, max: 100, step: 1 })
  assert.equal(appearance.colorTintStrength['x-unit'], '%')
  assert.equal(appearance.colorTintStrength['x-visible-when'].notEquals, 'off')
  assert.match(layout, /rawColorTint === 'theme'[\s\S]*\? 'var\(--accent\)'/)
  assert.match(layout, /resolveColorTintStrength\(settings\?\.colorTintStrength\)/)
  assert.match(layout, /--tint-strength-light:\$\{tintStrength\.light\};--tint-strength-dark:\$\{tintStrength\.dark\}/)
  assert.match(localFs, /colorTintStrength: normalizeColorTintStrength\(raw\.colorTintStrength\)/)
  assert.match(nativeRange, /\{\{ schema\['x-unit'\] \|\| '' \}\}/)
  assert.match(criticalBase, /@media \(prefers-color-scheme: light\) \{[\s\S]*?--tint-strength: var\(--tint-strength-light, 0%\)/)
  assert.match(criticalBase, /--tint-app-bg: color-mix\([^;]*var\(--app-bg-pri\)/)
  assert.match(criticalBase, /--tint-container-bg: color-mix\([^;]*var\(--comp-bg-blur\)/)
  assert.match(globalCss, /\.mtl-container\{[^}]*var\(--tint-container-bg, var\(--comp-bg-blur\)\)/s)
  assert.match(themeVars, /var\(--color-tint, transparent\) var\(--tint-strength, 0%\)/)
})

test('color wash strength scales the light and dark mix from 1% to 100%', () => {
  assert.equal(normalizeColorTintStrength(undefined), 20)
  assert.equal(normalizeColorTintStrength(''), 20)
  assert.equal(normalizeColorTintStrength('not-a-number'), 20)
  assert.equal(normalizeColorTintStrength(0), 1)
  assert.equal(normalizeColorTintStrength(1), 1)
  assert.equal(normalizeColorTintStrength(50), 50)
  assert.equal(normalizeColorTintStrength(100), 100)
  assert.equal(normalizeColorTintStrength(250), 100)
  assert.deepEqual(resolveColorTintStrength(100), { level: 100, light: '12%', dark: '20%' })
  assert.deepEqual(resolveColorTintStrength(50), { level: 50, light: '6%', dark: '10%' })
  assert.deepEqual(resolveColorTintStrength(20), { level: 20, light: '2.4%', dark: '4%' })
  assert.deepEqual(resolveColorTintStrength(1), { level: 1, light: '0.12%', dark: '0.2%' })
})

test('dashboard word cloud weights words by count and stays inside its canvas', () => {
  const tags = [
    ['markdown', 18], ['astro', 14], ['theme', 12], ['guide', 10], ['translation', 8],
    ['search', 7], ['comments', 6], ['collections', 5], ['design', 5], ['i18n', 3],
  ].map(([name, count]) => ({ name, count }))
  const words = buildTagCloud(tags, { width: 520, height: 300, maxWords: 20 })
  assert.ok(words.length >= 8, 'the cloud should place most of the weighted tags')
  assert.equal(new Set(words.map((word) => word.name)).size, words.length)
  assert.ok(words[0].fontSize > words[words.length - 1].fontSize)
  const dashboard = fs.readFileSync(`${repo}packages/manager/src/pages/Dashboard.vue`, 'utf8')
  assert.match(dashboard, /home-tag-word font-semibold tone-/)
  assert.doesNotMatch(dashboard, /:font-weight="word\.fontWeight"/)
  for (const word of words) {
    assert.ok(word.x >= 0 && word.x <= 520 && word.y >= 0 && word.y <= 300, `${word.name} must stay inside its canvas`)
  }
  assert.deepEqual(buildTagCloud([]), [])
  const many = Array.from({ length: 60 }, (_, index) => ({ name: `tag-${index}`, count: 60 - index }))
  assert.ok(buildTagCloud(many).length <= 20)
})

test('post covers resolve shared, remote and post-local image values', () => {
  assert.equal(resolvePostCoverUrl('asset://my cover.webp', 'alpha'), '/assets/my%20cover.webp')
  assert.equal(resolvePostCoverUrl('/data/assets/cover.jpg', 'alpha'), '/assets/cover.jpg')
  assert.equal(resolvePostCoverUrl('https://cdn.example.com/cover.jpg', 'alpha'), 'https://cdn.example.com/cover.jpg')
  assert.equal(resolvePostCoverUrl('./cover.jpg', 'alpha'), '/post_attachment/alpha/cover.jpg')
  assert.equal(resolvePostCoverUrl('/data/posts/alpha/hero.png', 'alpha'), '/post_attachment/alpha/hero.png')
  assert.equal(resolvePostCoverUrl('cover.jpg', 'my post'), '/post_attachment/my%20post/cover.jpg')
  assert.equal(resolvePostCoverUrl('../outside.jpg', 'alpha'), '')
  assert.equal(resolvePostCoverUrl('', 'alpha'), '')
})

test('editor exposes the cover picker in both article metadata dialogs and saves the field', () => {
  const editor = fs.readFileSync(`${repo}packages/manager/src/components/BlogEditor.vue`, 'utf8')
  const frontmatter = fs.readFileSync(`${repo}packages/manager/src/composables/editor/markdown/useFrontmatter.ts`, 'utf8')
  const file = fs.readFileSync(`${repo}packages/manager/src/composables/editor/markdown/useEditorFile.ts`, 'utf8')
  const lifecycle = fs.readFileSync(`${repo}packages/manager/src/composables/editor/core/useEditorLifecycle.ts`, 'utf8')
  assert.equal((editor.match(/<ImagePickerField\b/g) || []).length, 2)
  assert.match(editor, /v-model="postCover"/)
  assert.match(frontmatter, /const postCover = ref<string>\(''\)/)
  assert.match(frontmatter, /'summary', 'status', 'cover'/)
  assert.match(file, /cover: postCover\.value\.trim\(\)/)
  assert.match(lifecycle, /postCover\.value = metadata\.cover \|\| ''/)
})

test('home greeting uses local-time buckets and per-language random subtitle pools', () => {
  assert.equal(resolveHomeGreetingPeriod(5), 'morning')
  assert.equal(resolveHomeGreetingPeriod(11), 'morning')
  assert.equal(resolveHomeGreetingPeriod(12), 'afternoon')
  assert.equal(resolveHomeGreetingPeriod(17), 'afternoon')
  assert.equal(resolveHomeGreetingPeriod(18), 'evening')
  assert.equal(resolveHomeGreetingPeriod(22), 'evening')
  assert.equal(resolveHomeGreetingPeriod(23), 'lateNight')
  assert.equal(resolveHomeGreetingPeriod(4), 'lateNight')
  assert.equal(resolveHomeGreetingPeriod(-1), 'fallback')
  assert.equal(resolveHomeGreetingPeriod(24), 'fallback')
  assert.equal(resolveHomeGreetingPeriod(Number.NaN), 'fallback')
  assert.equal(resolveHomeGreetingPeriod(undefined), 'fallback')
  assert.equal(pickGreetingLine(['alpha', 'beta'], () => 0), 'alpha')
  assert.equal(pickGreetingLine(['alpha', 'beta'], () => 0.999), 'beta')
  assert.equal(pickGreetingLine([]), '')

  for (const locale of ['en', 'zh-CN']) {
    const dictionary = JSON.parse(fs.readFileSync(`${repo}packages/manager/src/locales/${locale}.json`, 'utf8'))
    const pool = dictionary.dashboard.greetingPool
    assert.ok(Array.isArray(pool) && pool.length >= 20, `${locale} needs at least 20 random greetings`)
    assert.equal(new Set(pool).size, pool.length, `${locale} greeting lines should be unique`)
    assert.ok(pool.every((line) => typeof line === 'string' && line.trim().length > 0))
    for (const period of ['morning', 'afternoon', 'evening', 'lateNight', 'fallback']) {
      assert.equal(typeof dictionary.dashboard.timeGreeting[period], 'string', `${locale} ${period}`)
    }
  }
  const dashboard = fs.readFileSync(`${repo}packages/manager/src/pages/Dashboard.vue`, 'utf8')
  assert.match(dashboard, /<h1 class="home-title">\{\{ greetingTitle \}\}<\/h1>/)
  assert.doesNotMatch(dashboard, /home-eyebrow/)
})

test('core post manager does not render collections-plugin provenance', () => {
  const manager = fs.readFileSync(`${repo}packages/manager/src/pages/PostManager.vue`, 'utf8')
  assert.doesNotMatch(manager, /post\.extensions\??\.collections|post-collections|collection-chip/)
})

test('coverDeck defaults to the legacy auto fallback and selects available providers only', () => {
  const providers = ['carousel', 'later']
  assert.deepEqual(resolveCoverDeckSource(undefined, { hasCustomHtml: true, providerIds: providers }), { source: 'custom' })
  assert.deepEqual(resolveCoverDeckSource('auto', { hasCustomHtml: false, providerIds: providers }), { source: 'theme' })
  assert.deepEqual(resolveCoverDeckSource('theme', { hasCustomHtml: true, providerIds: providers }), { source: 'theme' })
  assert.deepEqual(resolveCoverDeckSource('custom-html', { hasCustomHtml: true, providerIds: providers }), { source: 'custom' })
  assert.deepEqual(resolveCoverDeckSource('custom-html', { hasCustomHtml: false, providerIds: providers }), { source: 'theme' })
  assert.deepEqual(resolveCoverDeckSource('plugin:carousel', { hasCustomHtml: true, providerIds: providers }), { source: 'plugin', providerId: 'carousel' })
  assert.deepEqual(resolveCoverDeckSource('plugin:disabled', { hasCustomHtml: true, providerIds: providers }), { source: 'custom' })
  assert.deepEqual(resolveCoverDeckSource('plugin:disabled', { hasCustomHtml: false, providerIds: providers }), { source: 'theme' })
  assert.deepEqual(resolveCoverDeckSource('plugin:carousel', {
    hasCustomHtml: true,
    providerIds: providers,
    pluginHasContent: () => false,
  }), { source: 'custom' })
  assert.deepEqual(resolveCoverDeckSource('something-unknown', { hasCustomHtml: false, providerIds: providers }), { source: 'theme' })
})

test('carousel plugin ships as a cover provider and enabled-only card type with normalized slides', () => {
  const manifest = fs.readFileSync(`${template}src/plugins/carousel/manifest.ts`, 'utf8')
  assert.match(manifest, /slot: 'home-cover-deck'/)
  assert.match(manifest, /slot: 'home-card-type'/)
  assert.match(manifest, /coverDeck: true/)
  const siteSchema = JSON.parse(fs.readFileSync(`${repo}packages/template-astro/schemas/homepage.schema.json`, 'utf8'))
  assert.equal(siteSchema.properties.homepage.properties.coverDeck.default, 'auto')
  assert.equal(siteSchema.properties.homepage.properties.coverDeck['x-widget'], 'cover-deck')
  assert.equal(siteSchema.properties.homepage.properties.cardColumns['x-card-flow'].types.some((type) => type.id === 'carousel'), false)
  assert.deepEqual(carouselMeta.homeCardTypes.map((type) => type.id), ['carousel'])
  const cardFlow = siteSchema.properties.homepage.properties.cardColumns
  assert.equal(cardFlow['x-card-flow'].leading, true)
  assert.equal(cardFlow['x-card-flow'].maxColumns, 3)
  assert.equal(cardFlow.items.properties.fullWidth.type, 'boolean')
  assert.equal(siteSchema.properties.homepage.properties.cardFlowLeading, undefined)
  const options = normalizeCarousel({
    source: 'recent',
    interval: 10,
    slides: [
      { image: 'asset://a.jpg', title: ' A ', link: 'javascript:alert(1)' },
      { image: '   ' },
      { title: 'No image' },
    ],
  })
  assert.equal(options.interval, 2000)
  assert.equal(options.source, 'recent')
  assert.equal(options.showProgress, true)
  assert.equal(normalizeCarousel({ showProgress: false }).showProgress, false)
  assert.equal(pickCarouselDefaults({ showProgress: false }).showProgress, false)
  assert.equal(options.transition, 'slide')
  assert.equal(options.parallax, 0)
  assert.equal(normalizeCarousel({ transition: 'fade', parallax: 150 }).transition, 'fade')
  assert.equal(normalizeCarousel({ transition: 'instant', parallax: 150 }).transition, 'instant')
  assert.equal(normalizeCarousel({ transition: 'bogus', parallax: 999 }).transition, 'slide')
  assert.equal(normalizeCarousel({ parallax: 999 }).parallax, 200)
  assert.equal(normalizeCarousel({ parallax: -5 }).parallax, 0)
  assert.equal(pickCarouselDefaults({ transition: 'instant', parallax: 75 }).transition, 'instant')
  assert.equal(pickCarouselDefaults({ transition: 'instant', parallax: 75 }).parallax, 75)
  assert.equal(options.slides.length, 2)
  assert.equal(options.slides[0].title, 'A')
  assert.equal(options.slides[0].link, '')
  assert.equal(options.slides[1].title, 'No image')
  assert.equal(options.slides[1].image, '/carousel/aurora-night.webp')
  assert.equal(options.slides[1].fallbackImage, true)
  const textOnly = normalizeCarousel({
    slides: [
      { title: 'Omitted image' },
      { image: '', title: 'Explicit no image' },
      { image: 'asset://b.jpg', title: 'Own image' },
    ],
  })
  assert.equal(textOnly.slides[0].image, '/carousel/aurora-night.webp')
  assert.equal(textOnly.slides[1].image, '')
  assert.equal(textOnly.slides[1].title, 'Explicit no image')
  assert.equal(textOnly.slides[2].image, 'asset://b.jpg')
  assert.equal(textOnly.slides[2].fallbackImage, undefined)
  assert.equal(isCarouselRecentActivity({ tone: 'app' }), false, 'app-version notices stay out of the carousel feed')
  assert.equal(isCarouselRecentActivity({ tone: 'post' }), true)
  assert.equal(isCarouselRecentActivity({ tone: 'collection' }), true)
  const defaultCover = fs.readFileSync(`${template}src/ui-runtime/aurora/default-cover.html`, 'utf8')
  assert.match(defaultCover, /\{\{viewPosts\}\}/, 'the default cover CTA label comes from the shared locale key')
  const card = fs.readFileSync(`${template}src/plugins/carousel/Card.astro`, 'utf8')
  assert.doesNotMatch(card, /panel-card|section-head|panel-kicker/, 'the filled carousel card is not nested in a second panel')
  assert.match(card, /class="site-carousel-card mtl-container"/, 'the wrapper keeps the shared card border/shadow fallback')
  const carouselCss = fs.readFileSync(`${template}src/plugins/carousel/styles.css`, 'utf8')
  assert.match(carouselCss, /\.site-carousel-card \{[^}]*min-width: 0;[^}]*max-width: 100%;[^}]*overflow: hidden;/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__viewport \{[^}]*width: 100%;[^}]*max-width: 100%;/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__viewport \{[^}]*min-height: 350px;/)
  assert.match(carouselCss, /h3 \{[^}]*font-size: clamp\(1\.375rem, 2\.31vw, 2\.09rem\)/, 'card heading is 10% larger to compensate home-shell zoom')
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__content p \{[^}]*font-size: \.99rem;/, 'card description is 10% larger')
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__cta \{[^}]*font-size: \.836rem;/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__arrow \{ width: 37\.4px; height: 37\.4px; \}/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__arrow svg \{ width: 24\.2px; height: 24\.2px; \}/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__arrows \{ padding: 0 \.935rem; \}/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__content h3 \{ font-size: 1\.485rem; \}/)
  assert.match(carouselCss, /padding: 1\.5rem 4\.2rem 1\.5rem 1\.55rem;/)
  assert.match(carouselCss, /\.site-carousel__arrow \{[^}]*pointer-events: none;[^}]*opacity: calc\(var\(--carousel-arrows-visible, 0\) \* var\(--carousel-arrow-opacity, 1\)\)/)
  assert.match(carouselCss, /\.site-carousel__arrows:hover \{ --carousel-arrows-visible: 1; \}/)
  assert.match(carouselCss, /\.site-carousel__arrows::before,\s*\.site-carousel__arrows::after \{[^}]*pointer-events: auto;/)
  assert.match(carouselCss, /@media \(hover: none\), \(pointer: coarse\) \{[^}]*--carousel-arrows-visible: 1;/)
  assert.match(carouselCss, /\.site-carousel--deck \.site-carousel__dots--deck \{[^}]*gap: 0;/)
  assert.match(carouselCss, /\.site-carousel__dots \{[^}]*gap: 0; \}/, 'dots touch as a compact group without added spacing')
  assert.match(carouselCss, /\.site-carousel__dot \{[^}]*box-sizing: border-box;[^}]*display: grid;[^}]*width: 24px;[^}]*height: 24px;[^}]*padding: 8px;[^}]*background: transparent;/, 'the touch box itself stays unpainted with 8px padding')
  assert.match(carouselCss, /\.site-carousel__dot::before \{[^}]*width: 8px;[^}]*height: 8px;[^}]*background-color: var\(--carousel-dot\);[^}]*transition:/, 'the pseudo-element paints the 8×8 inactive dot')
  assert.match(carouselCss, /\.site-carousel__dot\.is-active \{ width: 52px; height: 24px; background: transparent; \}/, 'active grows only its touch box')
  assert.match(carouselCss, /\.site-carousel__dot\.is-active::before \{ width: 36px; height: 8px; background-color: var\(--carousel-dot-active\); \}/, 'only the inner 36×8 pill is painted, aligned to inactive height')
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__dot \{ width: 18px; height: 18px; padding: 6px; \}/, 'card variant alone uses the smaller 6px dot/padding box')
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__dot::before \{ width: 6px; height: 6px; \}/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__dot\.is-active \{ width: 36px; height: 18px; \}/)
  assert.match(carouselCss, /\.site-carousel--card \.site-carousel__dot\.is-active::before \{ width: 24px; height: 6px; \}/)
  assert.match(carouselCss, /\.site-carousel__dot:focus-visible \{ outline: 2px solid var\(--carousel-cta\);/)
  assert.doesNotMatch(carouselCss, /margin-left: -14px/, 'keep the original left alignment instead of offset hit cells')
  const carouselRuntime = fs.readFileSync(`${template}src/plugins/carousel/runtime.ts`, 'utf8')
  assert.match(carouselRuntime, /cta: String\(t\('home\.viewPosts'\)\)/)
  const coverDeck = fs.readFileSync(`${template}src/components/home/HomeCoverDeck.astro`, 'utf8')
  assert.match(coverDeck, /getTranslation\(locale \|\| 'en', 'home\.viewPosts'\)/)
  assert.ok(coverDeck.includes('viewPosts'))
  assert.equal(JSON.parse(fs.readFileSync(`${template}src/locales/en.json`, 'utf8')).home.viewPosts, 'View Posts')
  assert.equal(JSON.parse(fs.readFileSync(`${template}src/locales/zh-CN.json`, 'utf8')).home.viewPosts, '查看文章')
})

test('carousel slide text resolves per-locale i18n with field fallback and the manager edits it schema-driven', () => {
  const raw = {
    slides: [
      {
        title: 'Base title',
        description: 'Base description',
        alt: 'Base alt',
        cta: 'Base CTA',
        link: '/blogs/',
        openInNewTab: true,
        i18n: {
          'zh-CN': { title: '中文标题', description: '中文描述', cta: '中文按钮', alt: '中文替代文本' },
          en: { title: 'English title', description: 'English description' },
        },
      },
      { title: 'Fallback title', description: 'Fallback description', i18n: { 'zh-CN': { description: '只有译文描述' } } },
    ],
  }
  const zh = normalizeCarousel(raw, 'zh-CN')
  assert.equal(zh.slides[0].title, '中文标题')
  assert.equal(zh.slides[0].description, '中文描述')
  assert.equal(zh.slides[0].cta, '中文按钮')
  assert.equal(zh.slides[0].alt, '中文替代文本')
  assert.equal(zh.slides[0].link, '/blogs/', 'non-text slide fields stay shared')
  assert.equal(zh.slides[0].openInNewTab, true)
  assert.equal(zh.slides[1].title, 'Fallback title', 'missing translated field falls back to base')
  assert.equal(zh.slides[1].description, '只有译文描述')
  const en = normalizeCarousel(raw, 'en')
  assert.equal(en.slides[0].title, 'English title')
  assert.equal(en.slides[0].description, 'English description')
  assert.equal(en.slides[0].cta, 'Base CTA', 'incomplete locale falls back field by field')
  assert.equal(en.slides[0].alt, 'Base alt')
  assert.equal(normalizeCarousel(raw).slides[0].title, 'Base title')
  assert.equal(normalizeCarousel(raw, 'en-GB').slides[0].title, 'English title', 'regional locale can use its plain language translation')
  assert.equal(normalizeCarousel(raw, 'zh-TW').slides[0].title, 'Base title', 'an unrelated Chinese variant must not borrow zh-CN copy')

  const schema = JSON.parse(fs.readFileSync(`${template}src/plugins/carousel/instance.schema.json`, 'utf8'))
  assert.deepEqual(schema.properties.slides['x-translations'], { property: 'i18n', fields: ['title', 'description', 'cta', 'alt'] })
  assert.equal(schema.properties.slides.items.properties.i18n['x-widget'], 'hidden')
  const field = fs.readFileSync(path.join(repo, 'packages/manager/src/components/schema/fields/CardListField.vue'), 'utf8')
  assert.match(field, /import LanguageSelect from '\.\.\/\.\.\/ui\/LanguageSelect\.vue'/)
  assert.match(field, /const translationConfig = computed/)
  assert.match(field, /v-model="translationToAdd" :options="translationLocaleOptions"/)
  assert.match(field, /@click="addTranslation"/)
  assert.match(field, /@click="removeTranslation\(locale\)"/)
  assert.match(field, /v-for="field in translationFields"/)
  assert.match(field, /draftCard\[translationProperty\]\[locale\]\[field\.key\]/)
  assert.match(field, /const translated = cleanTranslationMap\(c\[key\]\)/)
  assert.match(field, /if \(Object\.keys\(translated\)\.length\) out\[key\] = translated/)
  assert.match(field, /\[translationProperty\.value\]: cloneTranslationMap\(target\[translationProperty\.value\]\)/)
  const runtime = fs.readFileSync(`${template}src/plugins/carousel/runtime.ts`, 'utf8')
  assert.match(runtime, /normalizeCarousel\(\{ \.\.\.defaults, \.\.\.instance \}, locale\)/)
  for (const localeFile of ['en.json', 'zh-CN.json']) {
    const messages = JSON.parse(fs.readFileSync(path.join(repo, `packages/manager/src/locales/${localeFile}`), 'utf8')).settings
    for (const key of ['slideTranslations', 'slideTranslationsHint', 'slideChooseLanguage', 'slideAddTranslation', 'slideRemoveTranslation', 'slideNoTranslations']) {
      assert.ok(messages[key], `${localeFile} must provide settings.${key}`)
    }
  }
})

test('the CMS dashboard carousel card uses the compact padded inner indicators', () => {
  const dashboard = fs.readFileSync(`${repo}packages/manager/src/pages/Dashboard.vue`, 'utf8')
  assert.match(dashboard, /\.home-carousel__dots \{[^}]*gap: 0; \}/)
  assert.match(dashboard, /\.home-carousel__dot \{[^}]*box-sizing: border-box;[^}]*display: grid;[^}]*width: 18px;[^}]*height: 18px;[^}]*padding: 6px;[^}]*background: transparent;/, 'dashboard dot box itself stays unpainted')
  assert.match(dashboard, /\.home-carousel__dot::before \{[^}]*width: 6px;[^}]*height: 6px;[^}]*background-color: rgba\(255,255,255,\.38\);[^}]*transition:/, 'dashboard paints only a 6px inner dot')
  assert.match(dashboard, /\.home-carousel__dot\.is-active \{ width: 36px; height: 18px; background: transparent; \}/, 'dashboard active grows only its box')
  assert.match(dashboard, /\.home-carousel__dot\.is-active::before \{ width: 24px; height: 6px; background-color: #b6ffe8; \}/, 'dashboard paints only a 24×6 inner pill')
})

test('carousel CTA links apply the deploy base exactly once', () => {
  const basePath = fs.readFileSync(path.join(template, 'src/utils/routing/basePath.ts'), 'utf8')
  assert.ok(basePath.includes('path === base || path.startsWith(`${base}/`)'))
  const carousel = fs.readFileSync(path.join(template, 'src/plugins/carousel/SiteCarousel.astro'), 'utf8')
  assert.match(carousel, /import \{ withBase \} from '\.\.\/\.\.\/utils\/routing\/basePath'/)
  assert.match(carousel, /href=\{withBase\(slide\.link\)\}/)
})

test('each carousel placement owns an independent config and the editors bind to it', () => {
  const siteSchema = JSON.parse(fs.readFileSync(`${repo}packages/template-astro/schemas/homepage.schema.json`, 'utf8'))
  const coverConfig = siteSchema.properties.homepage.properties.coverCarousel
  assert.equal(coverConfig['x-widget'], 'hidden', 'the cover instance is stored in form data without rendering it inline')
  const coverDeckField = fs.readFileSync(`${repo}packages/manager/src/components/schema/fields/CoverDeckField.vue`, 'utf8')
  assert.match(coverDeckField, /import InstanceSettingsField from '\.\/InstanceSettingsField\.vue'/)
  assert.match(coverDeckField, /<InstanceSettingsField[\s\S]*?:schema="selectedInstanceSchema \|\| \{\}"[\s\S]*?:title="String\(t\('settings\.coverCarouselTitle'\)\)"/, 'cover uses the generic instance-settings template with a metadata-resolved data-model schema')
  assert.doesNotMatch(coverDeckField, /plugins\/carousel\/instance\.schema\.json/, 'the host resolves instance schemas through the common registry')
  assert.match(coverDeckField, /@update:model-value="onCarouselInstanceUpdate"/)
  assert.doesNotMatch(coverDeckField, /<ModalShell|cover-carousel-modal-overlay|coverCarouselModalHint|cover-deck-plugin|openCarouselEditor/, 'no bespoke row or modal remains in the host field')
  assert.match(coverDeckField, /emit\('update:data', merged\)/, 'applying the modal stages a sibling homepage.coverCarousel value')
  assert.match(coverDeckField, /carouselStaged\.value = true/)
  assert.match(coverDeckField, /const own = ownCoverCarousel\(key\)[\s\S]*?key !== 'slides'[\s\S]*?defaults\[key\]/, 'first edit seeds only behavior defaults and never leaks enabled/slides into the instance')
  const schemaField = fs.readFileSync(`${repo}packages/manager/src/components/schema/SchemaField.vue`, 'utf8')
  assert.match(schemaField, /@update:data="\(v: any\) => emit\('update:data', v\)"/)
  const schemaForm = fs.readFileSync(`${repo}packages/manager/src/components/schema/SchemaForm.vue`, 'utf8')
  assert.ok((schemaForm.match(/@update:data="\(v: any\) => emit\('update:data', v\)"/g) || []).length >= 2)
  assert.equal(carouselMeta.homeCardTypes[0].settingsKey, 'config', 'card instances use the generic host-owned config key')
  assert.equal(carouselMeta.homeCardTypes[0].settingsEditor, 'carousel-instance')
  assert.equal(carouselMeta.coverDeckSettingsKey, 'coverCarousel')
  assert.equal(carouselMeta.coverDeckSettingsEditor, 'carousel-instance')
  assert.deepEqual(carouselMeta.entries, [{ target: 'chronicle:homepage' }], 'carousel registers its plugin link under Site settings')
  const schemaApi = fs.readFileSync(`${repo}packages/manager/src/composables/schemaApi.ts`, 'utf8')
  assert.match(schemaApi, /'chronicle:carousel-instance': carouselInstance/)
  const registry = fs.readFileSync(`${repo}packages/manager/src/data/schemaRegistry.ts`, 'utf8')
  assert.match(registry, /coverDeckSettingsKey: carouselMeta\.coverDeckSettingsKey/)
  assert.match(registry, /coverDeckSettingsEditor: carouselMeta\.coverDeckSettingsEditor/)
  assert.match(registry, /entries: carouselMeta\.entries/)
  const packager = fs.readFileSync(`${repo}packages/gen/src/packages/index.mjs`, 'utf8')
  assert.match(packager, /rawMeta\.coverDeckSettingsEditor[\s\S]*?coverDeckSettingsEditor:/)

  const deck = fs.readFileSync(`${template}src/plugins/carousel/DeckProvider.astro`, 'utf8')
  assert.match(deck, /resolveCarouselOptions\(settings, locale, t, settings\?\.coverCarousel\)/, 'cover deck reads only its own instance; plugin config contributes defaults inside the runtime')
  const manifest = fs.readFileSync(`${template}src/plugins/carousel/manifest.ts`, 'utf8')
  assert.match(manifest, /settings\?\.coverCarousel,/)
  const card = fs.readFileSync(`${template}src/plugins/carousel/Card.astro`, 'utf8')
  assert.match(card, /Astro\.props\.card/)
  assert.match(card, /resolveCarouselOptions\(settings, locale, t, card\?\.config\)/)
  const runtime = fs.readFileSync(`${template}src/plugins/carousel/runtime.ts`, 'utf8')
  assert.match(runtime, /normalizeCarousel\(\{ \.\.\.defaults, \.\.\.instance \}, locale\)/, 'plugin config supplies defaults under each independent instance')
  const home = fs.readFileSync(`${template}src/components/home/CardStyleHomeDeck.astro`, 'utf8')
  assert.equal((home.match(/<Card \{\.\.\.cardProps\[id\]\} card=\{card\} \/>/g) || []).length, 2, 'leading and regular card flows both pass the individual card config')
  const publicSettings = fs.readFileSync(`${template}src/data/adapters/localFs.ts`, 'utf8')
  assert.match(publicSettings, /coverCarousel: raw\.coverCarousel/)

  const editor = fs.readFileSync(`${repo}packages/manager/src/components/schema/fields/card-flow/useCardFlowEditor.ts`, 'utf8')
  assert.match(editor, /if \(settingsKey\) \{[\s\S]*?const defaults = typeMeta\(type\)\?\.instanceDefaults[\s\S]*?card\[settingsKey\] = defaults \? JSON\.parse\(JSON\.stringify\(defaults\)\) : \{\}/, 'new cards receive their own snapshot of plugin defaults, never an alias')
  const pluginCards = fs.readFileSync(`${repo}packages/manager/src/utils/pluginCardTypes.ts`, 'utf8')
  assert.match(pluginCards, /type\.defaultsKeys[\s\S]*?pluginConfig\[key\] !== undefined/, 'card metadata resolves only declared behavior defaults from plugin config')
  assert.match(editor, /function updateCardField\(key: string, value: unknown\)/)
  const dialog = fs.readFileSync(`${repo}packages/manager/src/components/schema/fields/card-flow/CardFlowSettingsDialog.vue`, 'utf8')
  assert.match(dialog, /<InstanceConfigModal[\s\S]*?:schema="instanceSchema \|\| \{\}"[\s\S]*?:title="cardTitle"/, 'card carousel reuses the modal-only instance editor with a metadata-resolved schema and no header row')
  assert.doesNotMatch(dialog, /plugins\/carousel\/instance\.schema\.json/, 'the card dialog does not hard-code the carousel model import')
  assert.match(dialog, /flow\.updateCardField\(settingsKey, value\)/)
  assert.match(dialog, /@close="flow\.closeSettings"/)
  assert.match(dialog, /return \{ \.\.\.defaults, \.\.\.own \}/, 'the card editor displays the same effective defaults the runtime merges')
  assert.doesNotMatch(dialog, /hp-modal--wide|hp-carousel-hint|<SchemaForm/, 'no bespoke carousel modal, hint, or inline form remains in the card dialog')
  assert.equal(fs.existsSync(`${repo}packages/manager/src/components/schema/fields/CarouselConfigField.vue`), false, 'no carousel-specific form wrapper remains')
  const field = fs.readFileSync(`${repo}packages/manager/src/components/schema/fields/InstanceSettingsField.vue`, 'utf8')
  assert.match(field, /<InstanceConfigModal[\s\S]*?:model-value="modelValue"[\s\S]*?:schema="schema"[\s\S]*?:title="title"/, 'the optional header row delegates editing to the modal-only instance editor')
  assert.doesNotMatch(field, /<SchemaForm|<ModalShell|cloneObject/, 'no draft or modal logic is duplicated in the header row')
  assert.match(field, /<button type="button" :disabled="disabled" @click="editorOpen = true">[\s\S]*?t\('settings\.instanceConfigure'\)/, 'Configure is a normal button with the generic label')
  assert.doesNotMatch(field, /carousel|coverCarousel/i, 'the generic instance settings template has no carousel semantics')
  const modal = fs.readFileSync(`${repo}packages/manager/src/components/schema/InstanceConfigModal.vue`, 'utf8')
  assert.match(modal, /<ModalShell[\s\S]*?<SchemaForm[\s\S]*?:schema="schema"[\s\S]*?:data="draft"/, 'the generic modal-only editor takes any schema and keeps a local draft')
  assert.match(modal, /emit\('update:modelValue', cloneObject\(draft\.value\)\)/, 'Confirm emits a cloned draft only')
  assert.match(modal, /emit\('close'\)/)
  assert.doesNotMatch(modal, /carousel|coverCarousel/i, 'the modal-only editor has no carousel semantics')
})

test('carousel is a data model rather than a content library', () => {
  assert.equal(carouselMeta.contentEditor, undefined)
  assert.equal(carouselMeta.contentFile, undefined)
  assert.equal(carouselMeta.contentKeys, undefined)
  const pluginConfig = fs.readFileSync(`${template}src/utils/site/pluginConfigs.ts`, 'utf8')
  assert.match(pluginConfig, /carousel: \{ siteKey: 'carousel' \}/)
  assert.doesNotMatch(pluginConfig, /carousel: \{[^}]*contentKey/)
  const starter = `${repo}packages/create-chronicle-blog/starter/data/plugins/carousel`
  assert.equal(fs.existsSync(`${starter}/content.yml`), false)
  assert.equal(fs.existsSync(`${starter}/config.yml`), true)
  const globalSchema = JSON.parse(fs.readFileSync(`${template}src/plugins/carousel/schema.json`, 'utf8'))
  const instanceSchema = JSON.parse(fs.readFileSync(`${template}src/plugins/carousel/instance.schema.json`, 'utf8'))
  assert.equal(globalSchema.properties.slides, undefined, 'global plugin schema has no shared slides')
  assert.equal(instanceSchema.properties.slides.type, 'array', 'slides belong to the per-instance data model')
  assert.ok(instanceSchema.properties.autoplay && instanceSchema.properties.source)
  assert.ok(globalSchema.properties.autoplay && globalSchema.properties.interval)
  for (const [key, definition] of Object.entries(globalSchema.properties)) {
    assert.deepEqual(instanceSchema.properties[key], definition, `global default field ${key} must stay identical to the instance field definition`)
  }
  assert.deepEqual([...(carouselMeta.homeCardTypes[0].defaultsKeys || [])].sort(), Object.keys(globalSchema.properties).sort())
  const rawDefaults = { enabled: true, slides: [{ title: 'must not leak' }], autoplay: false, interval: 7300, unknown: 'x' }
  assert.deepEqual(pickCarouselDefaults(rawDefaults), { autoplay: false, interval: 7300 })
})

test('shared modals teleport nested editors and localize the slide-card footer', () => {
  const shell = fs.readFileSync(`${repo}packages/manager/src/components/modals/ModalShell.vue`, 'utf8')
  assert.match(shell, /<Teleport to="body">[\s\S]*?class="modal-overlay"[\s\S]*?<\/Teleport>/, 'ModalShell escapes parent backdrop-filter containing blocks for nested dialogs')
  const imagePicker = fs.readFileSync(`${repo}packages/manager/src/components/schema/fields/ImagePickerField.vue`, 'utf8')
  assert.match(imagePicker, /<ModalShell[\s\S]*?<FilePicker[\s\S]*?@select="handleFilePickerSelect"/, 'cover image picker uses the shared teleported modal framework')
  assert.doesNotMatch(imagePicker, /modal-overlay|file-picker-modal|Icons\.close/, 'no bespoke clipped overlay remains for nested cover pickers')
  const schemaFormUi = fs.readFileSync(`${repo}packages/manager/src/components/schema/SchemaForm.vue`, 'utf8')
  assert.match(schemaFormUi, /if \(schema\?\.\[['"]x-widget['"]\] === ['"]hidden['"] \|\| schema\?\.\[['"]x-chronicle-class['"]\] === ['"]native-hidden['"]\) continue/, 'hidden persistence fields must not create empty settings groups')
  const cardList = fs.readFileSync(`${repo}packages/manager/src/components/schema/fields/CardListField.vue`, 'utf8')
  assert.match(cardList, /\{\{ t\('settings\.cancel'\) \}\}/)
  assert.match(cardList, /\{\{ t\('settings\.save'\) \}\}/)
  assert.doesNotMatch(cardList, />Cancel<\/button>|>Save<\/button>/)
  const globalCss = fs.readFileSync(`${repo}packages/manager/src/style.css`, 'utf8')
  assert.match(globalCss, /\.modal-footer \.primary,\s*\n\s*\.picker-actions \.primary \{[\s\S]*?background: var\(--accent\);[\s\S]*?color: #fff;/)
  for (const lang of ['en', 'zh-CN']) {
    const settings = JSON.parse(fs.readFileSync(`${repo}packages/manager/src/locales/${lang}.json`, 'utf8')).settings
    assert.ok(settings.cancel && settings.save)
    assert.equal(settings.instanceConfirm, lang === 'en' ? 'Confirm' : '确认')
    assert.equal(settings.instanceConfigure, lang === 'en' ? 'Configure' : '配置')
    assert.equal(settings.coverCarouselApply, undefined)
    assert.equal(settings.coverCarouselConfigure, undefined)
    assert.equal(settings.coverCarouselModalHint, undefined)
  }
})

test('update installs dependencies after a successful framework merge', () => {
  const script = fs.readFileSync(path.join(repo, 'scripts/update-app.sh'), 'utf8')
  const amend = script.indexOf('git commit --amend --no-edit')
  const install = script.indexOf('if npm install; then')
  const done = script.indexOf('| Update complete')
  assert.ok(amend >= 0 && install > amend && done > install, 'npm install must run after the merge/migrations and before reporting update completion')
  assert.match(script.slice(install, done), /Partial success: framework update, migrations and git commit completed, but npm install failed\./, 'install failure must report that the git update succeeded but dependencies are incomplete')
  assert.match(script.slice(install, done), /exit 2/, 'partial success is non-zero and distinguishable from a failed merge')
  const restore = script.indexOf('-> Restoring local data...')
  const restoreLoop = script.slice(restore, script.indexOf('Version validation + migration chain'))
  assert.match(restoreLoop, /RESTORE_STAGE=\"\$\{d\}\.update-restore-\$\$\"/)
  assert.match(restoreLoop, /mv \"\$RESTORE_STAGE\" \"\$d\"/, 'restore swaps a verified staged copy into place instead of rm -rf local data')
  assert.doesNotMatch(restoreLoop, /rm -rf \"\$d\"\/\n/, 'no destructive delete of the live local directory before restore')
  assert.match(script, /PRESERVE_BACKUP=1[\s\S]*?if \[ \"\$PRESERVE_BACKUP\" = \"1\" \]; then[\s\S]*?local backup kept at/, 'failed restore preserves its backup and reports the path')
  assert.match(script, /UPDATE_SETTLED=1\nPRESERVE_BACKUP=0\nsay \"\"[\s\S]*?Update complete/, 'backup is released only after install and full success')
  const rollback = script.slice(script.indexOf('rollback_update() {'), script.indexOf('cleanup() {'))
  assert.match(rollback, /git reset --hard \"\$PRE_MERGE_REF\"/, 'post-merge failures automatically reset Git to the pre-merge commit')
  assert.match(rollback, /cp -a \"\$BACKUP_DIR\/\$d\/\.\" \"\$d\/\"/, 'automatic rollback restores local data as well as framework files')
  assert.match(script, /\[ \"\$code\" -ne 0 \] && \[ \"\$code\" -ne 2 \][\s\S]*?rollback_update \|\| true/, 'failed restores trigger rollback, while npm partial success remains settled')
})

test('Posts settings expose cover visibility and default-collapse fields', () => {
  const schema = JSON.parse(fs.readFileSync(`${repo}packages/template-astro/schemas/post-page.schema.json`, 'utf8'))
  const cover = schema.properties.post.properties.cover.properties
  assert.equal(cover.list.default, true)
  assert.equal(cover.detail.default, true)
  assert.equal(cover.collapsed.default, false)
  assert.equal(cover.list.title['zh-CN'], '在文章列表页显示文章封面图')
  assert.equal(cover.detail.title['zh-CN'], '在正文页显示封面图')
  assert.equal(cover.collapsed.title['zh-CN'], '正文封面图默认折叠')
  const localFs = fs.readFileSync(`${template}src/data/adapters/localFs.ts`, 'utf8')
  assert.match(localFs, /postCover: \{ list: true, detail: true, collapsed: false \}/)
})

test('focus content covers sit on the right as non-growing listing thumbnails and the post cover summary uses the listing material', () => {
  const recent = fs.readFileSync(path.join(template, 'src/components/home/RecentCard.astro'), 'utf8')
  assert.match(recent, /post\.cover \? 'has-cover' : ''/)
  const componentCss = fs.readFileSync(path.join(template, 'src/ui-runtime/aurora/styles/components/card-style-home-deck.css'), 'utf8')
  const criticalHome = fs.readFileSync(path.join(template, 'src/ui-runtime/aurora/styles/critical/critical-home.css'), 'utf8')
  for (const css of [componentCss, criticalHome]) {
    assert.match(css, /\.stream-card\.has-cover\s*\{[^}]*position:\s*relative;[^}]*overflow:\s*hidden;[^}]*isolation:\s*isolate;/)
    assert.doesNotMatch(css, /\.stream-card\.has-cover\s*\{[^}]*padding-right/)
    assert.match(css, /\.stream-card\.has-cover \.stream-card__cover\s*\{[^}]*position:\s*absolute;[^}]*z-index:\s*0;[^}]*top:\s*0;[^}]*right:\s*0;[^}]*bottom:\s*0;[^}]*width:\s*clamp\(112px,\s*21%,\s*150px\);/)
    assert.match(css, /\.stream-card\.has-cover \.stream-card__cover-image\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*aspect-ratio:\s*auto;/)
    assert.match(css, /(?:\.home-shell )?\.stream-card\.has-cover \.stream-card__date,\s*(?:\.home-shell )?\.stream-card\.has-cover \.stream-card__body\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*1;/)
    assert.match(css, /@media \(max-width:\s*768px\)\s*\{[\s\S]*?\.stream-card\.has-cover \.stream-card__cover\s*\{\s*display:\s*none;/)
    assert.doesNotMatch(css, /\.stream-card\.has-cover\s*\{\s*padding-right:\s*1rem;/)
    assert.doesNotMatch(css, /\.stream-card__cover\s*\{[^}]*grid-column:\s*1 \/ -1/)
  }
  const post = fs.readFileSync(path.join(template, 'src/pages/post/[id].astro'), 'utf8')
  assert.match(post, /<summary class="post-cover-summary mtl-surface mtl-surface--listing interactive interactive--hl interactive--motion">/)
  for (const file of ['src/ui-runtime/aurora/styles/pages/post.css', 'src/ui-runtime/aurora/styles/critical/critical-post.css']) {
    const css = fs.readFileSync(path.join(template, file), 'utf8')
    const summary = css.match(/\.post-cover-summary \{([^}]+)\}/)?.[1] || ''
    assert.match(summary, /display:\s*inline-flex;/)
    assert.match(summary, /border-radius:\s*999px;/)
    assert.doesNotMatch(summary, /(?:^|[;\s])(?:cursor|transition|background|border-color|box-shadow)\s*:/)
    const hover = css.match(/\.post-cover-summary:hover,\s*\.post-cover-summary:focus-visible \{([^}]+)\}/)?.[1] || ''
    assert.match(hover, /color:\s*var\(--app-text-pri\);/)
    assert.doesNotMatch(hover, /border-color|background|box-shadow|transform/)
  }
})

test('compact article-card covers overlay the copy without reserving horizontal space', () => {
  for (const file of [
    'src/ui-runtime/aurora/styles/components/blog-post-card.css',
    'src/ui-runtime/aurora/styles/critical/critical-blogs.css',
  ]) {
    const css = fs.readFileSync(path.join(template, file), 'utf8')
    assert.match(css, /\.blog-container \.post-card\.has-cover\s*\{[^}]*position:\s*relative;[^}]*overflow:\s*hidden;[^}]*isolation:\s*isolate;/)
    assert.match(css, /\.blog-container \.post-card\.has-cover \.post-card-cover\s*\{[^}]*position:\s*absolute;[^}]*z-index:\s*0;[^}]*right:\s*0;[^}]*opacity:\s*0\.5;/)
    assert.match(css, /\.blog-container \.post-card\.has-cover \.compact-card-layout\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*1;/)
    assert.doesNotMatch(css, /\.blog-container \.compact-card\.has-cover\s*\{[^}]*padding-right/)
    assert.doesNotMatch(css, /\.compact-card\.has-cover\s*\{[^}]*padding-right:\s*(?:clamp\(135px|14px)/)
  }
})

test('article cover uses the markdown image container, opens the file preview, and keeps its natural ratio under 480px', () => {
  const post = fs.readFileSync(path.join(template, 'src/pages/post/[id].astro'), 'utf8')
  assert.match(post, /import \{ getLocalImageSize \} from '\.\.\/\.\.\/utils\/content\/imageSize'/)
  assert.match(post, /const ARTICLE_COVER_MAX_HEIGHT = 480/)
  assert.match(post, /getLocalImageSize\(post\.cover\)/)
  assert.match(post, /<figure class="post-cover chr-md"/)
  assert.doesNotMatch(post, /post-cover-backdrop/)
  assert.match(post, /<div class="md-image-container">/)
  assert.match(post, /<div class="md-image-wrapper post-cover__wrapper" data-placeholder-text="Loading\.\.\."/)
  assert.match(post, /class="md-image post-cover__image"/)
  assert.match(post, /width=\{articleCoverIntrinsic\?\.width\}/)
  assert.match(post, /height=\{articleCoverIntrinsic\?\.height\}/)
  assert.match(post, /onload="this\.classList\.add\('loaded'\)"/)
  assert.match(post, /onerror="this\.closest\('\.md-image-wrapper'\)\.dataset\.error='1'"/)
  assert.match(post, /<span class="md-placeholder-text" aria-hidden="true">Loading\.\.\.<\/span>/)
  assert.match(post, /width:min\(100%, \$\{articleCoverDisplayWidth\}px\);/)
  assert.match(post, /aspect-ratio:\$\{articleCoverIntrinsic\.width\} \/ \$\{articleCoverIntrinsic\.height\};/)
  for (const file of ['src/ui-runtime/aurora/styles/pages/post.css', 'src/ui-runtime/aurora/styles/critical/critical-post.css']) {
    const css = fs.readFileSync(path.join(template, file), 'utf8')
    const figure = css.match(/\n\.post-cover \{([^}]+)\}/)?.[1] || ''
    assert.match(figure, /width:\s*fit-content;/)
    assert.match(figure, /max-width:\s*100%;/)
    assert.match(figure, /margin:\s*0 auto;/)
    assert.match(css, /\.post-cover\.chr-md \.md-image-wrapper \.md-image\.post-cover__image \{[^}]*max-height:\s*480px;[^}]*object-fit:\s*contain;/)
    assert.doesNotMatch(css, /\.post-cover__image \{[^}]*aspect-ratio:\s*16 \/ (?:8|10)/)
    assert.doesNotMatch(css, /\.post-cover__image \{[^}]*object-fit:\s*cover/)
    assert.doesNotMatch(css, /post-cover-backdrop/)
  }
  const preview = fs.readFileSync(path.join(template, 'src/components/ui/FilePreviewModal.astro'), 'utf8')
  assert.match(preview, /closest\?\.\('img\.md-image'\)/)
})

test('tag cloud items use the interactive listing surface in both renderers', () => {
  const taxonomy = fs.readFileSync(`${template}src/plugins/search/TaxonomySearchBlock.astro`, 'utf8')
  const searchEngine = fs.readFileSync(`${template}src/plugins/search/scripts/search-engine.ts`, 'utf8')
  const css = fs.readFileSync(`${template}src/plugins/search/styles/search-experience.css`, 'utf8')
  const listingClasses = 'mtl-surface", "mtl-surface--listing", "interactive", "interactive--hl", "interactive--motion"'

  assert.ok(taxonomy.includes(listingClasses))
  assert.match(searchEngine, /class="tag-cloud-item mtl-surface mtl-surface--listing interactive interactive--hl interactive--motion/)
  assert.match(css, /\.tag-cloud-item \{[^}]*color: var\(--comp-text-sec\);[^}]*border-radius: 20px;/s)
  assert.doesNotMatch(css, /\.tag-cloud-item \{[^}]*\n    background:/s)
  assert.doesNotMatch(css, /\.tag-cloud-item \{[^}]*\n    border:/s)
  assert.doesNotMatch(css, /\.tag-cloud-item \{[^}]*\n    transition:/s)
  assert.doesNotMatch(css, /\.tag-cloud-item\.featured:hover/)
})

test('Aurora carries the merged spotlight and listing surface materials', () => {
  const globalCss = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/global.css`, 'utf8')
  const criticalBase = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-base.css`, 'utf8')
  const criticalPost = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-post.css`, 'utf8')
  const tokens = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-tokens.css`, 'utf8')
  const sharedMarkdown = fs.readFileSync(`${repo}packages/shared/src/styles/chronicle-markdown.css`, 'utf8')
  const managerPreview = fs.readFileSync(`${repo}packages/manager/src/components/MarkdownItPreview.vue`, 'utf8')
  const filesWith = (className) => fs.readdirSync(`${template}src`, { recursive: true })
    .filter((file) => /\.(astro|ts)$/.test(file))
    .map((file) => path.join(`${template}src`, file))
    .filter((file) => fs.readFileSync(file, 'utf8').includes(className))
  const spotlight = filesWith('mtl-surface--spotlight')
  const listing = filesWith('mtl-surface--listing')

  assert.equal(fs.existsSync(`${template}src/ui-runtime/aurora-lite`), false)
  assert.match(globalCss, /\.mtl-surface--listing\{/)
  assert.match(globalCss, /\.mtl-surface\.mtl-surface--listing\.interactive\.interactive--motion:hover/)
  assert.match(criticalBase, /\.mtl-surface--listing \{/)
  assert.doesNotMatch(criticalPost, /html \.chr-md details/)
  assert.match(sharedMarkdown, /\.chr-md details \{[^}]*background: var\(--comp-bg-glass\);[^}]*box-shadow: var\(--glass-shadow-elev-1\);/s)
  assert.match(sharedMarkdown, /\.chr-md \.file-card \{[^}]*background: var\(--comp-bg-glass\);[^}]*box-shadow: var\(--glass-shadow-elev-1\);[^}]*transition: background \.2s ease, border-color \.2s ease, box-shadow \.2s ease, transform \.2s ease;/s)
  assert.match(sharedMarkdown, /html:not\(\.is-mobile\) \.chr-md \.file-card:hover,\s*\.chr-md \.file-card:focus-visible \{[^}]*border-color: var\(--comp-text-sec-hl\);[^}]*var\(--card-glow\), var\(--glass-shadow-elev-2\)[^}]*transform: scale\(var\(--hover-scale, 1\.02\)\);/s)
  assert.match(sharedMarkdown, /html\.is-mobile \.chr-md \.file-card:active \{[^}]*var\(--hover-scale-mobile, 1\.04\)/s)
  assert.doesNotMatch(sharedMarkdown, /\.chr-md \.file-card-mini:hover,[^{]*\{[^}]*transform: none/s)
  assert.match(managerPreview, /import '@chronicle\/shared\/src\/styles\/chronicle-markdown\.css'/)
  assert.match(tokens, /--comp-inset-shadow: inset 0 1px 2px rgba\(0, 0, 0, 0\.2\)/)
  assert.ok(spotlight.some((file) => file.endsWith('AiSummary.astro')))
  assert.ok(spotlight.some((file) => file.endsWith('PrevNextNav.astro')))
  assert.ok(spotlight.some((file) => file.endsWith('[id].astro')))
  assert.ok(listing.some((file) => file.endsWith('BlogPostCard.astro')))
  assert.ok(listing.some((file) => file.endsWith('CollectionPage.astro')))
  assert.ok(listing.some((file) => file.endsWith('FriendsPage.astro')))
  assert.ok(listing.some((file) => file.endsWith('RecentCard.astro')))
  assert.ok(listing.some((file) => file.endsWith('search-engine.ts')))
})

test('the scaffold starter uses the renamed color scheme key and pins defaults', () => {
  // data/site.yml is user-editable: downstream sites may still carry legacy
  // appearance.theme / appearance.locale keys (the template keeps those
  // readable for 4.x compatibility), so only the scaffold starter is asserted.
  const file = `${repo}packages/create-chronicle-blog/starter/data/site.yml`
  const text = fs.readFileSync(file, 'utf8')
  assert.match(text, /^\s{2}colorScheme:/m, `${file} must use appearance.colorScheme`)
  assert.doesNotMatch(text, /^\s{2}(?:theme|locale):/m, `${file} must not keep appearance.theme or appearance.locale`)
  assert.match(text, /^language:/m, `${file} must store the language preset in site data`)
  assert.doesNotMatch(text, /^\s{2}singleLang:/m, `${file} must not store the removed single-language boolean`)
  assert.match(text, /^\s{2}enabled:/m, `${file} must declare the ordered language list`)

  // data/site.yml is user-editable (the current workspace data has Color Wash
  // on); only the scaffold starter should pin the shipping defaults.
  const starter = fs.readFileSync(`${repo}packages/create-chronicle-blog/starter/data/site.yml`, 'utf8')
  assert.match(starter, /^\s{2}lockColorScheme:\s*false/m, 'starter must declare the color lock toggle')
  assert.match(starter, /^\s{2}colorTint:\s*off\s*$/m, 'starter must keep Color Wash off by default')
  assert.match(starter, /^\s{2}colorTintStrength:\s*20\s*$/m, 'starter must keep the default relative wash strength')
})

test('development gallery is dev-only and runs through the Astro dev server', () => {
  const pkg = JSON.parse(fs.readFileSync(`${repo}package.json`, 'utf8'))
  const script = fs.readFileSync(`${repo}scripts/gallery-dev.mjs`, 'utf8')
  const config = fs.readFileSync(`${template}astro.config.mjs`, 'utf8')
  const page = fs.readFileSync(`${template}src/dev/gallery.astro`, 'utf8')
  const css = fs.readFileSync(`${template}src/dev/gallery.css`, 'utf8')

  assert.equal(pkg.scripts.gallery, 'node scripts/gallery-dev.mjs')
  assert.match(script, /CHRONICLE_GALLERY: '1'/)
  assert.doesNotMatch(script, /CHRONICLE_DATA_DIR/)
  assert.doesNotMatch(script, /demo/i)
  assert.match(script, /workspace=@chronicle\/template-astro/)
  assert.match(script, /args\.push\('--open'\)/)
  assert.match(script, /--no-open/)
  assert.match(config, /const GALLERY_DEV = process\.env\.CHRONICLE_GALLERY === '1'/)
  assert.match(config, /name: 'chronicle-gallery-dev-route'/)
  assert.match(config, /command !== 'dev' \|\| !GALLERY_DEV/)
  assert.match(config, /injectRoute\(\{ pattern: '\/__gallery', entrypoint: '\.\/src\/dev\/gallery\.astro' \}\)/)
  assert.match(config, /chronicleGalleryDevRoute\(\),/)
  assert.match(config, /name: 'chronicle-gallery-dev-server'/)
  assert.match(config, /normalized === '\/' \|\| normalized === '\/gallery'/)
  assert.match(config, /chronicleGalleryDevServer\(\),/)
  assert.match(config, /'\/assets\/meow\.jpg'/)
  assert.match(config, /'\/gallery-assets\/'/)
  assert.ok(fs.existsSync(`${template}src/dev/gallery.astro`))
  assert.doesNotMatch(page, /dataSource|getPostById|galleryBackground/)
  assert.match(page, /loadSiteSettings\(\)/)
  assert.match(page, /const actualSettings = await loadSiteSettings\(\)/)
  assert.match(page, /const rawMeta = settings\?\.backgroundMeta/)
  assert.match(page, /if \(Array\.isArray\(meta\?\.layers\)\) backgroundLayers = meta\.layers/)
  assert.match(page, /featureFlags: gallerySettings\.featureFlags/)
  assert.match(page, /renderChronicleMarkdown\(showcaseMarkdown, locale\)/)
  assert.match(page, /gallery-fixtures\/markdown-showcase\.md\?raw/)
  assert.ok(fs.existsSync(`${template}src/dev/gallery-fixtures/markdown-showcase.md`))
  assert.ok(!fs.existsSync(`${template}src/dev/gallery-fixture-data/site.yml`))
  assert.ok(fs.existsSync(`${template}src/dev/gallery-fixtures/assets/waterfall.jpg`))
  assert.ok(fs.existsSync(`${template}src/dev/gallery-fixtures/assets/meow.jpg`))
  assert.match(page, /markdownExtras\(renderedMarkdown\)/)
  assert.match(page, /gallery-swatch/)
  assert.match(page, /gallery-bg-only/)
  assert.match(page, /gallery-no-bg/)
  assert.match(page, /gallery-theme-toggle/)
  assert.match(page, /id="stats"/)
  assert.match(page, /<dl class="gallery-kv">/)
  assert.match(page, /<dt>CSS files<\/dt>/)
  assert.match(page, /<dt>Total size<\/dt>/)
  assert.match(page, /<dt>Gzip<\/dt>/)
  assert.match(page, /<dt>Brotli<\/dt>/)
  assert.match(page, /<dt>Average<\/dt>/)
  assert.match(page, /<dt>Largest<\/dt>/)
  assert.match(page, /const cssStats = getGalleryCssStats\(\)/)
  assert.match(page, /gallery-css-table/)
  assert.doesNotMatch(page, /<dt>Markdown<\/dt>|<dt>Locale<\/dt>|<dt>Headings<\/dt>|<dt>Color tokens<\/dt>|<dt>Layers<\/dt>/)
  assert.ok(fs.existsSync(`${template}src/dev/gallery-css-stats.ts`))
  assert.doesNotMatch(page, /gallery-pill|gallery-meta/)
  assert.match(page, /id="surface-modifiers"/)
  assert.match(page, /data-gallery-modifier="interactive"/)
  assert.match(page, /data-gallery-modifier="interactive--hl"/)
  assert.match(page, /data-gallery-modifier="interactive--motion"/)
  assert.match(page, /data-gallery-surface/)
  assert.match(page, /classList\.toggle\(cls, enabled\.has\(cls\)\)/)
  assert.doesNotMatch(page, /\p{Script=Han}/u, 'the gallery UI must be English-only')
  assert.match(page, /gallery-section--swatches/)
  assert.match(page, /gallery-swatch-list/)
  assert.match(page, /gallery-swatch__preview--bg/)
  assert.match(page, /gallery-swatch__preview--fg/)
  assert.match(page, /gallery-swatch__fill/)
  assert.match(page, /Lorem Ipsum/)
  assert.doesNotMatch(page, /Foreground/)
  assert.match(page, /<ol class="gallery-layer-list">/)
  assert.match(page, /class="gallery-layer-row"/)
  assert.doesNotMatch(page, /gallery-layer-grid|gallery-layer-card/)
  assert.doesNotMatch(page, /gallery-swatch__chip|gallery-swatch__wash/)
  assert.doesNotMatch(page, /gallery-kicker|gallery-demo__kicker|gallery-eyebrow/)
  assert.doesNotMatch(page, /The full Markdown showcase|Material primitives and interactive controls|Toggles apply live|Live CSS custom properties/)
  assert.match(css, /\.gallery-swatch-list\s*\{[^}]*display: grid/s)
  assert.match(css, /\.gallery-kv\s*\{[^}]*display: grid/s)
  assert.match(css, /\.gallery-kv__item\s*\{[^}]*display: grid/s)
  assert.match(css, /\.gallery-css-report\s*\{[^}]*display: grid/s)
  assert.match(css, /\.gallery-css-table\s*\{[^}]*border-collapse: collapse/s)
  assert.match(css, /\.gallery-layer-list\s*\{[^}]*grid-template-columns: 1fr/s)
  assert.match(css, /\.gallery-layer-row\s*\{[^}]*grid-template-columns: 30px minmax\(0, 1fr\) auto/s)
  assert.doesNotMatch(css, /\.gallery-pill|\.gallery-meta/)
  assert.match(css, /\.gallery-section--swatches\s*\{[^}]*width: 100vw/s)
  assert.match(css, /grid-template-columns: minmax\(170px, 220px\) minmax\(0, 1fr\) minmax\(0, 1fr\)/)
  assert.doesNotMatch(css, /gallery-kicker|gallery-demo__kicker|gallery-eyebrow|gallery-swatch__kind/)
  const globalCss = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/global.css`, 'utf8')
  assert.match(globalCss, /\.mtl-surface\{[^}]*transition: background \.2s ease, border-color \.2s ease, box-shadow \.2s ease, transform \.2s ease;/s)
  assert.match(globalCss, /\.mtl-container\{[^}]*transition: background \.2s ease, border-color \.2s ease, box-shadow \.2s ease, transform \.2s ease;/s)
  assert.match(globalCss, /\.mtl-surface\.mtl-surface--listing\.interactive:hover/)
  assert.match(globalCss, /\.mtl-surface\.mtl-surface--listing\.interactive\.interactive--hl:hover/)
  assert.match(css, /\.gallery-demo--overlay\s*\{[^}]*box-shadow:\s*none\s*!important/s)
  assert.match(css, /html\.gallery-bg-only body > :not\(#chr-bg-layer\)/)
  assert.match(css, /html\.gallery-no-bg #chr-bg-layer/)
})

test('CSS stats summarize build artifacts and refresh when artifacts change', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-css-stats-'))
  try {
    fs.mkdirSync(path.join(dir, '_astro'))
    const smallCss = 'a{color:red}'.repeat(4)
    const largeCss = 'body{margin:0}'.repeat(100)
    fs.writeFileSync(path.join(dir, 'small.css'), smallCss)
    fs.writeFileSync(path.join(dir, '_astro', 'large.css'), largeCss)
    fs.writeFileSync(path.join(dir, 'ignored.js'), 'not css')

    const stats = getGalleryCssStats(dir)
    assert.ok(stats)
    assert.equal(stats.count, 2)
    assert.equal(stats.raw, smallCss.length + largeCss.length)
    assert.equal(stats.average, Math.round(stats.raw / 2))
    assert.equal(stats.files[0].path, '_astro/large.css')
    assert.equal(stats.largest.path, '_astro/large.css')
    assert.ok(stats.gzip > 0 && stats.brotli > 0)
    assert.equal(stats.gzip, stats.files.reduce((total, file) => total + file.gzip, 0))
    assert.equal(stats.brotli, stats.files.reduce((total, file) => total + file.brotli, 0))

    fs.rmSync(path.join(dir, 'small.css'))
    const refreshed = getGalleryCssStats(dir)
    assert.equal(refreshed.count, 1)
    assert.equal(refreshed.files[0].path, '_astro/large.css')
    assert.equal(getGalleryCssStats(path.join(dir, 'missing')), null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('every copy control renders the same overlapping-page icon', () => {
  const files = [
    'packages/template-astro/src/utils/content/chronicleMarkdown.ts',
    'packages/template-astro/src/utils/content/mathTooltip.ts',
    'packages/template-astro/src/components/content/MarkdownSourceActions.astro',
    'packages/template-astro/src/plugins/reading-experience/ShareButtons.astro',
    'packages/manager/src/components/CodeChunk.vue',
    'packages/manager/src/components/MathTooltip.vue',
    'packages/manager/src/utils/markdownPreview.ts',
    'packages/manager/src/utils/markdownParser.ts',
    'packages/manager/src/utils/icons.ts',
  ]
  for (const file of files) {
    const source = fs.readFileSync(`${repo}${file}`, 'utf8')
    assert.match(source, /<rect x="9" y="9" width="13" height="13" rx="2"/, `${file} must use the shared copy icon shape`)
    assert.doesNotMatch(source, /x="7" y="7" width="9"|x="9" y="9" width="12"/, `${file} must not keep the old copy icon shape`)
  }
  const fileManager = fs.readFileSync(`${repo}packages/manager/src/pages/FileManager.vue`, 'utf8')
  assert.equal((fileManager.match(/copyLink\(f\)" v-html="Icons\.copy"/g) || []).length, 2)
})

test('post rail height controls carry mtl-container in every state', () => {
  const page = fs.readFileSync(`${template}src/pages/post/[id].astro`, 'utf8')
  const rail = fs.readFileSync(`${template}src/utils/client/postRail.ts`, 'utf8')
  const fullCss = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/pages/post.css`, 'utf8')
  const criticalCss = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-post.css`, 'utf8')

  assert.match(page, /class="post-rail__card-toggle post-rail__card-toggle--controls mtl-container"/)
  assert.match(page, /class="post-rail__card-toggle post-rail__card-toggle--toc mtl-container"/)
  assert.match(page, /class="post-rail__toggle mtl-container"/)
  assert.doesNotMatch(rail, /(?:controls|tocToggle)\?\.classList\.(?:add|remove|toggle)\('mtl-container'/)
  assert.match(rail, /tocGroup\?\.classList\.toggle\('mtl-container'/)
  assert.match(rail, /controlsGroup\?\.classList\.toggle\('mtl-container'/)
  for (const css of [fullCss, criticalCss]) {
    assert.match(css, /\.post-rail__toggle \{[^}]*border-radius: 0 8px 8px 0;[^}]*\}/s)
    assert.doesNotMatch(css, /\.post-rail__toggle \{[^}]*\n  border:/s)
    assert.doesNotMatch(css, /\.post-rail__toggle \{[^}]*\n  background:/s)
    assert.doesNotMatch(css, /\.post-rail__card-toggle \{[^}]*\n  border:/s)
    assert.doesNotMatch(css, /\.post-rail__card-toggle \{[^}]*\n  background:/s)
    assert.doesNotMatch(css, /\.post-rail--left\[data-state="pinned"\] \.post-rail__toggle/)
    assert.doesNotMatch(css, /:not\(\[data-mini-open="1"\]\) \.post-rail__card-toggle/)
  }
})

test('system reduced preferences are independent tokens and featured feedback uses featured colour', () => {
  const layoutInit = fs.readFileSync(`${template}src/ui-runtime/aurora/scripts/layout-init.ts`, 'utf8')
  const home = fs.readFileSync(`${template}src/pages/index.astro`, 'utf8')
  const globalCss = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/global.css`, 'utf8')
  const criticalBase = fs.readFileSync(`${template}src/ui-runtime/aurora/styles/critical/critical-base.css`, 'utf8')

  for (const token of ['reduced-motion', 'reduced-data', 'reduced-transparency']) {
    assert.match(layoutInit, new RegExp(`prefers-${token}: reduce`))
    assert.match(layoutInit, new RegExp(`data-${token}`))
  }
  assert.match(layoutInit, /navigator as any\)\.connection\?\.saveData/)
  assert.match(layoutInit, /mql\.addEventListener\('change', applyReducedPreferences\)/)
  const lowEnd = layoutInit.match(/function isLowEnd\(\)[\s\S]*?\n}/)?.[0] || ''
  assert.ok(lowEnd.length > 0)
  assert.doesNotMatch(lowEnd, /prefers-reduced-motion/, 'motion preference must not be folded into device performance')
  assert.match(layoutInit, /dataset\.reducedData === 'true'/)
  assert.match(layoutInit, /dataset\.reducedMotion === 'true'/)
  assert.match(home, /data-reduced-motion/)
  assert.match(home, /data-reduced-transparency/)
  assert.match(globalCss, /html\[data-reduced-transparency="true"\] \{\s*--blur-alpha: 100% !important;\s*--glass-alpha: 100% !important;/s)
  assert.match(globalCss, /html\[data-reduced-transparency="true"\] \*::before,[\s\S]*?backdrop-filter: none !important;/s)

  const featuredBlock = globalCss.match(/\.mtl-surface\.featured\{([^}]*)\}/)?.[1] || ''
  assert.match(featuredBlock, /--comp-text-sec-hl: var\(--featured\)/)
  assert.match(featuredBlock, /--card-glow: 0 0 16px var\(--featured\)/)
  assert.doesNotMatch(featuredBlock, /border-color|box-shadow/, 'featured is state-only, not a permanent outline')
  assert.match(criticalBase, /\.mtl-surface\.featured \{[\s\S]*?--comp-text-sec-hl: var\(--featured\);[\s\S]*?--card-glow: 0 0 16px var\(--featured\);/)
})

test('ui-runtime variants are resolved through one active-runtime contract', async () => {
  const layout = fs.readFileSync(`${template}src/components/layout/Layout.astro`, 'utf8')
  const astroConfig = fs.readFileSync(`${template}astro.config.mjs`, 'utf8')
  const contract = fs.readFileSync(`${template}src/ui-runtime/contract.ts`, 'utf8')
  const { pickUiRuntimeName } = await import('../../template-astro/src/ui-runtime/selection.ts')

  assert.equal(pickUiRuntimeName(['aurora']), 'aurora')
  assert.equal(pickUiRuntimeName(['aurora', 'zz-third-party', 'aa-third-party']), 'aa-third-party')
  assert.match(layout, /import \{ pickUiRuntimeName \} from '\.\.\/\.\.\/ui-runtime\/selection'/)
  assert.match(layout, /k\.match\(\/ui-runtime\\\/\(\[\^\/\]\+\)\\\/manifest\/\)/)
  assert.doesNotMatch(layout, /const DEFAULT_UI_RUNTIME = 'aurora'/)
  assert.match(astroConfig, /const ACTIVE_UI_RUNTIME = pickUiRuntimeName\(/)
  assert.match(astroConfig, /'@chronicle-ui-runtime': join\(__dirname, 'src', 'ui-runtime', ACTIVE_UI_RUNTIME\)/)

  // Component styles must go through the active-runtime alias. Only Layout may
  // keep Aurora as the explicit fallback for optional runtime components.
  const hardcoded = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const entryPath = path.join(dir, entry.name)
      if (entryPath.replaceAll('\\', '/').includes('/ui-runtime/aurora/')) continue
      if (entry.isDirectory()) walk(entryPath)
      else if (/\.(astro|ts|js|mjs)$/.test(entry.name)) {
        const source = fs.readFileSync(entryPath, 'utf8')
        for (const line of source.split(/\r?\n/)) {
          if (/^(?:import|export).*from ['"][^'"]*ui-runtime\/aurora/.test(line.trim()) || /^import ['"][^'"]*ui-runtime\/aurora/.test(line.trim())) {
            hardcoded.push(`${entryPath}: ${line.trim()}`)
          }
        }
      }
    }
  }
  walk(`${template}src`)
  assert.ok(hardcoded.length > 0, 'Layout fallback imports should remain explicit')
  assert.ok(hardcoded.every((hit) => hit.replaceAll('\\', '/').includes('components/layout/Layout.astro')), hardcoded.join('\n'))
  assert.ok(hardcoded.every((hit) => !hit.includes('/styles/')), hardcoded.join('\n'))
  assert.match(fs.readFileSync(`${template}src/pages/index.astro`, 'utf8'), /import '@chronicle-ui-runtime\/styles\/pages\/index\.css'/)
  assert.match(fs.readFileSync(`${template}src/components/content/BlogPostCard.astro`, 'utf8'), /import '@chronicle-ui-runtime\/styles\/components\/blog-post-card\.css'/)

  for (const token of ['--chr-seed-accent', '--chr-seed-tint', '--chr-seed-tint-strength-light', '--chr-seed-tint-strength-dark', '--chr-seed-surface-light', '--chr-seed-surface-dark']) {
    assert.ok(layout.includes(token) || contract.includes(token), `missing engine seed ${token}`)
  }
  assert.match(layout, /--chr-seed-accent:\$\{accent\}.*--chr-seed-tint:\$\{colorTint \|\| 'transparent'\}/s)
  assert.match(layout, /--chr-seed-surface-light: \$\{backgroundColorLight\}/)
  assert.match(layout, /--chr-seed-surface-dark: \$\{backgroundColorDark\}/)
  assert.match(fs.readFileSync(`${template}src/ui-runtime/README.md`, 'utf8'), /@chronicle-ui-runtime/)

  const contractModule = await import('../../template-astro/src/ui-runtime/contract.ts')
  for (const entry of contractModule.UI_RUNTIME_REQUIRED_STYLE_ENTRIES) {
    assert.ok(fs.existsSync(path.join(template, 'src/ui-runtime/aurora', entry)), `default ui-runtime is missing contract entry ${entry}`)
  }
  for (const entry of contractModule.UI_RUNTIME_REQUIRED_MEDIA_ENTRIES) {
    assert.ok(fs.existsSync(path.join(template, 'src/ui-runtime/aurora', entry)), `default ui-runtime is missing contract entry ${entry}`)
  }
})
