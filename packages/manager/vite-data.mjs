// Minimal data layer middleware for Vite dev server.
// Serves /data/ and /.chronicle/ static files + CRUD for /api/* routes.
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, unlinkSync, statSync, readdirSync, copyFileSync, renameSync, symlinkSync, cpSync } from 'node:fs'
import { execSync, spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

let previewServer = null
import { join, extname, basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import { extractBodySummary } from '../shared/src/utils/summary.ts'
import { parseBuildPhaseProgress } from '../shared/src/buildProgress.ts'
import { installPackage, listInstalledPlugins, listLanguagePacks } from '../gen/src/packages/index.mjs'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const repoRoot = resolve(__dirname, '..', '..')

// One app-update run at a time. The command is configurable so a dev instance
// can be exercised without touching the real repository.
const updateRun = {
  running: false,
  progress: 0,
  stage: '',
  exitCode: null,
  startedAt: 0,
  output: [],
}

/**
 * Start one update run. Shared by the stable (`npm run update`) and dev-build
 * (`npm run update:force-latest`) routes so both go through the same pipeline.
 */
// The updater prints one "-> <phase>" line per stage. Mapping those to
// percentages beats the old "+6 per output line" guess, which reached 90 % in
// the first second and then sat there for the whole merge.
const UPDATE_PHASES = [
  ['Checking connectivity', 6],
  ['upstream commit', 18],
  ['Backing up local', 30],
  ['Merging upstream', 55],
  ['Restoring local data', 72],
  ['Checking data version', 86],
  ['Update complete', 96],
]
function progressFromOutput(text, current) {
  for (const [needle, pct] of UPDATE_PHASES) {
    if (text.includes(needle)) return Math.max(current, pct)
  }
  return Math.min(90, current + 2)
}

function startUpdateRun(command) {
  if (updateRun.running) return { started: false, ...updateRun }
  Object.assign(updateRun, { running: true, progress: 3, stage: 'starting', exitCode: null, startedAt: Date.now(), output: [] })
  console.log('[update] starting:', command)
  try {
    const child = spawn(command, { cwd: repoRoot, shell: true, env: process.env })
    const push = (line) => {
      const text = String(line).trim()
      if (!text) return
      updateRun.output.push(text)
      if (updateRun.output.length > 200) updateRun.output.shift()
      updateRun.stage = text.slice(0, 160)
      updateRun.progress = progressFromOutput(text, updateRun.progress)
      console.log('[update]', text)
    }
    child.stdout?.on('data', (chunk) => String(chunk).split(/\r?\n/).forEach(push))
    child.stderr?.on('data', (chunk) => String(chunk).split(/\r?\n/).forEach(push))
    child.on('exit', (code) => {
      updateRun.running = false
      updateRun.exitCode = code
      updateRun.progress = 100
      updateRun.stage = code === 0 ? 'done' : 'failed'
      console.log('[update] finished with code', code)
    })
    return { started: true }
  } catch (error) {
    updateRun.running = false
    updateRun.exitCode = -1
    updateRun.stage = String(error?.message || error)
    console.error('[update] failed to start:', updateRun.stage)
    return { started: false, error: updateRun.stage }
  }
}
const dataDir = process.env.CHRONICLE_DATA_DIR
  ? resolve(process.env.CHRONICLE_DATA_DIR)
  : join(repoRoot, 'data')

// Lazy-load the CJS ffmpeg module at request time. Statically importing a .cjs
// that `require()`s node builtins breaks Vite's config bundler ("Dynamic require
// of ... is not supported"), so load it via createRequire instead.
const requireCjs = createRequire(import.meta.url)
const loadVideoConverter = () => requireCjs(join(__dirname, 'electron', 'video-convert.cjs'))

// ── Responsive preview variants (CMS Background Studio) ──
// The template's build pipeline only writes variants after a build; the live
// studio preview needs the same compressed candidates while editing. Resolve
// sharp lazily from the workspace root and synthesize only legal, non-upscaled
// tiers on demand. This mirrors the Astro dev middleware's no-upscale guard.
const PREVIEW_WIDTHS = [160, 360, 720, 1440]
const previewVariantCache = new Map()
let _previewSharp = null
let _previewSharpLoaded = false
function loadPreviewSharp() {
  if (!_previewSharpLoaded) {
    _previewSharpLoaded = true
    try { _previewSharp = createRequire(join(repoRoot, 'package.json'))('sharp') }
    catch (error) { console.warn('[vite-data] sharp unavailable for preview variants:', error?.message || error) }
  }
  return _previewSharp
}
function resolvePreviewMediaPath(srcLike) {
  let value = String(srcLike || '').split(/[?#]/)[0]
  try { value = decodeURIComponent(value) } catch {}
  if (/^https?:\/\//i.test(value) || value.startsWith('data:') || value.startsWith('blob:')) return null
  if (value.startsWith('asset://')) value = '/data/assets/' + value.slice('asset://'.length)
  if (!value.startsWith('/')) value = '/' + value
  if (value.startsWith('/data/')) return join(repoRoot, value.slice(1))
  if (value.startsWith('/assets/')) return join(repoRoot, 'data', value.slice(1))
  return null
}

// ── Post Index Builder ───────────────────────────────────────
// Canonical implementation lives in packages/gen/src/builder/indexer.mjs.
// We inline a copy here as a reliable fallback for the Vite dev server,
// and attempt to import the canonical version at startup.
// Both produce identical output (posts + collection assignments in one pass).

/** Parse simple YAML frontmatter from markdown text */
// Use the canonical indexer from gen — the single source of truth for
// index.json generation (gen/src/builder/indexer.mjs).
import { buildPostIndexFile, normalizePostIndex, postIndexById } from '../shared/src/postIndex.ts'

/**
 * Index compat layer: indexVersion 2 is `{ indexVersion, posts: [...] }`, the
 * 3.x file was an object keyed by id. The dev server keeps an id→entry view and
 * always writes the versioned shape.
 */
function readIndexMap() {
  const idxFile = join(dataDir, 'posts', 'index.json')
  if (!existsSync(idxFile)) return {}
  try {
    return postIndexById(normalizePostIndex(JSON.parse(readFileSync(idxFile, 'utf-8'))))
  } catch { return {} }
}

function writeIndexMap(map) {
  const idxFile = join(dataDir, 'posts', 'index.json')
  ensureDir(join(dataDir, 'posts'))
  const entries = Object.entries(map).map(([id, entry]) => ({ ...entry, id }))
  writeFileSync(idxFile, JSON.stringify(buildPostIndexFile(entries), null, 2) + '\n')
}

let rebuildPostIndex
try {
  const mod = await import('../gen/src/builder/indexer.mjs')
  rebuildPostIndex = mod.rebuildPostIndex
} catch (e) {
  console.error('[vite-data] Failed to load canonical indexer from gen package:', e.message)
  process.exit(1)
}

// Build index.json on CMS startup so posts/collections are current
// before any UI request arrives.
try {
  const startupCount = rebuildPostIndex(dataDir)
  console.log('[vite-data] Startup index built:', startupCount, 'posts')
} catch (e) {
  console.warn('[vite-data] Startup index build failed:', e.message)
}

// ── Build & Preview helpers ───────────────────────────────────

const codeDir = join(repoRoot, 'packages', 'template-astro')
const distDir = join(codeDir, 'dist')

// Ports never to force-kill — system services, databases, other dev tools.
const PORT_BLACKLIST = new Set([22, 80, 443, 3000, 3306, 5173, 5432, 6379, 8080, 8443, 9090])

// One shared build pipeline for the whole manager. The flag is set while the real
// generator process runs (and through preview-start for /api/build/preview), so
// every UI can disable its build buttons from actual server state.
let buildState = { running: false, startedAt: 0, mode: '', progress: null }
async function withBuildLock(mode, work) {
  if (buildState.running) {
    const busy = new Error('A build is already in progress')
    busy.code = 'BUILD_IN_PROGRESS'
    throw busy
  }
  buildState.running = true
  buildState.startedAt = Date.now()
  buildState.mode = mode
  buildState.progress = { current: 0, total: 3, label: 'starting' }
  try {
    return await work()
  } finally {
    buildState.running = false
    buildState.startedAt = 0
    buildState.mode = ''
    buildState.progress = null
  }
}


/** Run the language-aware generator build in template-astro. Throws on failure. */
async function runAstroBuild() {
  const dataSrc = dataDir
  const genCli = join(repoRoot, 'packages', 'gen', 'bin', 'cli.mjs')
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      genCli,
      'build',
      '--dataDir', dataSrc,
      '--codeDir', codeDir,
      '--targetDir', distDir,
      '--granularity', 'full',
    ], {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, CHRONICLE_DATA_DIR: dataSrc, DATA_SOURCE: 'local' },
    })
    let stdout = ''
    let stderr = ''
    let pendingOut = ''
    let pendingErr = ''
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      if (error) {
        console.error('[vite-data] generator build stderr:', stderr)
        reject(error)
      } else {
        if (stdout) console.log('[vite-data] generator build stdout:', stdout.slice(0, 500))
        resolve()
      }
    }
    const consume = (chunk, stream) => {
      const text = String(chunk)
      if (stream === 'stdout') stdout += text
      else stderr += text
      let pending = stream === 'stdout' ? pendingOut + text : pendingErr + text
      const lines = pending.split(/\r?\n/)
      pending = lines.pop() || ''
      if (stream === 'stdout') pendingOut = pending
      else pendingErr = pending
      for (const line of lines) {
        const progress = parseBuildPhaseProgress(line)
        if (!progress) continue
        buildState.progress = progress
        console.log(`[vite-data] build phase ${progress.current}/${progress.total}: ${progress.label}`)
      }
    }
    child.stdout?.on('data', (chunk) => consume(chunk, 'stdout'))
    child.stderr?.on('data', (chunk) => consume(chunk, 'stderr'))
    child.on('error', finish)
    child.on('close', (code) => {
      for (const pending of [pendingOut, pendingErr]) {
        const progress = parseBuildPhaseProgress(pending)
        if (progress) buildState.progress = progress
      }
      if (code === 0) finish()
      else {
        const error = new Error(`generator build exited with code ${code ?? 'unknown'}`)
        error.stderr = stderr
        finish(error)
      }
    })
    const timeout = setTimeout(() => {
      try { child.kill() } catch (_) {}
      finish(new Error('generator build timed out'))
    }, 600000)
  })
  console.log('[vite-data] generator build OK')
}

