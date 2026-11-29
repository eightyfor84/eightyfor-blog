/**
 * Chronicle Shared — collection slugs and plugin routes tests (node:test)
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignCollectionSlugs, slugifyCollectionName } from '../../shared/src/collections.ts'
import { RESERVED_PLUGIN_ROUTES, claimPluginRoute } from '../../shared/src/pluginRoutes.ts'

test('collection slugs come from the explicit slug or the name', () => {
  const entries = assignCollectionSlugs({
    collections: [
      { name: 'Guide', slug: 'guide' },
      { name: 'My Notes' },
      { name: '我的合集' },
    ],
  })
  assert.deepEqual(entries.map((entry) => entry.slug), ['guide', 'my-notes', '我的合集'])
  assert.equal(entries[1].name, 'My Notes')
  assert.equal(slugifyCollectionName('  Hello, World!  '), 'hello-world')
})

test('duplicate collection slugs get numeric suffixes', () => {
  const entries = assignCollectionSlugs([
    { name: 'Guide' },
    { name: 'Guide' },
    { name: 'Guide', slug: 'guide' },
  ])
  assert.deepEqual(entries.map((entry) => entry.slug), ['guide', 'guide-2', 'guide-3'])
})

test('invalid collections input yields no entries', () => {
  assert.deepEqual(assignCollectionSlugs(null), [])
  assert.deepEqual(assignCollectionSlugs({}), [])
  assert.deepEqual(assignCollectionSlugs('nope'), [])
})

test('plugin routes claim exactly once', () => {
  const claimed = new Map()
  claimPluginRoute('collection', 'magazine', claimed)
  assert.equal(claimed.get('collection'), 'magazine')

  assert.throws(
    () => claimPluginRoute('collection', 'magazine-plus', claimed),
    /duplicate page route "collection"/,
  )
})

test('reserved core routes cannot be claimed', () => {
  for (const route of RESERVED_PLUGIN_ROUTES) {
    assert.throws(
      () => claimPluginRoute(route, 'rogue', new Map()),
      /core route/,
      `reserved route: ${route}`,
    )
  }
})

test('invalid route segments are rejected', () => {
  for (const route of ['', 'Two Words', '/slash', 'UPPER', 'a_b', '-dash']) {
    assert.throws(() => claimPluginRoute(route, 'rogue', new Map()), /invalid page route/, route)
  }
  claimPluginRoute('search', 'search', new Map())
})
