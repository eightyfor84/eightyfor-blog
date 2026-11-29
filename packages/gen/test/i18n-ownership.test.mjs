import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../template-astro/src/', import.meta.url))
const read = (relative) => JSON.parse(fs.readFileSync(`${root}${relative}`, 'utf8'))
const valueAt = (data, key) => key.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), data)

// These belong to optional plugins; keeping them in the core dictionaries makes
// plugin copy survive after the plugin is disabled and turns core i18n into a
// god object. The plugin bundles own them instead.
const pluginOnlyKeys = [
  'nav.collection',
  'nav.friends',
  'nav.search',
  'home.collectionList',
  'home.quickSearch',
  'home.tagCloud',
  'home.viewAllTags',
  'tag.featured',
  'home.collectionMeta',
  'home.collectionsEntry',
  'home.collectionsEntryDescription',
  'home.friendsEntry',
  'home.friendsEntryDescription',
]

test('core locale files do not own plugin UI strings', () => {
  for (const locale of ['en', 'zh-CN']) {
    const core = read(`locales/${locale}.json`)
    for (const key of pluginOnlyKeys) {
      assert.equal(valueAt(core, key), undefined, `${locale} core must not define ${key}`)
    }
  }
})

test('plugin locale bundles define their moved strings', () => {
  const expectations = {
    'plugins/magazine/locales': ['home.collectionList', 'nav.collection'],
    'plugins/friends/locales': ['nav.friends'],
    'plugins/search/locales': ['nav.search', 'home.quickSearch', 'home.tagCloud', 'home.viewAllTags', 'tag.featured'],
  }
  for (const [dir, keys] of Object.entries(expectations)) {
    for (const locale of ['en', 'zh-CN']) {
      const bundle = read(`${dir}/${locale}.json`)
      for (const key of keys) {
        assert.equal(typeof valueAt(bundle, key), 'string', `${dir}/${locale}.json must define ${key}`)
      }
    }
  }
})
