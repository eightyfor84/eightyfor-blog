import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { HTML_PRESETS, resolvePresetParams, resolveRibbonDriftTokens } from '../../shared/src/background.ts'

const composition = 'ribbon-drift'
const root = new URL('../../', import.meta.url)
const runtimeCss = fs.readFileSync(new URL('template-astro/src/ui-runtime/aurora/styles/global.css', root), 'utf8')
const studio = fs.readFileSync(new URL('manager/src/components/BackgroundStudio.vue', root), 'utf8')

test('cover artwork composition is one Ribbon Drift FX with Ember Dawn default colors', () => {
  const preset = HTML_PRESETS.find((item) => item.id === composition)
  assert.ok(preset, `${composition} should be offered in Background Studio`)
  assert.deepEqual(Object.keys(preset.label), ['en', 'zh-CN'])
  assert.doesNotMatch(`${preset.label.en} ${preset.label['zh-CN']}`, /aurora|ember|violet|绿|紫|橙|红/i)
  assert.deepEqual(preset.params.map((param) => param.key), ['color1', 'color2', 'color3'])
  assert.deepEqual(preset.params.map((param) => param.default), ['#ff9664', '#dd406e', '#ffc56e'])
  for (const id of ['aurora-night', 'ember-dawn', 'violet-tide']) {
    assert.equal(HTML_PRESETS.some((item) => item.id === id), false, `${id} was replaced by the single composition`)
  }
  const custom = resolvePresetParams(composition, { color1: '#123456', color2: '#234567', color3: '#345678' })
  assert.equal(custom.color1, '#123456')
  assert.equal(custom.color2, '#234567')
  assert.equal(custom.color3, '#345678')
})

test('Ribbon Drift is painted in both the site and CMS preview styles with both sampled ribbons', () => {
  assert.match(runtimeCss, /\.bg-preset-ribbon-drift\s*\{\s*overflow: hidden;/)
  assert.match(runtimeCss, /#chr-bg-layer \.bg-preset-ribbon-drift::before, #chr-bg-layer \.bg-preset-ribbon-drift::after/)
  assert.match(studio, /\.bg-preset-ribbon-drift\s*\{\s*overflow: hidden;/)
  assert.match(studio, /\.bg-preset-ribbon-drift::before, \.bg-preset-ribbon-drift::after/)
  // The public site keeps its core CSS small: masks are cacheable assets supplied only by a Ribbon Drift layer.
  assert.equal((runtimeCss.match(/data:image\/png;base64,/g) || []).length, 0)
  assert.match(runtimeCss, /mask-image: var\(--bg-ribbon-mask-a, none\);/)
  assert.match(runtimeCss, /mask-image: var\(--bg-ribbon-mask-b, none\);/)
  const layout = fs.readFileSync(new URL('template-astro/src/components/layout/Layout.astro', root), 'utf8')
  assert.match(layout, /type === 'fx' && layer\.preset === 'ribbon-drift'/)
  assert.match(layout, /withBase\('\/carousel\/ribbon-drift-mask-a\.png'\)/)
  assert.match(layout, /withBase\('\/carousel\/ribbon-drift-mask-b\.png'\)/)
  assert.match(layout, /'--bg-preset-color1': color1 \|\| 'transparent'/, 'cleared color tokens resolve to transparent at runtime')
  for (const name of ['a', 'b']) {
    const png = fs.readFileSync(new URL(`template-astro/public/carousel/ribbon-drift-mask-${name}.png`, root))
    assert.equal(png.subarray(1, 4).toString(), 'PNG')
    assert.ok(png.length > 10_000)
  }
  // The manager preview remains a self-contained bundle.
  assert.equal((studio.match(/data:image\/png;base64,/g) || []).length >= 2, true)
  assert.match(studio, /mask-image: url\("data:image\/png;base64,/)
  for (const css of [runtimeCss, studio]) {
    assert.match(css, /opacity: \.38;[\s\S]*opacity: \.22;/)
    const paint = css.slice(css.indexOf('.bg-preset-ribbon-drift{'), css.indexOf('::before', css.indexOf('.bg-preset-ribbon-drift')))
    assert.doesNotMatch(paint, /#[0-9a-f]{3,8}\b/i, 'Ribbon Drift paint must not contain hard-coded base colors')
    assert.match(paint, /radial-gradient\(60% 60% at 21% 16%, color-mix\(in srgb, var\(--bg-ribbon-haze, transparent\) 24%, transparent\)/)
    assert.match(paint, /linear-gradient\(180deg, var\(--bg-ribbon-base1, transparent\) 0%, var\(--bg-ribbon-base2, transparent\) 100%\)/)
    assert.match(paint, /background-blend-mode: screen, screen, screen, screen, normal;/)
    assert.match(css, /background-color: var\(--bg-ribbon-light1, var\(--bg-preset-color1\)\);\s*opacity: \.38;/)
    assert.match(css, /background-color: var\(--bg-ribbon-light2, var\(--bg-preset-color2\)\);\s*opacity: \.22;/)
    assert.doesNotMatch(css, /has-ribbons/)
    assert.doesNotMatch(css, /bg-preset-(?:aurora-night|ember-dawn|violet-tide)/)
  }
})

test('Ribbon Drift derived paint tokens vanish when the editable palette is cleared', () => {
  const empty = resolveRibbonDriftTokens({ color1: '', color2: '', color3: '' })
  for (const value of Object.values(empty)) assert.equal(value, 'transparent')
  const custom = resolveRibbonDriftTokens({ color1: '#112233', color2: '#445566', color3: '#778899' })
  assert.match(custom['--bg-ribbon-light1'], /#112233 86%, #fff4ea/, 'set colors keep the original softened ribbon highlight')
  assert.match(custom['--bg-ribbon-light2'], /#445566 84%, #fff1f4/)
  assert.match(custom['--bg-ribbon-base1'], /#112233 22%, #140a17/, 'set colors keep the dark layered base')
  assert.match(custom['--bg-ribbon-base2'], /#445566 28%, #2b1520/)
  assert.equal(custom['--bg-ribbon-haze'], '#778899')
})

test('CMS treats an explicit empty layer stack as authoritative over the legacy image', () => {
  const managerDir = new URL('manager/src/', root)
  const layout = fs.readFileSync(new URL('components/ManagerLayout.vue', managerDir), 'utf8')
  const field = fs.readFileSync(new URL('components/schema/fields/BackgroundStudioField.vue', managerDir), 'utf8')
  const appearance = fs.readFileSync(new URL('pages/settings/SystemAppearance.vue', managerDir), 'utf8')
  assert.match(layout, /const explicitLayerStack = Array\.isArray\(meta\?\.layers\)/)
  assert.match(layout, /if \(!layers\.length\) \{[\s\S]*?layer\.classList\.remove\('is-ready'\)[\s\S]*?return/)
  assert.match(layout, /const explicitLayerStack = Array\.isArray\(bm\?\.layers\)[\s\S]*?const activeUrl = explicitLayerStack \? '' : backendBgUrl/)
  assert.match(field, /Array\.isArray\(incoming\.layers\) \? incomingLayers : internalMeta\.value\.layers/)
  assert.match(appearance, /const backgroundUrl = explicitLayerStack \? '' : uiBackground\.value/)
  assert.doesNotMatch(`${runtimeCss}\n${studio}`, /has-ribbons/)
})
