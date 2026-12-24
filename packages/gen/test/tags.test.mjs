/**
 * Chronicle Shared — tag metadata tests (node:test)
 *
 * `data/tags.yml` maps aliases to one canonical tag and carries descriptions.
 * The resolver is shared by the indexer, the renderer and the CMS, so alias
 * merging must be identical everywhere.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createTagResolver,
  isLegacyFeaturedTag,
  normalizeTagMetadata,
  stripLegacyFeaturedTag,
} from '../../shared/src/tags.ts'

test('normalizes tags.yml in both shapes', () => {
  const wrapped = normalizeTagMetadata({
    tags: [{ name: 'Astro', description: 'Framework', aliases: ['astrojs'] }],
  })
  assert.deepEqual(wrapped, [
    { name: 'Astro', description: 'Framework', aliases: ['astrojs'] },
  ])

  const bare = normalizeTagMetadata([{ name: 'CSS' }])
  assert.deepEqual(bare, [{ name: 'CSS' }])

  assert.deepEqual(normalizeTagMetadata(null), [])
  assert.deepEqual(normalizeTagMetadata({ tags: 'nope' }), [])
  assert.deepEqual(normalizeTagMetadata([{ description: 'no name' }]), [])
})

test('the resolver merges aliases case-insensitively', () => {
  const resolver = createTagResolver([
    { name: 'Astro', aliases: ['astrojs', 'Astro.js'] },
    { name: 'CSS' },
  ])

  assert.equal(resolver.canonical('astro'), 'Astro')
  assert.equal(resolver.canonical('ASTROJS'), 'Astro')
  assert.equal(resolver.canonical('astro.js'), 'Astro')
  assert.equal(resolver.canonical('unlisted'), 'unlisted')
  assert.equal(resolver.canonical(''), '')
  assert.equal(resolver.meta('astrojs')?.name, 'Astro')
})

test('canonicalize merges duplicates and drops empties', () => {
  const resolver = createTagResolver([{ name: 'Astro', aliases: ['astrojs'] }])
  assert.deepEqual(
    resolver.canonicalize(['astrojs', 'Astro', ' ', 'CSS', 'css']),
    ['Astro', 'CSS'],
  )
  assert.deepEqual(resolver.canonicalize('not a list'), [])
})

test('the first definition of a name or alias wins', () => {
  const resolver = createTagResolver([
    { name: 'First', aliases: ['shared'] },
    { name: 'Second', aliases: ['shared', 'first'] },
  ])
  assert.equal(resolver.canonical('shared'), 'First')
  assert.equal(resolver.canonical('first'), 'First')
  assert.equal(resolver.tags.length, 2)
})

test('the legacy featured tag is recognised and stripped', () => {
  assert.equal(isLegacyFeaturedTag('featured'), true)
  assert.equal(isLegacyFeaturedTag(' Featured '), true)
  assert.equal(isLegacyFeaturedTag('精选'), true)
  assert.equal(isLegacyFeaturedTag('css'), false)

  assert.deepEqual(stripLegacyFeaturedTag(['css', 'featured', '精选', 'astro']), ['css', 'astro'])
  assert.deepEqual(stripLegacyFeaturedTag('not a list'), [])
})

test('localized aliases provide display names without changing canonical tags', () => {
  const metas = normalizeTagMetadata({
    tags: [
      { name: 'guide', aliases: ['guides', { locale: 'zh', name: '指南' }] },
      { name: 'Astro', aliases: ['astrojs', { locale: 'zh-CN', name: 'Astro 框架' }] },
    ],
  })
  const resolver = createTagResolver(metas)
  assert.equal(resolver.canonical('指南'), 'guide')
  assert.equal(resolver.canonical('Astro 框架'), 'Astro')
  assert.equal(resolver.displayName('guide', 'zh-CN'), '指南')
  assert.equal(resolver.displayName('guide', 'zh'), '指南')
  assert.equal(resolver.displayName('guide', 'en'), 'guide')
  assert.equal(resolver.displayName('Astro 框架', 'zh-CN'), 'Astro 框架')
  assert.deepEqual(resolver.canonicalize(['指南', 'guides', 'Guide']), ['guide'])
})

test('localized aliases used for search also provide the localized display label', () => {
  const metas = normalizeTagMetadata({
    tags: [
      {
        name: 'Notes',
        aliases: [{ name: '随笔', locale: 'zh-CN', kind: 'alias' }],
      },
      {
        name: 'Guide',
        aliases: [
          { name: '指南', locale: 'zh-CN', kind: 'display' },
          { name: '手册', locale: 'zh-CN', kind: 'alias' },
        ],
      },
    ],
  })
  const resolver = createTagResolver(metas)
  assert.equal(resolver.displayName('Notes', 'zh-CN'), '随笔')
  assert.equal(resolver.displayName('Notes', 'zh'), '随笔')
  assert.equal(resolver.displayName('Notes', 'en'), 'Notes')
  assert.equal(resolver.displayName('Guide', 'zh-CN'), '指南', 'a dedicated display name wins over a search alias')
  assert.equal(resolver.canonical('随笔'), 'Notes')
  assert.equal(resolver.canonical('手册'), 'Guide')
  assert.equal(resolver.canonicalize(['随笔', 'notes', 'Notes'])[0], 'Notes')
})
