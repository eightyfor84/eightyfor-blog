/**
 * Chronicle Gen — post indexer tests (node:test, no extra dependencies)
 *
 * The indexer is the single canonical path from `data/posts/` to
 * `posts/index.json`; every page route is generated from its output, so these
 * assertions guard the data contract downstream forks rely on.
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { buildPostIndex, rebuildPostIndex } from '../src/builder/indexer.mjs'
import { hashTranslationSource } from '../../shared/src/translations.ts'

const roots = []

function makeData(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-index-'))
  roots.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content, 'utf-8')
  }
  return dir
}

/** Entries are an array (indexVersion 2); tests address them by id. */
function byId(entries) {
  return Object.fromEntries(entries.map((entry) => [entry.id, entry]))
}

after(() => {
  for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true })
})

test('indexes posts, normalises frontmatter and skips reserved directories', () => {
  const dataDir = makeData({
    'posts/alpha/index.md': [
      '---',
      'title: Alpha',
      'date: 2026-01-02',
      'tags: one, two',
      'status: published',
      'author: Ada, Bob',
      'image: https://example.com/og.png',
      'cover: asset://alpha-cover.webp',
      '---',
      '',
      'Alpha body text.',
    ].join('\n'),
    'posts/beta/index.md': '---\ntitle: Beta\nmarp: true\n---\n\nSlides body.',
    'posts/gamma/index.md': '---\ntitle: Gamma\n---\n\nDraft without status.',
    'posts/_hidden/index.md': '---\ntitle: Hidden\n---\n\nMust not be indexed.',
    'posts/.draft/index.md': '---\ntitle: Dot\n---\n\nMust not be indexed.',
    'posts/no-index/readme.md': 'no index.md here',
  })

  const index = byId(buildPostIndex(dataDir))

  assert.deepEqual(Object.keys(index).sort(), ['alpha', 'beta', 'gamma'])
  assert.equal(index.alpha.id, 'alpha')

  assert.equal(index.alpha.title, 'Alpha')
  assert.equal(index.alpha.status, 'published')
  assert.deepEqual(index.alpha.tags, ['one', 'two'])
  assert.equal(index.alpha.author, 'Ada')
  assert.deepEqual(index.alpha.authors, ['Ada', 'Bob'])
  assert.equal(index.alpha.type, 'article')
  assert.equal(index.alpha.image, 'https://example.com/og.png')
  assert.equal(index.alpha.cover, 'asset://alpha-cover.webp')
  assert.equal(index.beta.image, undefined, 'posts without an image frontmatter field carry no image')
  assert.equal(index.beta.cover, undefined, 'posts without a cover frontmatter field carry no cover')

  assert.equal(index.beta.type, 'slides', 'marp: true should map to the slides type')
  assert.equal(index.gamma.status, 'draft', 'missing status defaults to draft')
  assert.ok(index.alpha.summary.length > 0, 'summary falls back to the body text')
})

test('reads YAML list tags and author lists like the content loader', () => {
  const dataDir = makeData({
    'posts/yaml-list/index.md': [
      '---',
      'title: Yaml List',
      'tags:',
      '  - one',
      '  - two',
      'author:',
      '  - Ada',
      '  - Bob',
      '---',
      '',
      'Body.',
    ].join('\n'),
  })
  const index = byId(buildPostIndex(dataDir))
  assert.deepEqual(index['yaml-list'].tags, ['one', 'two'])
  assert.equal(index['yaml-list'].author, 'Ada')
  assert.deepEqual(index['yaml-list'].authors, ['Ada', 'Bob'])
})

test('canonicalises tags through tags.yml and folds in the legacy featured tag', () => {
  const dataDir = makeData({
    'posts/featured-one/index.md': '---\ntitle: A\ntags: [astrojs, css]\nfeatured: true\n---\n\nBody.',
    'posts/legacy-featured/index.md': '---\ntitle: B\ntags: [css, featured]\n---\n\nBody.',
    'posts/plain.md': '---\ntitle: C\ntags: [astro]\n---\n\nBody.',
    'tags.yml': [
      'tags:',
      '  - name: Astro',
      '    description: Framework',
      '    aliases: [astrojs]',
      '  - name: CSS',
    ].join('\n'),
  })

  const index = byId(buildPostIndex(dataDir))
  assert.deepEqual(index['featured-one'].tags, ['Astro', 'CSS'], 'aliases merge into the canonical name')
  assert.equal(index['featured-one'].featured, true, 'explicit featured: true')
  assert.deepEqual(index['legacy-featured'].tags, ['CSS'], 'the magic tag is not a tag')
  assert.equal(index['legacy-featured'].featured, true, 'the legacy tag becomes the boolean')
  assert.equal(index.plain.featured, false)
})