/** Stop the preview server, waiting for it to fully release the port. */
async function stopPreviewServer() {
  if (!previewServer) return
  await new Promise((resolve) => {
    previewServer.close(() => {
      console.log('[vite-data] preview server closed')
      resolve()
    })
    // Force-close idle keep-alive connections so .close() doesn't hang
    previewServer.closeAllConnections?.()
  })
  previewServer = null
}

/**
 * Start the preview server on the configured port.
 * If the port is in use, forcefully free it and retry.
 */
/** Read the configured preview port from workspace.json (fallback 4321). */
function configuredPreviewPort() {
  let port = 4321
  try {
    const ws = JSON.parse(readFileSync(join(repoRoot, '.chronicle', 'workspace.json'), 'utf-8'))
    if (ws.previewPort) port = ws.previewPort
  } catch {}
  return port
}

/** Check only whether something is listening on 127.0.0.1:port. */
function isPortListening(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    import('node:net').then(({ connect }) => {
      const socket = connect({ host, port })
      let done = false
      const finish = (value) => {
        if (done) return
        done = true
        socket.destroy()
        resolve(value)
      }
      socket.setTimeout(800, () => finish(false))
      socket.once('connect', () => finish(true))
      socket.once('error', () => finish(false))
    }).catch(() => resolve(false))
  })
}

/** GET a small HTML page from the local preview port. */
function readPreviewHttp(port, pathname, host = '127.0.0.1') {
  return new Promise((resolve) => {
    import('node:http').then(({ get }) => {
      const request = get({
        host,
        port,
        path: pathname,
        timeout: 1200,
        headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'Chronicle-Preview-Probe' },
      }, (response) => {
        let body = ''
        response.setEncoding('utf8')
        response.on('data', (chunk) => { if (body.length < 200000) body += chunk })
        response.on('end', () => resolve({
          reachable: true,
          statusCode: response.statusCode || 0,
          headers: response.headers,
          body: body.slice(0, 200000),
        }))
        response.on('error', () => resolve({ reachable: false }))
      })
      request.on('timeout', () => { request.destroy(); resolve({ reachable: false }) })
      request.on('error', () => resolve({ reachable: false }))
    }).catch(() => resolve({ reachable: false }))
  })
}

function looksLikeChronicle(body) {
  if (!body) return false
  if (body.includes('__CHRONICLE_SETTINGS__')) return true
  if (/<meta\b[^>]*name\s*=\s*["']generator["'][^>]*content\s*=\s*["']Chronicle\b/i.test(body)) return true
  return body.includes('data-site-base=') && body.includes('data-language-mode=') && body.includes('data-perf-default=')
}

