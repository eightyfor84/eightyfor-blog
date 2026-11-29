/**
 * Chronicle Shared — post index format tests (node:test)
 *
 * `data/posts/index.json` is indexVersion 2: `{ indexVersion, posts: [...] }`.
 * The 3.x shape was an object keyed by id, and both must read back the same
 * entries — the CMS, the build and client search all go through this module.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  POST_INDEX_VERSION,
  buildPostIndexFile,
  normalizePostIndex,
  postIndexById,
  primaryCollection,
  localizedPostFields,
  localizePostIndexEntry,
} from '../../shared/src/postIndex.ts'

test('normalizes the versioned wrapper', () => {
  const entries = normalizePostIndex({
    indexVersion: 2,
    posts: [
      { id: 'alpha', title: 'Alpha' },
      { id: 'beta', title: 'Beta' },
    ],
  })
  assert.deepEqual(entries.map((entry) => entry.id), ['alpha', 'beta'])
})

test('normalizes the legacy object keyed by id', () => {
  const entries = normalizePostIndex({
    alpha: { title: 'Alpha', status: 'published' },
    beta: { title: 'Beta' },
  })
  assert.equal(entries.length, 2)
  assert.equal(entries[0].id, 'alpha')
  assert.equal(entries[0].title, 'Alpha')
  assert.equal(entries[1].id, 'beta')
})

test('normalizes a bare array and drops entries without an id', () => {
  const entries = normalizePostIndex([
    { id: 'alpha', title: 'Alpha' },
    { title: 'No id' },
  ])
  assert.deepEqual(entries.map((entry) => entry.id), ['alpha'])
})

test('garbage in means no entries out', () => {
  for (const value of [null, undefined, 42, 'text', {}, []]) {
    assert.deepEqual(normalizePostIndex(value), [])
  }
})

test('writes the versioned wrapper', () => {
  const file = buildPostIndexFile([{ id: 'alpha' }])
  assert.equal(file.indexVersion, POST_INDEX_VERSION)
  assert.deepEqual(file.posts, [{ id: 'alpha' }])
})

test('postIndexById keys entries by id', () => {
  const map = postIndexById([
    { id: 'alpha', title: 'Alpha' },
    { id: 'beta', title: 'Beta' },
  ])
  assert.deepEqual(Object.keys(map).sort(), ['alpha', 'beta'])
  assert.equal(map.alpha.title, 'Alpha')
})

test('primaryCollection prefers the primary membership, else the first', () => {
  const entry = (collections) => ({ extensions: { collections } })
  assert.equal(
    primaryCollection(entry([
      { name: 'Other', path: 'Other' },
      { name: 'Guide', path: 'Guide', primary: true },
    ]))?.name,
    'Guide',
  )
  assert.equal(
    primaryCollection(entry([
      { name: 'Other', path: 'Other' },
      { name: 'Guide', path: 'Guide' },
    ]))?.name,
    'Other',
  )
  assert.equal(primaryCollection(entry([])), undefined)
  assert.equal(primaryCollection({ extensions: {} }), undefined)
  assert.equal(primaryCollection(null), undefined)
})

test('localizes display fields per locale', () => {
  const entry = {
    id: 'alpha',
    title: 'Alpha',
    summary: 'Source summary',
    tags: ['guide'],
    translationTitles: { 'zh-CN': '阿尔法' },
    translationSummaries: { 'zh-CN': '中文摘要' },
    translationTags: { 'zh-CN': ['指南'] },
  }
  assert.deepEqual(localizedPostFields(entry, 'zh-CN'), {
    title: '阿尔法',
    summary: '中文摘要',
    tags: ['指南'],
  })
  assert.deepEqual(localizedPostFields(entry, 'en'), {})
  assert.equal(localizePostIndexEntry(entry, 'zh-CN').title, '阿尔法')
  assert.equal(localizePostIndexEntry(entry, 'en').title, 'Alpha')
})
