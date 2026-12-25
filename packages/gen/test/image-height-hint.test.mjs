import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { registerHooks } from 'node:module'

// chronicleMarkdown.ts uses bundler-style extensionless imports. Resolve those
// (and the @chronicle/shared workspace sources) so the actual renderer can run
// under node:test without a build.
const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../../..')
registerHooks({
  resolve(specifier, context, nextResolve) {
    let target = null
    if (specifier.startsWith('@chronicle/shared/')) {
      target = path.join(repo, 'packages/shared', specifier.slice('@chronicle/shared/'.length))
    } else if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      target = fileURLToPath(new URL(specifier, context.parentURL))
    }
    if (target) {
      for (const candidate of [target, target + '.ts', path.join(target, 'index.ts'), target.replace(/\.js$/, '.ts')]) {
        try {
          if (fs.statSync(candidate).isFile()) return { url: pathToFileURL(candidate).href, shortCircuit: true }
        } catch {}
      }
    }
    return nextResolve(specifier, context)
  },
})

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-image-hint-'))
fs.mkdirSync(path.join(dataDir, 'assets'))
const fixturePng = path.join(repo, 'packages/template-astro/public/branding/og-default.png')
fs.copyFileSync(fixturePng, path.join(dataDir, 'assets/fixture.png'))
process.env.CHRONICLE_DATA_DIR = dataDir

const templateDir = path.join(repo, 'packages/template-astro/src/utils/content')
const { renderChronicleMarkdown } = await import(pathToFileURL(path.join(templateDir, 'chronicleMarkdown.ts')).href)

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]))
const parts = (markdown) => {
  const html = renderChronicleMarkdown(markdown)
  return {
    html,
    wrapper: attrs(html.match(/<div class="md-image-wrapper"[^>]*>/)[0]),
    img: attrs(html.match(/<img\b[^>]*>/)[0]),
  }
}
const vh50 = 'calc(var(--vh, 1vh) * 50)'

test('width-only hints: placeholder is hint-driven; final box hugs the loaded image width', () => {
  const px = parts('![figure](/assets/fixture.png =300x)')
  assert.equal(px.wrapper.style, 'width:300px;max-width:100%;--md-ph-width:min(100%, 300px);--md-ph-aspect:1 / 1;--md-ph-max-height:400px')
  assert.equal(px.img.style, 'width:100%;height:auto;max-height:none')

  const pct = parts('![figure](/assets/fixture.png =50%x)')
  assert.equal(pct.wrapper.style, 'width:50%;max-width:100%;--md-ph-width:50%;--md-ph-height:400px')
  assert.equal(pct.img.style, 'width:100%;height:auto;max-height:none')
})

test('height-only hints: final image is capped without stretching; no 400px placeholder cap', () => {
  const px = parts('![figure](https://example.com/a.png =x300)')
  assert.equal(px.wrapper.style, 'max-width:100%;--md-ph-width:min(100%, 300px);--md-ph-height:300px')
  assert.equal(px.img.style, 'max-height:300px;width:auto;height:auto;max-width:100%;object-fit:fill')

  const pct = parts('![figure](https://example.com/a.png =x50%)')
  assert.equal(pct.wrapper.style, `max-width:100%;--md-ph-width:100%;--md-ph-height:${vh50}`)
  assert.equal(pct.img.style, `height:${vh50};width:auto;max-width:100%;object-fit:fill;max-height:none`)
})

