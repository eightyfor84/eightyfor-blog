import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findScrollCounterpart, scrollRatio } from '../../manager/src/composables/editor/core/paneScrollSync.ts'

const panes = [
  { id: 'source-edit', docId: 'source', view: 'edit' },
  { id: 'source-preview', docId: 'source', view: 'preview' },
  { id: 'en-edit', docId: 'en', view: 'edit' },
]

test('scroll sync finds the counterpart of the same document only', () => {
  assert.equal(findScrollCounterpart(panes, 'source-edit')?.id, 'source-preview')
  assert.equal(findScrollCounterpart(panes, 'source-preview')?.id, 'source-edit')
})

test('scroll sync silently returns when no counterpart exists', () => {
  assert.equal(findScrollCounterpart(panes, 'en-edit'), null)
  assert.equal(findScrollCounterpart(panes, 'missing'), null)
})

test('scroll ratio is clamped', () => {
  assert.equal(scrollRatio({ scrollTop: 50, scrollHeight: 200, clientHeight: 100 }), 0.5)
  assert.equal(scrollRatio({ scrollTop: -20, scrollHeight: 200, clientHeight: 100 }), 0)
  assert.equal(scrollRatio({ scrollTop: 300, scrollHeight: 200, clientHeight: 100 }), 1)
  assert.equal(scrollRatio({ scrollTop: 10, scrollHeight: 100, clientHeight: 100 }), 0)
})