function metaRefreshPath(body) {
  if (!body) return null
  const tag = body.match(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/i)?.[0]
  if (!tag) return null
  const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1]
  return content?.match(/\burl\s*=\s*([^;\s"']+)/i)?.[1] || null
}

function localPreviewPath(target, port) {
  if (!target) return null
  try {
    const url = new URL(target, 'http://127.0.0.1:' + port + '/')
    if (url.protocol !== 'http:' || url.port !== String(port) || !['127.0.0.1', 'localhost'].includes(url.hostname)) return null
    return url.pathname + url.search
  } catch { return null }
}

/**
 * Preview readiness requires both: the port is listening AND the HTTP service
 * identifies itself as a Chronicle build. A random service/port occupant must
 * not light the Dashboard action or be opened as if it were a preview.
 */
async function probePreviewInstance(port) {
  const listening = await isPortListening(port)
  if (!listening) return { listening: false, valid: false, reason: 'not-listening' }
  let pathname = '/'
  for (let hop = 0; hop < 2; hop++) {
    const response = await readPreviewHttp(port, pathname)
    if (!response.reachable) return { listening: true, valid: false, reason: 'not-http' }
    const header = String(response.headers['x-chronicle-preview'] || '')
    if (response.statusCode >= 200 && response.statusCode < 400 && header.includes('chronicle')) {
      return { listening: true, valid: true, reason: 'chronicle' }
    }
    if (response.statusCode === 200 && looksLikeChronicle(response.body)) {
      return { listening: true, valid: true, reason: 'chronicle' }
    }
    const next = response.statusCode >= 300 && response.statusCode < 400
      ? response.headers.location
      : metaRefreshPath(response.body)
    const localPath = localPreviewPath(next, port)
    if (localPath && hop === 0) { pathname = localPath; continue }
    return { listening: true, valid: false, reason: response.statusCode === 200 ? 'not-chronicle' : 'http-' + response.statusCode }
  }
  return { listening: true, valid: false, reason: 'not-chronicle' }
}

// Status polling is advisory. Share one in-flight probe and reuse its result
// briefly so repeated requests never pile up sockets or hold the event loop.
const previewProbeCache = new Map()
const galleryProbeCache = new Map()
function cachedProbe(cache, key, ttl, loader) {
  const hit = cache.get(key)
  if (hit?.pending) return hit.pending
  if (hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.value)
  const entry = { at: hit?.at || 0, value: hit?.value || null, pending: null }
  entry.pending = loader()
    .then((value) => {
      entry.at = Date.now()
      entry.value = value
      entry.pending = null
      return value
    })
    .catch((error) => {
      entry.pending = null
      throw error
    })
  cache.set(key, entry)
  return entry.pending
}

const GALLERY_DEV_PORT = Number(process.env.CHRONICLE_GALLERY_PORT) || 8322
let galleryProcess = null
let galleryStarting = false
let galleryStartPromise = null
let galleryLog = ''

const galleryDelay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function probeGalleryInstance(port = GALLERY_DEV_PORT) {
  // Astro dev may bind only IPv6 localhost (::1) on Windows, while explicit
  // preview servers bind IPv4. Probe both loopback families.
  let listening = false
  for (const host of ['127.0.0.1', '::1']) {
    if (!(await isPortListening(port, host))) continue
    listening = true
    const response = await readPreviewHttp(port, '/__gallery', host)
    if (!response.reachable) continue
    const valid = response.statusCode === 200
      && typeof response.body === 'string'
      && response.body.includes('gallery-page')
      && response.body.includes('gallery-toolbar')
    if (valid) return { listening: true, valid: true, reason: 'gallery' }
    if (response.statusCode !== 200) return { listening: true, valid: false, reason: 'http-' + response.statusCode }
  }
  return { listening, valid: false, reason: listening ? 'not-gallery' : 'not-listening' }
}

async function stopGalleryProcess(child) {
  if (!child || child.exitCode !== null) return
  await new Promise((resolve) => {
    let done = false
    const finish = () => { if (done) return; done = true; resolve() }
    child.once('exit', finish)
    try {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 })
      } else {
        try { process.kill(-child.pid, 'SIGTERM') } catch { try { child.kill('SIGTERM') } catch {} }
      }
    } catch {}
    setTimeout(finish, 5000)
  })
}

async function stopGalleryServer() {
  const child = galleryProcess
  if (child && child.exitCode === null) await stopGalleryProcess(child)
  if (galleryProcess === child) galleryProcess = null
  galleryStarting = false
  for (let i = 0; i < 20; i++) {
    const probe = await probeGalleryInstance()
    if (!probe.listening) break
    await galleryDelay(150)
  }
}

async function startGalleryServer() {
  if (galleryStartPromise) return galleryStartPromise
  galleryStartPromise = (async () => {
    const existing = await probeGalleryInstance()
    if (existing.valid) return { url: `http://localhost:${GALLERY_DEV_PORT}/__gallery` }
    if (existing.listening) throw new Error(`Port ${GALLERY_DEV_PORT} is in use by a non-Gallery service`)
    galleryStarting = true
    galleryLog = ''
    let child = null
    try {
      child = spawn(process.execPath, [
        join(repoRoot, 'scripts', 'gallery-dev.mjs'),
        '--no-open',
        '--port', String(GALLERY_DEV_PORT),
      ], {
        cwd: repoRoot,
        env: {
          ...process.env,
          CHRONICLE_DATA_DIR: dataDir,
          CHRONICLE_GALLERY: '1',
          GALLERY_NO_OPEN: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: process.platform !== 'win32',
      })
      galleryProcess = child
      const capture = (chunk) => { galleryLog = (galleryLog + String(chunk)).slice(-4000) }
      child.stdout?.on('data', capture)
      child.stderr?.on('data', capture)
      let spawnError = null
      child.on('error', (error) => { spawnError = error })
      child.on('exit', (code) => {
        if (galleryProcess === child) galleryProcess = null
        galleryLog = (galleryLog + `\n[gallery] exited ${code}\n`).slice(-4000)
      })
      const deadline = Date.now() + 60000
      while (Date.now() < deadline) {
        if (spawnError) throw spawnError
        if (child.exitCode !== null) throw new Error('Gallery server exited before it was ready: ' + galleryLog.slice(-500))
        const probe = await probeGalleryInstance()
        if (probe.valid) return { url: `http://localhost:${GALLERY_DEV_PORT}/__gallery` }
        await galleryDelay(350)
      }
      throw new Error('Gallery server did not start within 60 seconds')
    } catch (error) {
      if (child && child.exitCode === null) await stopGalleryProcess(child)
      if (galleryProcess === child) galleryProcess = null
      throw error
    } finally {
      galleryStarting = false
      galleryStartPromise = null
    }
  })()
  return galleryStartPromise
}

async function startPreviewServer() {
  // Wait for previous server to fully release the port
  await stopPreviewServer()

  const port = configuredPreviewPort()

  const { createServer } = await import('node:http')
  const mimes = {
    '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
  }

  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      let url = decodeURIComponent((req.url || '').split('?')[0])
      if (url === '/') url = '/index.html'
      let fp = join(distDir, url)
      if (existsSync(fp) && statSync(fp).isDirectory()) fp = join(fp, 'index.html')
      if (!existsSync(fp) || !statSync(fp).isFile()) fp = join(distDir, 'index.html')
      res.setHeader('X-Chronicle-Preview', 'chronicle')
      res.setHeader('Content-Type', mimes[extname(fp)] || 'application/octet-stream')
      try { res.end(readFileSync(fp)) } catch { res.statusCode = 404; res.end('Not found') }
    })

    server.once('error', (e) => {
      if (e.code === 'EADDRINUSE') {
        if (PORT_BLACKLIST.has(port)) {
          reject(new Error(`Port ${port} is in use by another program. Please choose a different port.`))
          return
        }
        // Force-free the port by killing whatever is holding it
        try {
          execSync(`fuser -k ${port}/tcp 2>/dev/null || true`, { timeout: 3000 })
          console.log('[vite-data] killed process holding port', port)
        } catch { /* fuser may not be available */ }
        // Retry after a short delay
        setTimeout(() => {
          server.once('error', (err) => reject(err))
          server.listen(port, () => {
            server.unref()
            previewServer = server
            console.log('[vite-data] preview server at', `http://localhost:${port}`)
            resolve(`http://localhost:${port}`)
          })
        }, 300)
      } else {
        reject(e)
      }
    })

    server.listen(port, () => {
      server.unref()
      previewServer = server
      console.log('[vite-data] preview server at', `http://localhost:${port}`)
      resolve(`http://localhost:${port}`)
    })
  })
}

function json(res, data, status = 200) { res.statusCode = status; res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)) }
const ok = (res, d) => json(res, d, 200)
const notFound = (res, m = 'Not found') => json(res, { error: m }, 404)
function ensureDir(dir) { if (!existsSync(dir)) mkdirSync(dir, { recursive: true }) }