test('both dimensions specified: wrapper owns a fixed box and img fills it', () => {
  const px = parts('![figure](https://example.com/a.png =300x200)')
  assert.equal(px.wrapper.style, 'width:300px;height:200px;max-width:100%;--md-ph-width:min(100%, 300px);--md-ph-height:200px')
  assert.equal(px.img.style, 'width:100%;height:100%;object-fit:fill;max-height:none')

  const pct = parts('![figure](https://example.com/a.png =50%x50%)')
  assert.equal(pct.wrapper.style, `width:50%;height:${vh50};max-width:100%;--md-ph-width:50%;--md-ph-height:${vh50}`)

  const mixedA = parts('![figure](https://example.com/a.png =300x50%)')
  assert.equal(mixedA.wrapper.style, `width:300px;height:${vh50};max-width:100%;--md-ph-width:min(100%, 300px);--md-ph-height:${vh50}`)

  const mixedB = parts('![figure](https://example.com/a.png =50%x300)')
  assert.equal(mixedB.wrapper.style, 'width:50%;height:300px;max-width:100%;--md-ph-width:50%;--md-ph-height:300px')
  assert.equal(mixedB.img.style, 'width:100%;height:100%;object-fit:fill;max-height:none')
})

test('no hints: loading placeholder reserves a capped square; final box is natural sized', () => {
  const none = parts('![figure](https://example.com/a.png)')
  assert.equal(none.wrapper.style, '--md-ph-width:100%;--md-ph-aspect:1 / 1;--md-ph-max-height:400px')
  assert.equal(none.img.style, 'width:auto;height:auto;max-width:100%;max-height:none')
  for (const result of [none]) {
    assert.equal(result.img.class, 'md-image')
    assert.doesNotMatch(result.html, /md-image-contain\b|object-fit:\s*cover|aspect-ratio:\s*\d+\/\d+/)
  }
})

test('the placeholder vars are consumed in critical, deferred and CMS styles', () => {
  for (const rel of [
    'packages/shared/src/styles/chronicle-markdown.css',
    'packages/template-astro/src/ui-runtime/aurora/styles/critical/critical-post.css',
    'packages/manager/src/components/MdParser.vue',
  ]) {
    const css = fs.readFileSync(path.join(repo, rel), 'utf8')
    assert.match(css, /\.md-image-wrapper:not\(:has\(\.md-image\.loaded\)\):not\(\[data-error="1"\]\)\s*\{[^}]*width:\s*var\(--md-ph-width,\s*auto\)\s*!important;[^}]*height:\s*var\(--md-ph-height,\s*auto\)\s*!important;[^}]*aspect-ratio:\s*var\(--md-ph-aspect,\s*auto\)\s*!important;[^}]*max-height:\s*var\(--md-ph-max-height,\s*none\)\s*!important;/s)
  }
  const preview = fs.readFileSync(path.join(repo, 'packages/manager/src/utils/markdownPreview.ts'), 'utf8')
  assert.match(preview, /--md-ph-width:\$\{placeholderW\}/)
  assert.match(preview, /object-fit:fill/)
  assert.doesNotMatch(preview, /object-fit:cover/)
})

test('inline images inside footnotes are promoted to regular figure wrappers with hints', () => {
  const html = renderChronicleMarkdown(
    '正文[^1]。\n\n[^1]: 尾注文字 ![fig](https://example.com/a.png "说明" =200x)\n',
  )
  assert.match(html, /<section class="footnotes">[\s\S]*<li id="fn1" class="footnote-item">[\s\S]*<\/li>[\s\S]*<\/section>/)
  assert.match(html, /<p>尾注文字\s+<a href="#fnref1" class="footnote-backref">/)
  assert.match(html, /<div class="md-image-container">[\s\S]*style="width:200px;max-width:100%;--md-ph-width:min\(100%, 200px\)/)
  assert.match(html, /<div class="md-image-caption">说明<\/div>/)
  assert.doesNotMatch(html, /md-image-inline/)

  const preview = fs.readFileSync(path.join(repo, 'packages/manager/src/utils/markdownPreview.ts'), 'utf8')
  assert.match(preview, /function promoteFootnoteImages/)
  assert.match(preview, /export function renderFootnoteHtml[\s\S]*DOMPurify\.sanitize\(raw, SANITIZE_CONFIG\)[\s\S]*postProcessHtml\(html\)/)
})