test('indexes translations and flags stale ones via sourceHash', () => {
  const sourceBody = 'Source body.'
  const goodHash = hashTranslationSource(`---\ntitle: Source\nlang: en\n---\n\n${sourceBody}`)
  const dataDir = makeData({
    'posts/source/index.md': `---\ntitle: Source\nlang: en\n---\n\n${sourceBody}`,
    'posts/source/index.zh-CN.md': `---\ntitle: 原文\naiTranslated: true\nsourceHash: ${goodHash}\n---\n\n译文正文`,
    'posts/flat.md': '---\ntitle: Flat\nlang: en\n---\n\nFlat body.',
    'posts/flat.zh-CN.md': '---\ntitle: 扁平\nsourceHash: deadbeef\n---\n\n扁平译文',
    'posts/nohash/index.md': '---\ntitle: No Hash\nlang: en\n---\n\nHand-written source.',
    'posts/nohash/index.zh-CN.md': '---\ntitle: 手写译文\n---\n\n手写中文。',
  })

  const index = byId(buildPostIndex(dataDir))
  assert.equal(index.source.lang, 'en')
  assert.deepEqual(index.source.translations, ['zh-CN'])
  assert.equal(index.source.staleTranslations, undefined, 'matching sourceHash is fresh')
  assert.equal(index.flat.lang, 'en')
  assert.deepEqual(index.flat.translations, ['zh-CN'])
  assert.deepEqual(index.flat.staleTranslations, ['zh-CN'], 'mismatching sourceHash is stale')
  assert.deepEqual(index.nohash.translations, ['zh-CN'])
  assert.equal(index.nohash.staleTranslations, undefined, 'missing sourceHash never marks stale')
  assert.equal(index.nohash.translationSummaries?.['zh-CN'], '手写中文。', 'summary derives from the translated body when omitted')
  assert.deepEqual(Object.keys(index).sort(), ['flat', 'nohash', 'source'], 'translation files are not posts')
})

test('falls back to the directory name when the title is missing', () => {
  const dataDir = makeData({ 'posts/untitled-post/index.md': '---\nstatus: published\n---\n\nBody.' })
  const index = byId(buildPostIndex(dataDir))
  assert.equal(index['untitled-post'].title, 'untitled-post')
})

test('attaches every collection a post belongs to, in collections.yml order', () => {
  const dataDir = makeData({
    'posts/alpha/index.md': '---\ntitle: Alpha\n---\n\nBody.',
    'posts/beta/index.md': '---\ntitle: Beta\n---\n\nBody.',
    'posts/gamma/index.md': '---\ntitle: Gamma\n---\n\nBody.',
    'collections.yml': [
      'collections:',
      '  - name: Guide',
      '    slug: guide',
      '    primary: true',
      '    nodes:',
      '      - id: alpha',
      '        type: post',
      '      - id: ""',
      '        type: group',
      '        title: Nested',
      '        children:',
      '          - id: beta',
      '            type: post',
      '  - name: Other',
      '    slug: other',
      '    nodes:',
      '      - id: alpha',
      '        type: post',
      '',
    ].join('\n'),
  })

  const index = byId(buildPostIndex(dataDir))

  assert.deepEqual(index.alpha.extensions.collections, [
    { name: 'Guide', slug: 'guide', path: 'Guide', primary: true },
    { name: 'Other', slug: 'other', path: 'Other' },
  ])
  assert.deepEqual(index.beta.extensions.collections, [
    { name: 'Guide', slug: 'guide', path: 'Guide / Nested', primary: true },
  ])
  assert.equal(index.gamma.extensions, undefined, 'unlisted posts get no collection extension')
})

test('collections.enabled: false in site.yml disables the extension', () => {
  const dataDir = makeData({
    'posts/alpha/index.md': '---\ntitle: Alpha\n---\n\nBody.',
    'collections.yml': 'collections:\n  - name: Guide\n    slug: guide\n    nodes:\n      - id: alpha\n        type: post\n',
    'site.yml': 'collections:\n  enabled: false\n',
  })

  const index = byId(buildPostIndex(dataDir))
  assert.equal(index.alpha.extensions, undefined)
})

test('rebuildPostIndex writes a versioned array-shaped index.json', () => {
  const dataDir = makeData({
    'posts/alpha/index.md': '---\ntitle: Alpha\n---\n\nBody.',
    'posts/beta/index.md': '---\ntitle: Beta\n---\n\nBody.',
  })

  const count = rebuildPostIndex(dataDir)
  assert.equal(count, 2)

  const written = JSON.parse(fs.readFileSync(path.join(dataDir, 'posts', 'index.json'), 'utf-8'))
  assert.equal(written.indexVersion, 2)
  assert.ok(Array.isArray(written.posts))
  assert.deepEqual(written.posts.map((entry) => entry.id).sort(), ['alpha', 'beta'])
  assert.equal(byId(written.posts).alpha.title, 'Alpha')
})

test('missing posts directory yields an empty index', () => {
  const dataDir = makeData({ 'site.yml': 'rss: true\n' })
  assert.deepEqual(buildPostIndex(dataDir), [])
})