const IMG_EXTS = new Set(['.jpg','.jpeg','.png','.webp','.avif','.gif','.svg','.ico'])
const VID_EXTS = new Set(['.mp4','.webm','.mov','.avi','.mkv'])
const SND_EXTS = new Set(['.mp3','.wav','.ogg','.flac','.aac'])
const DOC_EXTS = new Set(['.md','.html','.txt','.pdf','.doc','.docx','.ppt','.pptx','.xls','.xlsx','.csv'])
const CFG_EXTS = new Set(['.yml','.yaml','.json'])

const LABELS = { images:'Images', videos:'Videos', audio:'Audio', documents:'Documents', config:'Config', other:'Other' }

function scanDirSize(root, dirPath) {
  let total = 0
  const categories = { images: 0, videos: 0, audio: 0, documents: 0, config: 0, other: 0 }
  if (!existsSync(dirPath)) return { total, categories }
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const sub = scanDirSize(root, join(dirPath, entry.name))
      total += sub.total
      for (const k of Object.keys(categories)) categories[k] += sub.categories[k]
    } else if (entry.isFile()) {
      const s = statSync(join(dirPath, entry.name)).size; total += s
      const ext = extname(entry.name).toLowerCase()
      if (IMG_EXTS.has(ext)) categories.images += s
      else if (VID_EXTS.has(ext)) categories.videos += s
      else if (SND_EXTS.has(ext)) categories.audio += s
      else if (DOC_EXTS.has(ext)) categories.documents += s
      else if (CFG_EXTS.has(ext)) categories.config += s
      else categories.other += s
    }
  }
  return { total, categories, labels: LABELS }
}
function readBody(req) { return new Promise(r => { const c = []; req.on('data', b => c.push(b)); req.on('end', () => { try { r(JSON.parse(Buffer.concat(c).toString())) } catch { r(null) } }) }) }

// ── Upstream version resolution & CMS restart ────────────────
// The update card used to ask api.github.com from the browser. Behind a shared
// proxy that endpoint answers 403 (60 req/h per egress IP), so the check failed
// exactly when a proxy was on. Resolve the tag here with `git ls-remote` — the
// same source `npm run update` uses — and fall back to the proxy git itself
// picks up from http.proxy, mirroring scripts/update-app.sh.
const UPSTREAM_REPO_URL = 'https://github.com/vanvanhasnophi/chronicle.git'
const STABLE_TAG_RE = /^v?(\d+)\.(\d+)\.(\d+)$/
const latestTagCache = { at: 0, version: '', source: '', error: '' }
let latestTagInFlight = null

/** Spawn a command without blocking the Vite event loop; stdout/stderr stay async. */
function runProcess(command, args, { timeout = 20000, env = process.env } = {}) {
  return new Promise((resolve) => {
    let child
    let timer
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(result)
    }
    try {
      child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    } catch (error) {
      resolve({ status: null, stdout: '', stderr: '', error: String(error?.message || error) })
      return
    }
    child.stdout?.on('data', (chunk) => {
      stdout = (stdout + String(chunk)).slice(-1024 * 1024)
    })
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + String(chunk)).slice(-1024 * 1024)
    })
    child.on('error', (error) => {
      finish({ status: null, stdout, stderr: stderr || String(error?.message || error), error: String(error?.message || error) })
    })
    child.on('close', (status) => finish({ status, stdout, stderr }))
    timer = setTimeout(() => {
      try { child.kill() } catch { /* already exited */ }
      finish({ status: null, stdout, stderr: `${stderr}\ntimed out after ${timeout}ms`.trim(), error: 'timeout' })
    }, timeout)
  })
}

async function readGitProxy() {
  for (const key of ['http.proxy', 'https.proxy']) {
    try {
      const result = await runProcess('git', ['config', '--get', key], { timeout: 5000 })
      const value = String(result.stdout || '').trim()
      if (value) return value
    } catch { /* unset */ }
  }
  return process.env.HTTPS_PROXY || process.env.HTTP_PROXY || ''
}

async function lsRemoteTags(proxy) {
  const config = proxy
    ? ['-c', `http.proxy=${proxy}`, '-c', `https.proxy=${proxy}`]
    : ['-c', 'http.proxy=', '-c', 'https.proxy=']
  return runProcess('git', [...config, 'ls-remote', '--tags', '--refs', UPSTREAM_REPO_URL], {
    timeout: 20000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  })
}

async function resolveLatestTag({ force = false } = {}) {
  if (!force && latestTagCache.at && Date.now() - latestTagCache.at < 10 * 60 * 1000) return latestTagCache
  if (latestTagInFlight) return latestTagInFlight
  latestTagInFlight = (async () => {
    try {
      const attempts = []
      let out = await lsRemoteTags('')
      attempts.push(`direct: ${(out.stderr || '').trim() || `exit ${out.status}`}`)
      if (out.status !== 0) {
        const proxy = await readGitProxy()
        if (proxy) {
          out = await lsRemoteTags(proxy)
          attempts.push(`proxy ${proxy}: ${(out.stderr || '').trim() || `exit ${out.status}`}`)
        }
      }
      const tags = String(out.stdout || '')
        .split(/\r?\n/)
        .map((line) => line.split('refs/tags/')[1]?.trim())
        .filter((tag) => tag && STABLE_TAG_RE.test(tag))
        .map((tag) => tag.replace(/^v/, ''))
      if (out.status !== 0 || !tags.length) {
        Object.assign(latestTagCache, { at: Date.now(), version: '', source: '', error: attempts.join(' | ') || 'no stable tag' })
        return latestTagCache
      }
      tags.sort((a, b) => {
        const pa = a.split('.').map(Number)
        const pb = b.split('.').map(Number)
        for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pa[i] - pb[i]
        return 0
      })
      Object.assign(latestTagCache, { at: Date.now(), version: tags[tags.length - 1], source: 'git ls-remote', error: '' })
      return latestTagCache
    } catch (error) {
      Object.assign(latestTagCache, { at: Date.now(), version: '', source: '', error: String(error?.message || error) })
      return latestTagCache
    } finally {
      latestTagInFlight = null
    }
  })()
  return latestTagInFlight
}

