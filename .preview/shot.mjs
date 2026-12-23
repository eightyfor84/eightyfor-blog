import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const outDir = path.resolve('.preview')
const url = process.env.SHOT_URL || 'http://127.0.0.1:4399/'
const only = process.argv[2] || ''

const shots = [
  { name: 'desktop-dark', width: 1440, height: 900, dpr: 1, scheme: 'dark', mobile: false },
  { name: 'desktop-light', width: 1440, height: 900, dpr: 1, scheme: 'light', mobile: false },
  { name: 'mobile-dark', width: 390, height: 844, dpr: 2, scheme: 'dark', mobile: true },
  { name: 'mobile-light', width: 390, height: 844, dpr: 2, scheme: 'light', mobile: true },
  { name: 'laptop-dark', width: 1280, height: 720, dpr: 1, scheme: 'dark', mobile: false },
  { name: 'wide-dark', width: 1920, height: 1080, dpr: 1, scheme: 'dark', mobile: false },
  { name: 'landscape-dark', width: 844, height: 390, dpr: 2, scheme: 'dark', mobile: true },
  { name: 'small-desktop-dark', width: 1024, height: 768, dpr: 1, scheme: 'dark', mobile: false },
  { name: 'tablet-dark', width: 768, height: 1024, dpr: 1, scheme: 'dark', mobile: false },
  { name: 'tiny-dark', width: 360, height: 740, dpr: 2, scheme: 'dark', mobile: true },
  { name: 'small-landscape-dark', width: 720, height: 360, dpr: 2, scheme: 'dark', mobile: true },
  { name: 'narrow-dark', width: 320, height: 640, dpr: 2, scheme: 'dark', mobile: true },
  { name: 'landscape-light', width: 844, height: 390, dpr: 2, scheme: 'light', mobile: true },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function capture({ name, width, height, dpr, scheme, mobile }) {
  const debugPort = 9300 + Math.floor(Math.random() * 400)
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-chrome-'))
  const browser = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' })

  try {
    for (let i = 0; ; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/version`)
        if (res.ok) break
      } catch { /* not up yet */ }
      if (i > 100) throw new Error('chrome did not start')
      await sleep(150)
    }

    const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?url=about:blank`, { method: 'PUT' })).json()
    const ws = await new Promise((resolve, reject) => {
      const socket = new WebSocket(target.webSocketDebuggerUrl)
      socket.onopen = () => resolve(socket)
      socket.onerror = reject
    })

    let id = 0
    const pending = new Map()
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data)
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message)
        pending.delete(message.id)
      }
    }
    const send = (method, params = {}) => new Promise((resolve) => {
      const messageId = ++id
      pending.set(messageId, resolve)
      ws.send(JSON.stringify({ id: messageId, method, params }))
    })

    await send('Page.enable')
    await send('Runtime.enable')
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile })
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: scheme }],
    })
    await send('Page.navigate', { url })
    await sleep(2600)

    const scroll = Number(process.env.SHOT_SCROLL || 0)
    if (scroll) {
      await send('Runtime.evaluate', { expression: `document.querySelector('.main-content')?.scrollTo(0, ${scroll}); window.scrollTo(0, ${scroll});` })
      await sleep(900)
    }
    if (process.env.SHOT_CSS) {
      await send('Runtime.evaluate', { expression: `(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(process.env.SHOT_CSS)}; document.head.appendChild(s); })()` })
      await sleep(500)
    }

    const metrics = await send('Runtime.evaluate', {
      expression: `JSON.stringify({
        width: window.innerWidth,
        height: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        theme: document.documentElement.getAttribute('data-theme'),
        lang: document.documentElement.getAttribute('lang'),
        cover: document.querySelector('.fr-cover') ? 'fr' : document.querySelector('.gm-cover') ? 'gm' : 'none',
        heroH: document.querySelector('.home-cover-deck')?.getBoundingClientRect().height,
        overflow: [...document.querySelectorAll('.fr-cover *')].filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1) && !el.closest('[aria-hidden="true"]');
        }).slice(0, 8).map(el => (el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) + ':' + Math.round(el.getBoundingClientRect().right))
      })`,
      returnByValue: true,
    })
    console.log(name, metrics.result.result.value)

    const shot = await send('Page.captureScreenshot', { format: 'png' })
    const out = path.join(outDir, `${name}${process.env.SHOT_SUFFIX || ''}.png`)
    fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
    ws.close()
  } finally {
    browser.kill()
    await sleep(300)
    try { fs.rmSync(profile, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

for (const s of shots) {
  if (only && !s.name.includes(only)) continue
  await capture(s)
}
