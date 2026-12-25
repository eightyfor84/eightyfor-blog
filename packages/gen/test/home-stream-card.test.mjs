import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const template = path.resolve(here, '../../template-astro')
const read = (rel) => fs.readFileSync(path.join(template, rel), 'utf8')

test('stream-card date and title share one top row, with the date right-aligned', () => {
  const cssFiles = [
    'src/ui-runtime/aurora/styles/components/card-style-home-deck.css',
    'src/ui-runtime/aurora/styles/critical/critical-home.css',
  ]
  for (const rel of cssFiles) {
    const css = read(rel)
    const cardBlock = css.match(/\.(?:home-shell )?stream-card\s*\{([^}]*)\}/)?.[1] || ''
    assert.match(cardBlock, /grid-template-columns:\s*minmax\(0,\s*1fr\);/)
    assert.doesNotMatch(css, /fit-content\(4\.5rem\)|stream-card__date-(?:break|sep|line|compact)/)
    const topBlock = css.match(/\.(?:home-shell )?stream-card__top\s*\{([^}]*)\}/)?.[1] || ''
    assert.match(topBlock, /align-items:\s*center;/)
    assert.match(topBlock, /justify-content:\s*flex-start;/)
    const dateBlock = css.match(/\.(?:home-shell )?stream-card__date\s*\{([^}]*)\}/)?.[1] || ''
    assert.match(dateBlock, /margin-left:\s*auto;/)
    assert.match(dateBlock, /white-space:\s*nowrap;/)
    assert.match(css, /@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?stream-card__top\s*\{[^}]*flex-wrap:\s*wrap;[\s\S]*?stream-card__date\s*\{[^}]*order:\s*-1;[\s\S]*?flex:\s*0 0 100%;/)
  }

  // The featured badge sits next to the title (not pushed to the far edge)
  // with the tighter pill geometry requested for the card.
  const asyncCss = read(cssFiles[0])
  const flag = asyncCss.match(/\.home-shell \.stream-card__flag\.featured\s*\{([^}]*)\}/)?.[1] || ''
  assert.match(flag, /margin-left:\s*1rem;/)
  assert.match(flag, /padding:\s*0?\.25em 0?\.5em;/)
  assert.match(flag, /text-transform:\s*uppercase;/)
  assert.match(read(cssFiles[1]), /\.stream-card__flag\.featured\s*\{[^}]*margin-left:1rem;[^}]*padding:\.25em \.5em;[^}]*text-transform:uppercase;/)

  const card = read('src/components/home/RecentCard.astro')
  const topStart = card.indexOf('<div class="stream-card__top">')
  const topEnd = card.indexOf('</div>', topStart)
  const top = topStart >= 0 && topEnd > topStart ? card.slice(topStart, topEnd) : ''
  assert.ok(top.includes('<h4>{post.title}</h4>'))
  assert.ok(top.includes('class="stream-card__flag featured"'))
  assert.ok(top.includes('class="stream-card__date">{formatHomeDate(new Date(post.date), locale)}'))
  assert.ok(top.indexOf('stream-card__flag featured') < top.indexOf('stream-card__date'))
  assert.doesNotMatch(card, /formatHomeDateLines|stream-card__date-(?:break|sep|line|compact)/)
  assert.ok(card.indexOf('stream-card__top') < card.indexOf('stream-card__date'))
  assert.ok(card.indexOf('stream-card__date') < card.indexOf('{pickSummary(post, t)}'))
})