export default function chronicleData() {
  let viteServer = null
  return {
    name: 'chronicle-data',
    configureServer(server) {
      viteServer = server
      server.middlewares.use(async (req, res, next) => {
        const method = req.method || 'GET'
        const url = new URL(req.url || '', 'http://localhost')
        const urlPath = url.pathname

        try {
          // ── GET static files from /data/ and /.chronicle/ ──
          if (method === 'GET') {
            // On-demand responsive preview variant: /data/.../<name>-<w>w.<fmt>
            const previewMatch = /^(\/data\/.+)-(\d+)w\.(webp|avif)$/.exec(urlPath)
            if (previewMatch) {
              const width = Number(previewMatch[2])
              if (!PREVIEW_WIDTHS.includes(width)) return notFound(res, 'Unsupported preview width')
              let basePath = previewMatch[1]
              try { basePath = decodeURIComponent(basePath) } catch {}
              basePath = basePath.replace(/^\/+/, '')
              let sourceAbs = ''
              for (const ext of ['.jpg', '.jpeg', '.png']) {
                const candidate = join(repoRoot, `${basePath}${ext}`)
                if (existsSync(candidate)) { sourceAbs = candidate; break }
              }
              if (!sourceAbs) return notFound(res, 'Preview source not found')
              const previewSharp = loadPreviewSharp()
              if (!previewSharp) return notFound(res, 'Preview encoder unavailable')
              const format = previewMatch[3]
              try {
                const meta = await previewSharp(sourceAbs).metadata()
                if (!Number(meta.width) || width > Number(meta.width)) return notFound(res, 'Preview width would upscale the source')
                const cacheKey = `${sourceAbs}|${statSync(sourceAbs).mtimeMs}|${width}|${format}`
                let buffer = previewVariantCache.get(cacheKey)
                if (!buffer) {
                  const pipeline = previewSharp(sourceAbs).resize({ width })
                  buffer = format === 'avif'
                    ? await pipeline.avif({ quality: 50, effort: 4 }).toBuffer()
                    : await pipeline.webp({ quality: 72, effort: 4 }).toBuffer()
                  previewVariantCache.set(cacheKey, buffer)
                }
                res.setHeader('Content-Type', format === 'avif' ? 'image/avif' : 'image/webp')
                res.setHeader('Cache-Control', 'no-cache')
                res.end(buffer)
                return
              } catch (error) {
                return notFound(res, 'Preview variant failed')
              }
            }
            // Intrinsic dimensions for preview candidate planning.
            if (urlPath === '/api/image-meta') {
              const srcParam = url.searchParams.get('src') || ''
              const abs = resolvePreviewMediaPath(srcParam)
              if (!abs) return json(res, { width: 0, height: 0 }, 404)
              const previewSharp = loadPreviewSharp()
              if (!previewSharp) return json(res, { width: 0, height: 0 }, 404)
              try {
                const meta = await previewSharp(abs).metadata()
                return ok(res, { width: Number(meta.width) || 0, height: Number(meta.height) || 0 })
              } catch {
                return json(res, { width: 0, height: 0 }, 404)
              }
            }
            let served = false
            for (const prefix of ['/data/', '/.chronicle/']) {
              if (urlPath.startsWith(prefix)) {
                const fp = join(repoRoot, decodeURIComponent(urlPath))
                if (existsSync(fp) && statSync(fp).isFile()) {
                  const types = { '.json':'application/json','.yml':'text/yaml','.yaml':'text/yaml','.md':'text/markdown','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.css':'text/css' }
                  res.setHeader('Content-Type', types[extname(fp)] || 'application/octet-stream')
                  res.end(readFileSync(fp))
                  served = true; break
                }
              }
            }
            if (served) return
            // If path is under /data/ or /.chronicle/ but file doesn't exist → 404
            // (prevents Vite SPA fallback from returning index.html for missing assets)
            if (urlPath.startsWith('/data/') || urlPath.startsWith('/.chronicle/')) {
              return notFound(res, 'File not found')
            }
          }

          // ── POST /api/settings ──────────────────────────
          // Sole purpose: verbatim file writes. The renderer always serializes
          // first (YAML.stringify / JSON.stringify in dataAccess) and sends
          // { _rawPath, _rawContent }. The old flat-merge / wsKeys-whitelist
          // branches were removed — they rebuilt site.yml from regex lines
          // (destroying nested YAML blocks) and leaked unknown workspace keys
          // into site.yml.
          // Package downloads (language packs and plugins).
          const templateCodeDir = join(repoRoot, 'packages', 'template-astro')
          if (method === 'GET' && urlPath === '/api/language-packs') {
            try {
              return ok(res, listLanguagePacks(templateCodeDir))
            } catch (e) {
              return json(res, { error: e?.message || String(e) }, 500)
            }
          }
          if (method === 'GET' && urlPath === '/api/installed-plugins') {
            try {
              return ok(res, listInstalledPlugins(templateCodeDir))
            } catch (e) {
              return json(res, { error: e?.message || String(e) }, 500)
            }
          }
          if (method === 'POST' && urlPath === '/api/packages/install') {
            const body = await readBody(req)
            if (!body?.spec) {
              return json(res, { ok: false, error: 'A package name is required.', errorCode: 'invalid-spec' }, 400)
            }
            try {
              const result = await installPackage({
                spec: String(body.spec),
                kind: body.kind === 'plugin' || body.kind === 'language' ? body.kind : undefined,
                registry: body.registry ? String(body.registry) : undefined,
                codeDir: templateCodeDir,
                allowLocal: false,
              })
              return ok(res, result)
            } catch (e) {
              return json(res, { ok: false, error: e?.message || String(e), errorCode: e?.code || 'install-failed' }, 400)
            }
          }

          if (method === 'POST' && urlPath === '/api/settings') {
            const body = await readBody(req)
            if (!body) return notFound(res)

            // Generic file write via _rawPath (used by writeText / writeJson / writeYaml)
            if (body._rawPath && body._rawContent !== undefined) {
              const absPath = join(repoRoot, String(body._rawPath).replace(/^\/+/, ''))
              // Safety: keep writes inside the repo (same guard as DELETE /api/files)
              if (!absPath.startsWith(repoRoot)) return notFound(res, 'Invalid path')
              ensureDir(dirname(absPath))
              writeFileSync(absPath, body._rawContent, 'utf-8')
              console.log('[vite-data] _rawPath written:', body._rawPath)
              return ok(res, { success: true })
            }

            return notFound(res, 'Missing _rawPath')
          }

          // (POST /api/collections|friends|profile removed — dataAccess.browserWrite
          //  routes those through the generic /api/settings _rawPath branch.)

          // ── POST /api/post (save) ───────────────────────
          if (method === 'POST' && urlPath === '/api/post') {
            const body = await readBody(req)
            console.log('[vite-data] POST /api/post body keys:', body ? Object.keys(body) : 'null')
            console.log('[vite-data] body:', JSON.stringify({ ...body, content: body?.content ? (body.content.slice(0, 150) + '...') : undefined }, null, 2))

            // Direct index.json write
            if (body?._index) {
              console.log('[vite-data] → _index branch: writing index.json')
              ensureDir(join(dataDir, 'posts'))
              const idxPath = join(dataDir, 'posts', 'index.json')
              writeFileSync(idxPath, JSON.stringify(body._index, null, 2) + '\n')
              console.log('[vite-data] _index written OK to', idxPath)
              return ok(res, { success: true })
            }
            // Content-only write (from dataAccess.writeText) — write .md file only, index by saveIndex
            if (!body.id && body.slug && body.content) {
              console.log('[vite-data] → content-only write: slug=', body.slug)
              const postDir = join(dataDir, 'posts', body.slug); ensureDir(postDir)
              const mdPath = join(postDir, 'index.md')
              writeFileSync(mdPath, body.content, 'utf-8')
              console.log('[vite-data] index.md written OK to', mdPath)
              const tm = body.content.match(/^title:\s*(.+)$/m)
              maybeAutoGitCommit(tm?.[1]?.trim(), body.slug)
              return ok(res, { slug: body.slug })
            }

            // Full save: write content + update index in one call
            if (!body?.id && !body?.slug) {
              console.error('[vite-data] FULL SAVE REJECTED: Missing id or slug. body:', JSON.stringify(body))
              return notFound(res, 'Missing id or slug')
            }
            if (!body?.content) {
              console.error('[vite-data] FULL SAVE REJECTED: Missing content. body keys:', Object.keys(body))
              return notFound(res, 'Missing content')
            }

            console.log('[vite-data] → full-save branch: id=', body.id, 'slug=', body.slug)
            const idx = readIndexMap()
            console.log('[vite-data] index.json has', Object.keys(idx).length, 'entries')
            let id = body.id, slug = body.slug
            if (!slug && id) slug = idx[id]?.slug
            if (!slug) { const tm = body.content.match(/^title:\s*(.+)$/m); slug = (tm?.[1]?.trim() || 'untitled').toLowerCase().replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) }
            if (!id) { id = crypto.randomUUID(); for (const [eid, e] of Object.entries(idx)) { if (e.slug === slug) { id = eid; break } } }
            console.log('[vite-data] resolved: id=', id, 'slug=', slug)
            if (idx[id]) { const e = idx[id]; e.slug = slug; e.status = body.status ?? 'draft'; const dm = body.content.match(/^date:\s*(.+)$/m); if (dm) e.date = dm[1].trim(); const tm = body.content.match(/^title:\s*(.+)$/m); if (tm) e.title = tm[1].trim() }
            else { idx[id] = { slug, title: body.content.match(/^title:\s*(.+)$/m)?.[1]?.trim() || 'untitled', date: new Date().toISOString(), tags: [], status: body.status ?? 'draft' } }
            const postDir = join(dataDir, 'posts', slug); ensureDir(postDir)
            const mdPath = join(postDir, 'index.md')
            writeFileSync(mdPath, body.content, 'utf-8')
            console.log('[vite-data] index.md written to', mdPath, 'size:', Buffer.byteLength(body.content, 'utf-8'))
            writeIndexMap(idx)
            console.log('[vite-data] index.json written in version 2 shape')
            console.log('[vite-data] full-save DONE: id=', id, 'slug=', slug, 'status=', idx[id].status)
            maybeAutoGitCommit(idx[id]?.title, slug)
            return ok(res, { id, slug, status: idx[id].status })
          }

          // ── PUT /api/post (rename title / slug) ──────────
          if (method === 'PUT' && urlPath === '/api/post') {
            const body = await readBody(req)
            if (!body?.id) return notFound(res, 'Missing id')
            const oldSlug = body.id
            const newTitle = body.title?.trim()
            const newSlug = body.slug?.trim()

            const idx = readIndexMap()
            const entry = idx[oldSlug]
            if (!entry) return notFound(res, `Post not found: ${oldSlug}`)

            // Update title in .md frontmatter
            if (newTitle && newTitle !== entry.title) {
              const mdPath = join(dataDir, 'posts', oldSlug, 'index.md')
              if (existsSync(mdPath)) {
                let content = readFileSync(mdPath, 'utf-8')
                content = content.replace(/^title:\s*.+$/m, `title: ${newTitle}`)
                writeFileSync(mdPath, content, 'utf-8')
              }
              entry.title = newTitle
            }

            // Rename slug → move directory + update index key
            if (newSlug && newSlug !== oldSlug) {
              const oldDir = join(dataDir, 'posts', oldSlug)
              const newDir = join(dataDir, 'posts', newSlug)
              if (existsSync(oldDir)) {
                if (existsSync(newDir)) return notFound(res, `Slug already exists: ${newSlug}`)
                renameSync(oldDir, newDir)
              }
              idx[newSlug] = entry
              delete idx[oldSlug]
            }

            writeIndexMap(idx)
            console.log('[vite-data] RENAMED post:', oldSlug, '→', newSlug || oldSlug)
            return ok(res, { id: newSlug || oldSlug, title: entry.title })
          }

          // ── DELETE /api/post?id=xxx ─────────────────────
          if (method === 'DELETE' && urlPath === '/api/post') {
            const q = new URL(req.url || '', 'http://localhost').searchParams; const slug = q.get('id'); if (!slug) return notFound(res, 'Missing id')
            const idx = readIndexMap()
            // slug is the directory name AND the index key
            const postDir = join(dataDir, 'posts', slug)
            if (existsSync(postDir)) rmSync(postDir, { recursive: true, force: true })
            delete idx[slug]
            writeIndexMap(idx)
            console.log('[vite-data] DELETED post:', slug)
            return json(res, null, 204)
          }

          // ── POST /api/import ────────────────────────────
          if (method === 'POST' && urlPath === '/api/import') {
            const name = decodeURIComponent(String(req.headers['x-filename'] || `upload-${Date.now()}`)); const safe = basename(name)
            const destRel = req.headers['x-dest'] ? decodeURIComponent(String(req.headers['x-dest'])) : 'data/assets'
            const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => { const dir = join(repoRoot, destRel); ensureDir(dir); writeFileSync(join(dir, safe), Buffer.concat(chunks)); ok(res, { url: `/${destRel}/${encodeURIComponent(safe)}` }) })
            return
          }

          // ── DELETE /api/plugins/:key —— 专用：删除插件源码目录（key 白名单 + 固定前缀）──
          const pluginMatch = urlPath.match(/^\/api\/plugins\/([a-z0-9][a-z0-9-]*)$/)
          if (method === 'DELETE' && pluginMatch) {
            const key = pluginMatch[1]
            const dir = join(repoRoot, 'packages', 'template-astro', 'src', 'plugins', key)
            // 安全：确认在 repoRoot 且前缀正确（key 已正则白名单）
            if (!dir.startsWith(repoRoot)) return notFound(res, 'Invalid path')
            if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
            return json(res, null, 204)
          }

          // ── DELETE /api/files?path=xxx ──────────────────
          if (method === 'DELETE' && urlPath === '/api/files') {
            const q = new URL(req.url || '', 'http://localhost').searchParams
            let fp = String(q.get('path') || '').replace(/^\/+/, '')
            if (!fp) return notFound(res, 'Missing path')
            // Resolve asset:// protocol → data/assets/
            if (fp.startsWith('asset://')) {
              fp = join('data', 'assets', fp.slice('asset://'.length))
            }
            const abs = join(repoRoot, fp)
            // Safety: ensure resolved path is within repoRoot
            if (!abs.startsWith(repoRoot)) return notFound(res, 'Invalid path')
            if (existsSync(abs)) {
              // 目录（插件源码删除等）递归删除；文件单删
              if (statSync(abs).isDirectory()) rmSync(abs, { recursive: true, force: true })
              else unlinkSync(abs)
            }
            return json(res, null, 204)
          }

          // ── GET /api/files ─────────────────────────────
          if (method === 'GET' && urlPath === '/api/files') {
            const q = new URL(req.url || '', 'http://localhost').searchParams
            const dirRel = q.get('path') || 'data/assets'
            const dirAbs = join(repoRoot, dirRel.replace(/^\/+/, ''))
            if (!dirAbs.startsWith(repoRoot)) return ok(res, [])
            if (!existsSync(dirAbs)) { ensureDir(dirAbs); return ok(res, []) }
            const entries = readdirSync(dirAbs, { withFileTypes: true })
            // Directories are reported as such: a folder like data/assets/fonts is
            // not a file, and listing it as one made the file manager preview a
            // URL that does not resolve.
            const files = entries.filter(e => (e.isFile() || e.isDirectory()) && !e.name.startsWith('.')).map(e => {
              const rel = `${dirRel.replace(/^\/+/, '')}/${encodeURIComponent(e.name)}`
              return {
                name: e.name,
                url: `/${rel}`,
                path: `/${rel}`,
                thumb: `/${rel}`,
                type: e.isDirectory() ? 'dir' : 'file',
              }
            })
            return ok(res, files)
          }

          // ── GET /api/posts ─────────────────────────────
          if (method === 'GET' && urlPath === '/api/posts') {
            return ok(res, Object.values(readIndexMap()))
          }

          // ── GET /api/post?id=xxx ───────────────────────
          if (method === 'GET' && urlPath === '/api/post') {
            const q = new URL(req.url || '', 'http://localhost').searchParams; const slug = q.get('id'); if (!slug) return notFound(res)
            const e = readIndexMap()[slug]
            if (!e) return notFound(res)
            let content = ''; try { content = readFileSync(join(dataDir, 'posts', slug, 'index.md'), 'utf-8') } catch (_) {}
            return ok(res, { id: slug, slug, content, ...e })
          }

          // ── POST /api/copy-file ────────────────────────
          if (method === 'POST' && urlPath === '/api/copy-file') {
            const body = await readBody(req)
            if (!body?.source || !body?.dest) return notFound(res, 'Missing source or dest')
            const decodePath = (value) => {
              try { return decodeURIComponent(String(value)) } catch { return String(value) }
            }
            let srcRel = decodePath(String(body.source)).replace(/^\//, '')
            // Resolve asset:// protocol → data/assets/
            if (srcRel.startsWith('asset://')) {
              srcRel = join('data', 'assets', decodePath(srcRel.slice('asset://'.length)))
            }
            const srcAbs = join(repoRoot, srcRel)
            const destRel = decodePath(String(body.dest)).replace(/^\//, '')
            const destAbs = join(repoRoot, destRel)
            if (!existsSync(srcAbs)) return notFound(res, 'Source not found')
            const destDir = dirname(destAbs)
            ensureDir(destDir)
            // Replace other images in dest dir, but never delete the source
            // before it has been copied: selecting data/avatar/avatar.png must
            // be able to rename it to data/avatar/<profile-slug>.png.
            // `replaceAll: false` (avatars) only replaces the same slug, so
            // selecting an avatar does not delete other profiles' avatars.
            const samePath = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase()
            const replaceAll = body?.replaceAll !== false
            const destStem = basename(destAbs, extname(destAbs))
            try {
              for (const e of readdirSync(destDir, { withFileTypes: true })) {
                const abs = join(destDir, e.name)
                if (!e.isFile() || !IMG_EXTS.has(extname(e.name).toLowerCase())) continue
                if (samePath(abs, srcAbs) || samePath(abs, destAbs)) continue
                if (!replaceAll && basename(e.name, extname(e.name)) !== destStem) continue
                unlinkSync(abs)
              }
            } catch (_) {}
            if (!samePath(srcAbs, destAbs)) {
              copyFileSync(srcAbs, destAbs)
              // Same-slug extension change (site.png → site.jpg), or the source
              // is the profile's current file: drop the old one. A differently
              // named source may belong to another profile — keep it.
              if (samePath(dirname(srcAbs), destDir) &&
                  (body?.removeSource === true ||
                   basename(srcAbs, extname(srcAbs)) === destStem)) {
                unlinkSync(srcAbs)
              }
            }
            return ok(res, { success: true, url: `/${destRel}` })
          }

          // ── POST /api/convert-video ────────────────────
          // Background video: run the full compress + poster pipeline (same as
          // scripts/convert-video.mjs). Falls back to plain copy on the caller.
          if (method === 'POST' && urlPath === '/api/convert-video') {
            const body = await readBody(req)
            if (!body?.source) return notFound(res, 'Missing source')
            let srcRel = String(body.source).replace(/^\//, '')
            if (srcRel.startsWith('asset://')) srcRel = join('data', 'assets', srcRel.slice('asset://'.length))
            const srcAbs = join(repoRoot, srcRel)
            if (!existsSync(srcAbs)) return notFound(res, 'Source not found')
            const targetDir = join(repoRoot, 'data', 'background')
            const { convertBackgroundVideo } = loadVideoConverter()
            const result = await convertBackgroundVideo(srcAbs, targetDir, { posterExt: body.posterExt, crf: body.crf, maxHeight: body.maxHeight, outputBase: body.outputBase })
            if (!result) return json(res, { success: false, error: 'ffmpeg unavailable or conversion failed' }, 500)
            return ok(res, { success: true, ...result })
          }

          // ── POST /api/build ────────────────────────────
          // Run astro build only — no preview server.
          // Called by publish/save triggers (useAstroBuild.ts).
          if (method === 'POST' && urlPath === '/api/build') {
            try {
              const idxCount = await withBuildLock('build', async () => {
                const count = rebuildPostIndex(dataDir)
                console.log('[vite-data] Post index rebuilt:', count, 'posts')
                await runAstroBuild()
                return count
              })
              return ok(res, { success: true, indexed: idxCount })
            } catch (e) {
              if (e?.code === 'BUILD_IN_PROGRESS') {
                return json(res, { success: false, code: e.code, building: true, error: e.message }, 409)
              }
              console.error('[vite-data] build failed:', e.message)
              return json(res, { success: false, error: e.message }, 500)
            }
          }
          // ── POST /api/preview/start ────────────────────
          // Start preview server (does NOT rebuild). Fails if port in use.
          // ── POST /api/app/update-dev ─────────────────────
// The CMS card cannot run npm from the browser. It asks the dev server to
// spawn the same updater the CLI uses, so the card and `npm run update` share
// one pipeline (`--force-latest` only for the dev-build button).
if (method === 'POST' && urlPath === '/api/app/update-dev') {
  const result = startUpdateRun(process.env.CHRONICLE_UPDATE_CMD || 'node scripts/update-app.mjs --force-latest')
  return result.error ? json(res, result, 500) : ok(res, result)
}

if (method === 'POST' && urlPath === '/api/app/update') {
  const body = await readBody(req)
  const mode = body?.mode === 'latest' ? 'latest' : 'stable'
  const command = process.env.CHRONICLE_UPDATE_CMD
    || (mode === 'latest' ? 'node scripts/update-app.mjs --force-latest' : 'node scripts/update-app.mjs')
  const result = startUpdateRun(command)
  return result.error ? json(res, result, 500) : ok(res, result)
}

if (method === 'GET' && urlPath === '/api/app/update-status') {
  return ok(res, updateRun)
}

// Latest stable tag, resolved server-side (git ls-remote). The browser never
// talks to api.github.com here, so a shared proxy IP cannot rate-limit the card.
if (method === 'GET' && urlPath === '/api/app/latest-version') {
  const info = await resolveLatestTag({ force: url.searchParams.get('force') === '1' })
  return info.version
    ? ok(res, { success: true, version: info.version, source: info.source })
    : json(res, { success: false, error: info.error || 'Could not read upstream tags' }, 502)
}

// Restart the dev server in place so a finished update is picked up without
// touching the terminal. The response is flushed first — restarting closes the
// socket the browser is waiting on.
if (method === 'POST' && urlPath === '/api/app/restart') {
  ok(res, { success: true, restarting: true })
  setTimeout(() => {
    try {
      if (!viteServer) throw new Error('vite server unavailable')
      console.log('[restart] restarting dev server')
      viteServer.restart()
    } catch (error) {
      console.error('[restart] failed:', error?.message || error)
    }
  }, 400)
  return
}
// Gallery has its own manager-owned Astro dev process on 8322. Status probes
// the listening port and validates the gallery HTML before exposing readiness.
if (method === 'GET' && urlPath === '/api/gallery/status') {
  const probe = await cachedProbe(galleryProbeCache, GALLERY_DEV_PORT, 1500, () => probeGalleryInstance())
  const running = probe.listening && probe.valid
  return ok(res, {
    success: true,
    port: GALLERY_DEV_PORT,
    listening: probe.listening,
    valid: probe.valid,
    running,
    starting: galleryStarting,
    reason: probe.reason,
    url: running ? `http://localhost:${GALLERY_DEV_PORT}/__gallery` : '',
  })
}

if (method === 'POST' && urlPath === '/api/gallery/start') {
  try {
    const result = await startGalleryServer()
    return ok(res, { success: true, url: result.url })
  } catch (e) {
    console.error('[vite-data] gallery start failed:', e.message)
    return json(res, { success: false, error: e.message }, 500)
  }
}

if (method === 'POST' && urlPath === '/api/gallery/stop') {
  await stopGalleryServer()
  return ok(res, { success: true })
}

// Preview readiness: the manager's server is listening, OR the configured
// preview port is already serving from another UI/CLI build.
if (method === 'GET' && urlPath === '/api/preview/status') {
  const port = configuredPreviewPort()
  const probe = await cachedProbe(previewProbeCache, port, 1000, () => probePreviewInstance(port))
  const running = probe.listening && probe.valid
  return ok(res, {
    success: true,
    port,
    running,
    listening: probe.listening,
    valid: probe.valid,
    reason: probe.reason,
    previewUrl: running ? `http://localhost:${port}` : '',
    building: buildState.running,
    buildStartedAt: buildState.running ? buildState.startedAt : 0,
    buildMode: buildState.running ? buildState.mode : '',
    buildProgress: buildState.running ? buildState.progress : null,
  })
}

if (method === 'POST' && urlPath === '/api/preview/start') {
            if (buildState.running) {
              return json(res, { success: false, code: 'BUILD_IN_PROGRESS', building: true, error: 'A build is already in progress' }, 409)
            }
            try {
              const previewUrl = await startPreviewServer()
              return ok(res, { success: true, previewUrl })
            } catch (e) {
              console.error('[vite-data] preview start failed:', e.message)
              return json(res, { success: false, error: e.message }, 500)
            }
          }

          // ── POST /api/preview/stop ─────────────────────
          if (method === 'POST' && urlPath === '/api/preview/stop') {
            await stopPreviewServer()
            return ok(res, { success: true })
          }

          // ── POST /api/build/preview (legacy) ────────────
          // Build then start preview. Kept for backward compatibility.
          if (method === 'POST' && urlPath === '/api/build/preview') {
            try {
              const result = await withBuildLock('preview', async () => {
                const idxCount = rebuildPostIndex(dataDir)
                console.log('[vite-data] Post index rebuilt:', idxCount, 'posts')
                await runAstroBuild()
                const previewUrl = await startPreviewServer()
                return { previewUrl, idxCount }
              })
              return ok(res, { success: true, previewUrl: result.previewUrl, indexed: result.idxCount })
            } catch (e) {
              if (e?.code === 'BUILD_IN_PROGRESS') {
                return json(res, { success: false, code: e.code, building: true, error: e.message }, 409)
              }
              console.error('[vite-data] build preview failed:', e.message)
              return json(res, { success: false, error: e.message }, 500)
            }
          }
          // ── POST /api/build/preview/stop (legacy) ───────
          if (method === 'POST' && urlPath === '/api/build/preview/stop') {
            await stopPreviewServer()
            return ok(res, { success: true })
          }


          // ── Git settings (from .chronicle/workspace.json) ─────
          function readGitSettings() {
            try {
              const ws = JSON.parse(readFileSync(join(repoRoot, '.chronicle', 'workspace.json'), 'utf-8'))
              return {
                autoCommit: ws.gitAutoCommit === true,
                autoPush: ws.gitAutoPush === true,
                commitTemplate: typeof ws.gitCommitTemplate === 'string' && ws.gitCommitTemplate.trim()
                  ? ws.gitCommitTemplate : 'Update: {title}',
              }
            } catch {
              return { autoCommit: false, autoPush: false, commitTemplate: 'Update: {title}' }
            }
          }

          function applyTemplate(tpl, { title, slug }) {
            return String(tpl)
              .replace(/\{title\}/g, title || 'changes')
              .replace(/\{slug\}/g, slug || '')
          }

          /** git add + commit (template message); push only when requested. */
          function gitAddCommitPush(message, doPush) {
            const started = Date.now()
            console.log('[git] add -A')
            execSync('git add -A', { cwd: repoRoot, timeout: 15000, encoding: 'utf-8' })
            let staged = true
            try {
              execSync('git diff --cached --quiet', { cwd: repoRoot, timeout: 5000 })
              staged = false
            } catch { /* exit 1 = staged changes exist */ }
            if (!staged) {
              console.log('[git] nothing to commit')
            } else {
              const safeMsg = String(message || 'Update: changes').replace(/"/g, '\\"')
              console.log('[git] commit -m "' + safeMsg + '"')
              execSync('git commit -m "' + safeMsg + '"', { cwd: repoRoot, timeout: 15000, encoding: 'utf-8' })
            }
            if (doPush) {
              console.log('[git] push')
              try {
                execSync('git push', { cwd: repoRoot, timeout: 120000, maxBuffer: 10 * 1024 * 1024, encoding: 'utf-8' })
              } catch (error) {
                console.error('[git] push failed:', String(error?.stderr || error?.message || error).trim())
                throw error
              }
            }
            console.log('[git] done in ' + (Date.now() - started) + 'ms')
          }

          /** Auto-commit hook after a save when gitAutoCommit is enabled. */
          function maybeAutoGitCommit(title, slug) {
            try {
              const g = readGitSettings()
              if (!g.autoCommit) return
              gitAddCommitPush(applyTemplate(g.commitTemplate, { title, slug }), g.autoPush)
              console.log('[vite-data] auto git commit OK')
            } catch (e) {
              console.warn('[vite-data] auto git commit skipped:', e.message)
            }
          }

          // ── POST /api/git/sync ─────────────────────────
          if (method === 'POST' && urlPath === '/api/git/sync') {
            try {
              // Manual full sync: commit (with workspace template) + always push.
              const g = readGitSettings()
              const message = applyTemplate(g.commitTemplate, { title: 'changes' })
              console.log('[git] template:', JSON.stringify(g.commitTemplate), '->', JSON.stringify(message))
              gitAddCommitPush(message, true)
              console.log('[vite-data] git sync OK')
              return ok(res, { success: true })
            } catch (e) {
              console.error('[vite-data] git sync failed:', e.message)
              return json(res, { success: false, error: e.message }, 500)
            }
          }

          // ── POST /api/reindex ──────────────────────────
          if (method === 'POST' && urlPath === '/api/reindex') {
            try {
              const count = rebuildPostIndex(dataDir)
              console.log('[vite-data] Post index rebuilt:', count, 'posts')
              return ok(res, { count })
            } catch (e) {
              console.error('[vite-data] Reindex failed:', e.message)
              return json(res, { error: e.message }, 500)
            }
          }

          // ── GET /api/storage ────────────────────────────
          if (method === 'GET' && urlPath === '/api/storage') {
            const result = scanDirSize(dataDir, dataDir)
            return ok(res, { total: result.total, categories: result.categories, labels: result.labels })
          }

          next()
        } catch (e) { next() }
      })
    },
  }
}
