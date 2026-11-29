/**
 * Chronicle Shared — translation helpers tests (node:test)
 *
 * Translation files are siblings (`index.<lang>.md` / `<id>.<lang>.md`); the
 * hash in a translation's frontmatter is compared against the source body to
 * flag stale translations.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  POST_LOCALES,
  hashTranslationSource,
  normalizePostLocale,
  parseTranslationFilename,
  stripPostFrontmatter,
  translationFilename,
} from '../../shared/src/translations.ts'

test('locale aliases normalise to the supported post locales', () => {
  assert.deepEqual(POST_LOCALES, ['en', 'zh-CN'])
  assert.equal(normalizePostLocale('en'), 'en')
  assert.equal(normalizePostLocale('en-US'), 'en')
  assert.equal(normalizePostLocale('EN'), 'en')
  assert.equal(normalizePostLocale('zh'), 'zh-CN')
  assert.equal(normalizePostLocale('zh-Hans'), 'zh-CN')
  assert.equal(normalizePostLocale('zh-CN'), 'zh-CN')
  assert.equal(normalizePostLocale('fr'), null)
  assert.equal(normalizePostLocale(''), null)
  assert.equal(normalizePostLocale(null), null)
})

test('translation file names follow the post shape', () => {
  assert.equal(translationFilename('folder', 'hello', 'en'), 'index.en.md')
  assert.equal(translationFilename('folder', 'hello', 'zh-CN'), 'index.zh-CN.md')
  assert.equal(translationFilename('flat', 'hello', 'en'), 'hello.en.md')
  assert.equal(translationFilename('flat', 'hello', 'zh-CN'), 'hello.zh-CN.md')
})

test('translation file names parse back to their locale', () => {
  assert.equal(parseTranslationFilename('index.en.md', 'folder', 'hello'), 'en')
  assert.equal(parseTranslationFilename('index.zh-CN.md', 'folder', 'hello'), 'zh-CN')
  assert.equal(parseTranslationFilename('index.md', 'folder', 'hello'), null)
  assert.equal(parseTranslationFilename('index.fr.md', 'folder', 'hello'), null)
  assert.equal(parseTranslationFilename('cover.png', 'folder', 'hello'), null)

  assert.equal(parseTranslationFilename('hello.en.md', 'flat', 'hello'), 'en')
  assert.equal(parseTranslationFilename('hello.zh-CN.md', 'flat', 'hello'), 'zh-CN')
  assert.equal(parseTranslationFilename('hello.md', 'flat', 'hello'), null)
  assert.equal(parseTranslationFilename('other.en.md', 'flat', 'hello'), null)
})

test('the source hash ignores frontmatter and line-ending changes', () => {
  const a = hashTranslationSource('---\ntitle: One\n---\n\nBody text.\n')
  const b = hashTranslationSource('---\ntitle: Two\nother: x\n---\n\nBody text.')
  assert.equal(a, b)
  assert.equal(a.length, 8)
  assert.match(a, /^[0-9a-f]{8}$/)

  assert.equal(
    hashTranslationSource('Body\r\ntext.'),
    hashTranslationSource('Body\ntext.'),
  )
  assert.notEqual(a, hashTranslationSource('Body text changed.'))
})

test('stripPostFrontmatter keeps the body', () => {
  assert.equal(stripPostFrontmatter('---\ntitle: T\n---\n\nBody'), '\nBody')
  assert.equal(stripPostFrontmatter('No frontmatter'), 'No frontmatter')
})
