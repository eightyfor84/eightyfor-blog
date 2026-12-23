#!/usr/bin/env node
/**
 * Chronicle — critical CSS gate.
 *
 * Checks that the inlined critical CSS is complete enough for component CSS to
 * be deferred. For every page type it renders twice: once with all
 * `/_astro/*.css` requests blocked (the "critical only" state a visitor sees
 * before the async bundles land) and once with everything loaded. Any element
 * that is inside the first viewport in the critical state and whose own box
 * changes afterwards is a missing critical rule — that is what produces CLS
 * when `DEFER_COMPONENT_CSS` is enabled.
 *
 * Usage:
 *   node scripts/check-critical.mjs --base http://127.0.0.1:4321
 *   node scripts/check-critical.mjs --base ... --pages /en/,/en/blogs/
 *
 * Exit code 1 when the above-the-fold set is not stable.
 */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const argv = process.argv.slice(2)
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`)
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback
}

const BASE = arg('base', process.env.CRITICAL_BASE || 'http://127.0.0.1:4321')
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const VIEWPORT = { width: 1440, height: Number(arg('height', 900)) }
const PAGES = (arg('pages', '/en/,/en/blogs/,/en/post/welcome-to-chronicle/,/en/collection/,/en/friends/')).split(',')
const DEBUG_PORT = Number(arg('port', 9711))

// Box-affecting properties only. Paint-only properties (color, shadow, radius)
// may arrive with the async bundles without moving anything.
const PROPS = [
  'display', 'position', 'width', 'height', 'min-width', 'min-height',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'font-size', 'line-height', 'letter-spacing', 'font-weight',
  'grid-template-columns', 'grid-template-rows', 'column-gap', 'row-gap',
  'flex-direction', 'flex-wrap', 'align-items', 'justify-content',
  'border-top-width', 'border-bottom-width', 'border-left-width', 'border-right-width',
]

const CAPTURE = `(() => {
  const path = (el) => {
    const parts = []; let n = el;
    while (n && n.nodeType === 1 && n !== document.documentElement) {
      const parent = n.parentElement;
      parts.unshift(n.tagName + ':' + (parent ? [...parent.children].indexOf(n) : 0));
      n = parent;
    }
    return parts.join('>');
  };
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const cls = el.className && el.className.baseVal !== undefined ? el.className.baseVal : (el.className || '');
    const o = { k: path(el), cls: String(cls).slice(0, 60), y: Math.round(r.top), h: Math.round(r.height) };
    for (const p of ${JSON.stringify(PROPS)}) o[p] = cs.getPropertyValue(p);
    out.push(o);
  }
  return JSON.stringify(out);
})()`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function withBrowser(fn) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-critical-'))
  const browser = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
    '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: 'ignore' })

  let ws
  try {
    let target
    for (let i = 0; ; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?url=about:blank`, { method: 'PUT' })).json()
        target = list
        break
      } catch {
        if (i > 200) throw new Error('Chrome did not start (set CHROME=/path/to/chrome)')
        await sleep(100)
      }
    }
    ws = await new Promise((res, rej) => {
      const s = new WebSocket(target.webSocketDebuggerUrl)
      s.onopen = () => res(s)
      s.onerror = rej
    })
    let id = 0
    const pending = new Map()
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
    }
    const send = (method, params = {}) => new Promise((res) => {
      const mid = ++id
      pending.set(mid, (m) => res(m.result ?? {}))
      ws.send(JSON.stringify({ id: mid, method, params }))
    })
    await send('Page.enable')
    await send('Runtime.enable')
    await send('Network.enable')
    await send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false })
    await fn(send)
  } finally {
    try { ws?.close() } catch {}
    browser.kill()
    await sleep(200)
    try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
  }
}

async function capture(send, url, blockCss) {
  await send('Network.setCacheDisabled', { cacheDisabled: true })
  await send('Network.clearBrowserCache')
  await send('Network.setBlockedURLs', { urls: blockCss ? ['*_astro/*.css*'] : [] })
  await send('Page.navigate', { url })
  await sleep(blockCss ? 2500 : 4500)
  const r = await send('Runtime.evaluate', { expression: CAPTURE, returnByValue: true })
  return JSON.parse(r.result.value)
}

let failures = 0
let checked = 0
await withBrowser(async (send) => {
  for (const page of PAGES) {
    const url = `${BASE.replace(/\/$/, '')}${page}`
    const critical = await capture(send, url, true)
    const full = await capture(send, url, false)
    const byKey = new Map(full.map((e) => [e.k, e]))
    const above = critical.filter((e) => e.y < VIEWPORT.height && e.y + e.h > 0)
    const bad = []
    for (const a of above) {
      const b = byKey.get(a.k)
      if (!b) continue
      const changed = PROPS.filter((p) => a[p] !== b[p])
      if (changed.length) bad.push({ cls: a.cls || '(no class)', changed })
    }
    const groups = new Map()
    for (const x of bad) {
      const key = x.cls.split(' ').slice(0, 2).join(' ') || '(none)'
      const set = groups.get(key) || new Set()
      x.changed.forEach((p) => set.add(p))
      groups.set(key, set)
    }
    console.log(`\n${page}  above-fold ${above.length}, unstable ${bad.length}, groups ${groups.size}`)
    for (const [k, v] of [...groups.entries()].slice(0, 10)) console.log(`  ✗ ${k.padEnd(34)} ${[...v].join(', ')}`)
    failures += bad.length
    checked++
  }
})

console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'}: ${failures} above-the-fold element(s) change box when deferred CSS lands (${checked} page(s) checked)`)
process.exit(failures === 0 ? 0 : 1)
