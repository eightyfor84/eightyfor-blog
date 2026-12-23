import test from 'node:test'
import assert from 'node:assert/strict'
import { pruneColorModeCss } from '../../template-astro/src/utils/css/pruneColorMode.mjs'

const sample = `
:root { --bg-base: #121212; color-scheme: dark; --layout: 1; }
:root[data-theme="light"] { --bg-base: #f9f9f9; color-scheme: light; }
@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) { --bg-base: #f9f9f9; color-scheme: light; }
}
@media (prefers-color-scheme: dark) {
  .slide { --slide-bg: #1a1a2e; }
}
html[data-theme="light"] .dark-only { display: none; }
html[data-theme="dark"] .light-only { display: none; }
html:not([data-theme="dark"]) .dark-only { display: none; }
html:not([data-theme="light"]) .light-only { display: none; }
`

test('locked light removes dark selectors and promotes system light rules', () => {
  const output = pruneColorModeCss(sample, 'light')
  assert.match(output, /:root\[data-theme=["']?light["']?\]\s*\{[^}]*--bg-base:\s*#f9f9f9/s)
  assert.match(output, /:root:not\(\[data-theme=["']?dark["']?\]\)\s*\{[^}]*--bg-base:\s*#f9f9f9/s)
  assert.doesNotMatch(output, /prefers-color-scheme/)
  assert.doesNotMatch(output, /html\[data-theme=["']?dark["']?\]/)
  assert.doesNotMatch(output, /html:not\(\[data-theme=["']?light["']?\]\)/)
  assert.match(output, /html\[data-theme=["']?light["']?\] \.dark-only/)
  assert.doesNotMatch(output, /\.slide/)
  const bareRoot = output.match(/:root\s*\{([^}]*)\}/s)?.[1] || ''
  assert.match(bareRoot, /--layout:\s*1/)
  assert.doesNotMatch(bareRoot, /--bg-base/)
  assert.doesNotMatch(bareRoot, /color-scheme:\s*dark/)
})

test('locked dark keeps dark base and removes light overrides', () => {
  const output = pruneColorModeCss(sample, 'dark')
  assert.match(output, /\.slide\s*\{\s*--slide-bg:\s*#1a1a2e/s)
  assert.match(output, /html\[data-theme=["']?dark["']?\] \.light-only/)
  assert.doesNotMatch(output, /prefers-color-scheme/)
  assert.doesNotMatch(output, /html\[data-theme=["']?light["']?\]/)
  assert.doesNotMatch(output, /html:not\(\[data-theme=["']?dark["']?\]\)/)
  const bareRoot = output.match(/:root\s*\{([^}]*)\}/s)?.[1] || ''
  assert.match(bareRoot, /--bg-base:\s*#121212/)
  assert.match(bareRoot, /color-scheme:\s*dark/)
})

test('locked light strips dark color-scheme fallback without theme selectors', () => {
  const output = pruneColorModeCss(':root, html, body { color-scheme: dark; color: var(--x); }', 'light')
  assert.match(output, /color:\s*var\(--x\)/)
  assert.doesNotMatch(output, /color-scheme:\s*dark/i)
})

test('unlocked mode leaves color CSS untouched', () => {
  assert.equal(pruneColorModeCss(sample, null), sample)
})
