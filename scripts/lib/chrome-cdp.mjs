/**
 * Small dependency-free Chrome DevTools Protocol helper for developer tests.
 *
 * The repository already ships Node 24 + Chrome on the supported desktop
 * setups; this avoids adding Playwright/Puppeteer just to click a carousel or
 * collect Web Vitals. Pages are controlled over the browser's local debug
 * WebSocket, each in a temporary browser profile.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..')

export function findChrome() {
  const explicit = process.env.CHROME
  const candidates = [
    explicit,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)
  const found = candidates.find((candidate) => fs.existsSync(candidate))
  if (!found) throw new Error('Chrome/Edge was not found. Set CHROME to a browser executable for browser tests.')
  return found
}

export async function getFreePort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, host, () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function waitForDebugPort(port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (response.ok) return await response.json()
    } catch {}
    await sleep(100)
  }
  throw new Error(`Chrome debug port ${port} did not become ready`)
}

/** Connect to a CDP target and expose small Promise-based send/evaluate methods. */
export async function openCdpPage(target) {
  const ws = await new Promise((resolve, reject) => {
    const socket = new WebSocket(target.webSocketDebuggerUrl)
    socket.onopen = () => resolve(socket)
    socket.onerror = () => reject(new Error('Could not connect to Chrome target'))
  })
  let id = 0
  const pending = new Map()
  const listeners = new Map()
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) reject(new Error(`${message.error.message || 'CDP error'} (${message.error.code || ''})`))
      else resolve(message.result ?? {})
      return
    }
    const handlers = listeners.get(message.method)
    if (handlers) {
      for (const handler of handlers) {
        try { handler(message.params) } catch {}
      }
    }
  }

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const messageId = ++id
    pending.set(messageId, { resolve, reject })
    ws.send(JSON.stringify({ id: messageId, method, params }))
  })
  const on = (method, handler) => {
    const handlers = listeners.get(method) || new Set()
    handlers.add(handler)
    listeners.set(method, handlers)
    return () => {
      handlers.delete(handler)
      if (!handlers.size) listeners.delete(method)
    }
  }
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (response.exceptionDetails) {
      const detail = response.exceptionDetails.exception?.description || response.exceptionDetails.text
      throw new Error(`Page evaluation failed: ${detail}`)
    }
    return response.result?.value
  }
  return {
    ws,
    send,
    on,
    evaluate,
    async close() {
      try { ws.close() } catch {}
    },
  }
}

/**
 * Launch a disposable headless Chrome with a fresh profile and one blank page.
 * Returns a page session plus browser-level lifecycle helpers.
 */
export async function launchChrome(options = {}) {
  const chrome = options.chrome || findChrome()
  const profile = options.profile || fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-chrome-'))
  const port = options.port || await getFreePort()
  const browser = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--metrics-recording-only',
    '--hide-scrollbars',
    'about:blank',
  ], { stdio: 'ignore' })
  let closed = false

  const close = async () => {
    if (closed) return
    closed = true
    try { browser.kill() } catch {}
    await sleep(350)
    if (browser.exitCode === null) {
      try {
        if (process.platform === 'win32') {
          spawnSync('taskkill', ['/pid', String(browser.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 })
        } else {
          browser.kill('SIGKILL')
        }
      } catch {}
    }
    if (!options.profile) {
      try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
    }
  }

  try {
    const version = await waitForDebugPort(port)
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?url=about:blank`, { method: 'PUT' })).json()
    const page = await openCdpPage(target)
    return {
      chrome,
      port,
      profile,
      version,
      page,
      async newPage() {
        const next = await (await fetch(`http://127.0.0.1:${port}/json/new?url=about:blank`, { method: 'PUT' })).json()
        return openCdpPage(next)
      },
      close,
    }
  } catch (error) {
    await close()
    throw error
  }
}

export async function waitFor(evaluate, predicate, options = {}) {
  const timeout = options.timeout ?? 10000
  const interval = options.interval ?? 50
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    last = await evaluate()
    if (predicate(last)) return last
    await sleep(interval)
  }
  throw new Error(`${options.label || 'Condition'} timed out after ${timeout}ms; last value: ${JSON.stringify(last)}`)
}

export { repoRoot }
