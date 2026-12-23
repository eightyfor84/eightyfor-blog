#!/usr/bin/env node
/**
 * Chronicle performance gate: production build wall time + real-browser Web
 * Vitals (including CLS), optionally compared with a git baseline.
 *
 * Examples:
 *   npm run test:performance
 *   npm run test:performance -- --baseline HEAD --build-runs 3 --runtime-runs 2
 *   npm run test:performance -- --json reports/performance/latest.json --html reports/performance/latest.html
 *
 * Baseline builds happen in a temporary detached git worktree with the current
 * dependency directories linked in. The repository data is copied to a
 * scratch fixture, so neither the benchmark nor its baseline edits project
 * content. Everything is cleaned up unless --keep is passed.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { launchChrome, sleep, findChrome, repoRoot } from './lib/chrome-cdp.mjs'
import { startStaticPreview } from './lib/static-preview.mjs'
import { renderPerformanceHtml } from './lib/performance-report.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '..')
const argv = process.argv.slice(2)
const hasArg = (name) => argv.includes(`--${name}`)
const arg = (name, fallback) => {
  const index = argv.indexOf(`--${name}`)
  return index !== -1 && argv[index + 1] && !argv[index + 1].startsWith('--') ? argv[index + 1] : fallback
}
const clampRuns = (value, fallback) => {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.min(10, Math.floor(n)) : fallback
}

const options = {
  json: arg('json', null),
  html: arg('html', null),
  baseline: arg('baseline', process.env.PERF_BASELINE || null),
  data: path.resolve(repo, arg('data', 'demo')),
  only: arg('only', 'all'),
  buildRuns: clampRuns(arg('build-runs', '2'), 2),
  runtimeRuns: clampRuns(arg('runtime-runs', '1'), 1),
  settleMs: Number(arg('settle-ms', '1800')) || 1800,
  keep: hasArg('keep'),
  noWarmup: hasArg('no-warmup'),
  throttle: arg('throttle', 'slow4g'),
  profiles: arg('profiles', 'desktop,mobile').split(',').map((s) => s.trim()).filter(Boolean),
  pages: arg('pages', '/zh/,/en/,/blogs/,/en/post/welcome-to-chronicle/,/en/post/markdown-showcase/,/en/post/cover-and-carousel/,/collection/,/friends/').split(',').map((s) => s.trim()).filter(Boolean),
}
if (!['all', 'build', 'runtime'].includes(options.only)) throw new Error(`Unknown --only: ${options.only}`)

const PROFILES = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false, label: 'desktop 1440x900' },
  mobile: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true, label: 'mobile 390x844' },
}
for (const name of options.profiles) if (!PROFILES[name]) throw new Error(`Unknown runtime profile: ${name}`)

const log = (...parts) => console.log('[performance]', ...parts)
const round = (value, digits = 2) => Number(Number(value).toFixed(digits))
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  if (!sorted.length) return null
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
const pct = (current, base) => base === null || base === undefined || base === 0 ? null : round(((current - base) / base) * 100, 2)

function gitInfo(ref = null) {
  const read = (args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' }).stdout?.trim() || ''
  return {
    ref: ref || 'HEAD',
    commit: read(['rev-parse', '--short', ref || 'HEAD']),
    fullCommit: read(['rev-parse', ref || 'HEAD']),
    subject: read(['log', '-1', '--pretty=%s', ref || 'HEAD']),
    branch: read(['branch', '--show-current']) || 'detached',
    dirty: Boolean(read(['status', '--porcelain'])),
  }
}

const totals = { files: 0, bytes: 0, htmlBytes: 0, cssBytes: 0, jsBytes: 0, imageBytes: 0 }
function measureDirectory(dir) {
  const result = { files: 0, bytes: 0, htmlFiles: 0, htmlBytes: 0, cssBytes: 0, jsBytes: 0, imageBytes: 0 }
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        visit(full)
        continue
      }
      const size = fs.statSync(full).size
      result.files += 1
      result.bytes += size
      const ext = path.extname(entry.name).toLowerCase()
      if (ext === '.html') { result.htmlFiles += 1; result.htmlBytes += size }
      else if (ext === '.css') result.cssBytes += size
      else if (ext === '.js' || ext === '.mjs') result.jsBytes += size
      else if (['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg'].includes(ext)) result.imageBytes += size
    }
  }
  visit(dir)
  return result
}

function prepareFixture(root) {
  if (!fs.existsSync(options.data)) throw new Error(`Performance data directory not found: ${options.data}`)
  const dataDir = path.join(root, 'fixture-data')
  fs.cpSync(options.data, dataDir, { recursive: true })
  return dataDir
}

function linkJunctions(base, origin) {
  const created = []
  const candidates = [path.join(origin, 'node_modules')]
  const packageRoot = path.join(origin, 'packages')
  if (fs.existsSync(packageRoot)) {
    for (const pkg of fs.readdirSync(packageRoot)) candidates.push(path.join(packageRoot, pkg, 'node_modules'))
  }
  for (const source of candidates) {
    if (!fs.existsSync(source)) continue
    const relative = path.relative(origin, source)
    const destination = path.join(base, relative)
    if (!fs.existsSync(destination)) {
      fs.mkdirSync(path.dirname(destination), { recursive: true })
      fs.symlinkSync(source, destination, process.platform === 'win32' ? 'junction' : 'dir')
      created.push(destination)
    }
  }
  return created
}

function cleanupLinks(links) {
  for (const link of links) {
    try {
      if (process.platform === 'win32') fs.rmdirSync(link)
      else fs.unlinkSync(link)
    } catch {}
  }
}

function prepareBaseline(root, ref) {
  const base = path.join(root, 'baseline-code')
  const added = spawnSync('git', ['worktree', 'add', '--detach', base, ref], { cwd: repo, encoding: 'utf8' })
  if (added.status !== 0) throw new Error(`Could not create baseline worktree for ${ref}: ${added.stderr || added.stdout}`)
  const links = linkJunctions(base, repo)
  return {
    name: 'baseline',
    ref,
    git: gitInfo(ref),
    rootDir: base,
    cli: path.join(base, 'packages', 'gen', 'bin', 'cli.mjs'),
    codeDir: path.join(base, 'packages', 'template-astro'),
    targetDir: path.join(root, 'dist-baseline'),
    links,
    cleanup() {
      cleanupLinks(links)
      spawnSync('git', ['worktree', 'remove', '--force', base], { cwd: repo, stdio: 'ignore' })
    },
  }
}

function runBuild(variant, dataDir) {
  fs.rmSync(variant.targetDir, { recursive: true, force: true })
  const started = performance.now()
  const result = spawnSync(process.execPath, [
    variant.cli, 'build',
    '--dataDir', dataDir,
    '--codeDir', variant.codeDir,
    '--targetDir', variant.targetDir,
  ], {
    cwd: variant.rootDir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  })
  const durationMs = performance.now() - started
  const output = `${result.stdout || ''}\n${result.stderr || ''}`
  if (result.status !== 0) throw new Error(`${variant.name} build failed (exit ${result.status}):\n${output.slice(-4000)}`)
  const pages = Number(output.match(/(\d+)\s+page\(s\)\s+built/i)?.[1]) || null
  return { durationMs, pages, status: result.status }
}

async function benchmarkBuilds(variants, dataDir) {
  const results = new Map()
  for (const variant of variants) {
    results.set(variant.name, { runsMs: [], pages: null })
  }
  if (!options.noWarmup) {
    for (const variant of variants) {
      log('build warmup', variant.name)
      const warm = runBuild(variant, dataDir)
      results.get(variant.name).pages = warm.pages
    }
  }
  for (let index = 0; index < options.buildRuns; index++) {
    const order = index % 2 ? [...variants].reverse() : variants
    for (const variant of order) {
      const run = runBuild(variant, dataDir)
      const entry = results.get(variant.name)
      entry.runsMs.push(round(run.durationMs, 1))
      entry.pages = run.pages || entry.pages
      log(`build ${variant.name} ${index + 1}/${options.buildRuns}: ${round(run.durationMs / 1000, 2)}s`)
    }
  }
  for (const variant of variants) {
    const entry = results.get(variant.name)
    entry.runsMs = entry.runsMs.map(Number)
    entry.medianMs = round(median(entry.runsMs), 1)
    entry.meanMs = round(mean(entry.runsMs), 1)
    entry.minMs = round(Math.min(...entry.runsMs), 1)
    entry.maxMs = round(Math.max(...entry.runsMs), 1)
    entry.msPerPage = entry.pages ? round(entry.medianMs / entry.pages, 2) : null
    entry.stats = fs.existsSync(variant.targetDir) ? measureDirectory(variant.targetDir) : null
  }
  return Object.fromEntries(results)
}

const VIEWPORT = (name) => PROFILES[name]
const THROTTLES = {
  slow4g: {
    label: 'Slow 4G + 4x CPU slowdown',
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
    cpu: 4,
  },
  none: {
    label: 'unthrottled localhost',
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
    cpu: 1,
  },
}
const throttle = THROTTLES[options.throttle]
if (!throttle) throw new Error(`Unknown --throttle: ${options.throttle}`)

const VITALS_SCRIPT = `
(() => {
  const store = { clsEntries: [], lcp: null, longTasks: [], shifts: [] };
  window.__chroniclePerf = store;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          store.clsEntries.push({ value: entry.value, startTime: entry.startTime });
          store.shifts.push({
            value: Math.round(entry.value * 1000000) / 1000000,
            startTime: Math.round(entry.startTime),
            sources: (entry.sources || []).slice(0, 4).map((source) => ({
              node: source.node ? source.node.nodeName : '',
              id: source.node && source.node.id ? String(source.node.id).slice(0, 80) : '',
              className: source.node && typeof source.node.className === 'string' ? source.node.className.slice(0, 100) : '',
              previousRect: source.previousRect ? { x: Math.round(source.previousRect.x), y: Math.round(source.previousRect.y), w: Math.round(source.previousRect.width), h: Math.round(source.previousRect.height) } : null,
              currentRect: source.currentRect ? { x: Math.round(source.currentRect.x), y: Math.round(source.currentRect.y), w: Math.round(source.currentRect.width), h: Math.round(source.currentRect.height) } : null,
            })),
          });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) store.lcp = { startTime: last.startTime, size: last.size, element: last.element ? last.element.tagName : '', url: last.url || '' };
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) store.longTasks.push({
        startTime: Math.round(entry.startTime),
        duration: Math.round(entry.duration * 10) / 10,
        attribution: (entry.attribution || []).map((item) => ({
          name: item.name || '',
          type: item.entryType || '',
          container: item.containerName || item.containerId || item.containerType || '',
        })),
      });
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
})()
`

function clsSessionValue(entries) {
  // web-vitals-style session window: max 1s gap, max 5s window.
  let max = 0
  let current = 0
  let first = 0
  let last = 0
  for (const entry of entries.sort((a, b) => a.startTime - b.startTime)) {
    if (!current || entry.startTime - last > 1000 || entry.startTime - first > 5000) {
      current = 0
      first = entry.startTime
    }
    current += entry.value
    last = entry.startTime
    max = Math.max(max, current)
  }
  return max
}

function tbtFromLongTasks(tasks) {
  return tasks.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0)
}

async function measurePage(page, url, profileName) {
  const profile = VIEWPORT(profileName)
  const errors = []
  const offException = page.on('Runtime.exceptionThrown', (params) => {
    errors.push(String(params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'page exception').slice(0, 300))
  })
  const offFailed = page.on('Network.loadingFailed', (params) => {
    if (params.type === 'Document') errors.push(`document request failed: ${params.errorText}`)
  })
  await page.send('Emulation.setDeviceMetricsOverride', profile)
  await page.send('Emulation.setCPUThrottlingRate', { rate: throttle.cpu })
  await page.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: throttle.latency,
    downloadThroughput: throttle.downloadThroughput,
    uploadThroughput: throttle.uploadThroughput,
    connectionType: options.throttle === 'slow4g' ? 'cellular4g' : 'none',
  })
  await page.send('Network.clearBrowserCache')
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  const started = performance.now()
  let navigateError = null
  try {
    await page.send('Page.navigate', { url })
    const deadline = Date.now() + 90000
    let ready = false
    while (Date.now() < deadline) {
      ready = await page.evaluate('document.readyState === "complete"').catch(() => false)
      if (ready) break
      await sleep(100)
    }
    if (!ready) throw new Error('page did not reach readyState=complete within 90s')
    await sleep(options.settleMs)
  } catch (error) {
    navigateError = error.message
  }
  const wallMs = performance.now() - started
  const data = navigateError ? null : JSON.parse(await page.evaluate(`JSON.stringify((() => {
    const perf = window.__chroniclePerf || { clsEntries: [], longTasks: [], shifts: [], lcp: null };
    const nav = performance.getEntriesByType('navigation')[0];
    const paint = performance.getEntriesByType('paint');
    const fcp = paint.find((entry) => entry.name === 'first-contentful-paint');
    const resources = performance.getEntriesByType('resource');
    const clsEntries = [...perf.clsEntries].sort((a, b) => a.startTime - b.startTime);
    let maxCls = 0, current = 0, first = 0, last = 0;
    for (const entry of clsEntries) {
      if (!current || entry.startTime - last > 1000 || entry.startTime - first > 5000) { current = 0; first = entry.startTime; }
      current += entry.value; last = entry.startTime; maxCls = Math.max(maxCls, current);
    }
    const longTasks = perf.longTasks || [];
    return {
      cls: maxCls,
      clsTotal: clsEntries.reduce((sum, entry) => sum + entry.value, 0),
      clsEntries: clsEntries.length,
      shifts: perf.shifts || [],
      lcp: perf.lcp ? perf.lcp.startTime : null,
      lcpElement: perf.lcp ? perf.lcp.element : '',
      lcpUrl: perf.lcp ? perf.lcp.url : '',
      fcp: fcp ? fcp.startTime : null,
      ttfb: nav ? nav.responseStart : null,
      domContentLoaded: nav ? nav.domContentLoadedEventEnd : null,
      load: nav ? nav.loadEventEnd : null,
      longTasks: longTasks.length,
      longTaskDetails: longTasks,
      longTaskTime: longTasks.reduce((sum, entry) => sum + entry.duration, 0),
      tbt: longTasks.reduce((sum, entry) => sum + Math.max(0, entry.duration - 50), 0),
      resources: resources.length,
      transferBytes: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
      decodedBytes: resources.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0),
      slowResources: resources
        .map((entry) => ({
          file: String(entry.name).split('/').pop(),
          type: entry.initiatorType,
          startMs: Math.round(entry.startTime),
          durationMs: Math.round(entry.duration),
          transferBytes: entry.transferSize || 0,
        }))
        .sort((a, b) => b.durationMs - a.durationMs)
        .slice(0, 8),
      docWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
    };
  })())`))
  offException()
  offFailed()
  if (navigateError) return { error: navigateError, wallMs: round(wallMs), errors }
  return {
    cls: round(data.cls, 5),
    clsTotal: round(data.clsTotal, 5),
    clsEntries: data.clsEntries,
    shifts: data.shifts.slice(0, 8),
    lcp: data.lcp === null ? null : round(data.lcp, 1),
    lcpElement: data.lcpElement,
    lcpUrl: data.lcpUrl,
    fcp: data.fcp === null ? null : round(data.fcp, 1),
    ttfb: data.ttfb === null ? null : round(data.ttfb, 1),
    domContentLoaded: data.domContentLoaded === null ? null : round(data.domContentLoaded, 1),
    load: data.load === null ? null : round(data.load, 1),
      longTasks: data.longTasks,
      longTaskDetails: data.longTaskDetails,
    longTaskTime: round(data.longTaskTime, 1),
    tbt: round(data.tbt, 1),
    resources: data.resources,
    transferBytes: data.transferBytes,
    decodedBytes: data.decodedBytes,
    slowResources: data.slowResources,
    horizontalOverflow: data.docWidth > data.viewportWidth,
    wallMs: round(wallMs),
    errors,
  }
}

const SUMMARY_METRICS = ['cls', 'lcp', 'fcp', 'ttfb', 'tbt', 'longTasks', 'transferBytes', 'load']
function summarizeRuntimeRuns(runs) {
  const summary = { runs }
  for (const metric of SUMMARY_METRICS) {
    const values = runs.map((run) => run[metric]).filter((value) => typeof value === 'number' && Number.isFinite(value))
    summary[metric] = values.length ? round(metric === 'cls' ? median(values) : median(values), metric === 'cls' ? 5 : 1) : null
  }
  summary.errors = [...new Set(runs.flatMap((run) => run.errors || []))]
  summary.horizontalOverflow = runs.some((run) => run.horizontalOverflow)
  summary.lcpElement = runs.find((run) => run.lcp === summary.lcp)?.lcpElement || runs[0]?.lcpElement || ''
  summary.lcpUrl = runs.find((run) => run.lcp === summary.lcp)?.lcpUrl || runs[0]?.lcpUrl || ''
  summary.slowResources = runs.find((run) => run.lcp === summary.lcp)?.slowResources || runs[0]?.slowResources || []
  return summary
}

async function measureVariant(variant, pages) {
  const server = await startStaticPreview(variant.targetDir)
  try {
    const results = []
    for (const requested of pages) {
      const pathname = requested.startsWith('/') ? requested : `/${requested}`
      // A route is only measured when this build actually emitted it.
      const candidateFile = pathname.endsWith('/')
        ? path.join(variant.targetDir, decodeURIComponent(pathname), 'index.html')
        : path.join(variant.targetDir, decodeURIComponent(pathname))
      if (!fs.existsSync(candidateFile)) {
        log(`skip missing route for ${variant.name}: ${pathname}`)
        continue
      }
      const byProfile = {}
      for (const profile of options.profiles) {
        // A brand-new profile per page/profile keeps memory caches, warmed JS
        // code and service workers from leaking one measurement into the next.
        const browser = await launchChrome()
        let measured
        try {
          const page = browser.page
          await page.send('Page.enable')
          await page.send('Runtime.enable')
          await page.send('Network.enable')
          await page.send('Network.setCacheDisabled', { cacheDisabled: true })
          await page.send('Page.addScriptToEvaluateOnNewDocument', { source: VITALS_SCRIPT })
          measured = await measurePage(page, `${server.url}${pathname}`, profile)
        } finally {
          await browser.close()
        }
        if (measured.error) log(`runtime ERROR ${variant.name} ${profile} ${pathname}: ${measured.error}`)
        byProfile[profile] = summarizeRuntimeRuns([measured])
      }
      results.push({ page: pathname, profiles: byProfile })
      const desktop = byProfile.desktop || Object.values(byProfile)[0]
      if (desktop) log(`runtime ${variant.name} ${pathname}: CLS ${desktop.cls} LCP ${desktop.lcp}ms TBT ${desktop.tbt}ms`)
    }
    return results
  } finally {
    await server.close()
  }
}

async function benchmarkRuntime(variants, baselineVariant) {
  const perVariant = {}
  for (let index = 0; index < options.runtimeRuns; index++) {
    const order = index % 2 ? [...variants].reverse() : variants
    for (const variant of order) {
      const measured = await measureVariant(variant, options.pages)
      if (!perVariant[variant.name]) {
        perVariant[variant.name] = measured.map((entry) => ({
          page: entry.page,
          profiles: Object.fromEntries(options.profiles.map((profile) => [profile, { runs: [] }])),
        }))
      }
      for (const entry of measured) {
        const target = perVariant[variant.name].find((candidate) => candidate.page === entry.page)
        for (const profile of options.profiles) target.profiles[profile].runs.push(...entry.profiles[profile].runs)
      }
    }
  }
  for (const name of Object.keys(perVariant)) {
    for (const entry of perVariant[name]) {
      for (const profile of options.profiles) {
        entry.profiles[profile] = summarizeRuntimeRuns(entry.profiles[profile].runs)
      }
    }
  }
  return perVariant
}

function evaluateChecks(report) {
  const checks = []
  const add = (id, status, detail) => checks.push({ id, status, detail })
  if (report.build) {
    for (const [name, value] of Object.entries(report.build)) {
      if (name === 'fixture' || !value?.runsMs) continue
      if (value.runsMs.length === 0) add(`build-${name}-runs`, 'fail', `${name} has no successful measured build runs`)
      else add(`build-${name}-ok`, 'pass', `${name} median ${value.medianMs}ms over ${value.runsMs.length} run(s), ${value.pages ?? '?'} pages`)
    }
    if (report.build.baseline && report.build.current) {
      const delta = report.build.current.medianMs - report.build.baseline.medianMs
      const deltaPct = pct(report.build.current.medianMs, report.build.baseline.medianMs)
      const basePerPage = report.build.baseline.msPerPage
      const currentPerPage = report.build.current.msPerPage
      const normalizedPct = basePerPage && currentPerPage ? pct(currentPerPage, basePerPage) : deltaPct
      const allowed = Math.max(1000, report.build.baseline.medianMs * 0.15)
      const status = normalizedPct === null || normalizedPct <= 15 ? 'pass' : 'fail'
      add('build-regression', status, `normalized per-page median ${currentPerPage}ms vs ${basePerPage}ms (${normalizedPct}%, allowed +15%); raw build delta ${round(delta, 1)}ms (${deltaPct}%) with ${report.build.current.pages} vs ${report.build.baseline.pages} pages; raw noise allowance +${round(allowed, 0)}ms`)
    }
  }
  if (report.runtime) {
    for (const [name, pages] of Object.entries(report.runtime.variants)) {
      // Baseline failures are context, not regressions in the current build.
      if (name === 'baseline') continue
      for (const page of pages) {
        for (const [profile, metrics] of Object.entries(page.profiles)) {
          if (metrics.errors?.length) add(`errors-${name}-${profile}-${page.page}`, 'fail', `browser errors: ${metrics.errors.join('; ').slice(0, 300)}`)
          if (metrics.horizontalOverflow) add(`overflow-${name}-${profile}-${page.page}`, 'warn', 'horizontal overflow detected')
          if (metrics.cls !== null && metrics.cls > 0.1) add(`cls-${name}-${profile}-${page.page}`, 'fail', `CLS ${metrics.cls} exceeds 0.1`)
        }
      }
    }
    for (const page of report.runtime.variants.current || []) {
      const baselinePage = report.runtime.variants.baseline?.find((entry) => entry.page === page.page)
      if (!baselinePage) continue
      for (const profile of options.profiles) {
        const current = page.profiles[profile]
        const base = baselinePage.profiles[profile]
        if (!current || !base) continue
        if (current.cls !== null && base.cls !== null) {
          const delta = current.cls - base.cls
          add(`cls-regression-${profile}-${page.page}`, delta <= 0.02 ? 'pass' : 'fail', `CLS delta ${round(delta, 5)} (baseline ${base.cls}, current ${current.cls})`)
        }
        if (current.lcp !== null && base.lcp !== null) {
          const delta = current.lcp - base.lcp
          const deltaPct = pct(current.lcp, base.lcp)
          const ratioOk = current.lcp <= Math.max(base.lcp * 1.25, base.lcp + 250)
          add(`lcp-regression-${profile}-${page.page}`, ratioOk ? 'pass' : 'warn', `LCP delta ${round(delta, 1)}ms (${deltaPct}%) (baseline ${base.lcp}ms, current ${current.lcp}ms)`)
        }
        if (current.tbt !== null && base.tbt !== null) {
          const delta = current.tbt - base.tbt
          const ratioOk = current.tbt <= Math.max(base.tbt * 1.25, base.tbt + 100)
          add(`tbt-regression-${profile}-${page.page}`, ratioOk ? 'pass' : 'warn', `TBT delta ${round(delta, 1)}ms (baseline ${base.tbt}ms, current ${current.tbt}ms)`)
        }
      }
    }
  }
  const fail = checks.filter((check) => check.status === 'fail')
  const warn = checks.filter((check) => check.status === 'warn')
  report.checks = checks
  report.summary = { fail: fail.length, warn: warn.length, pass: checks.filter((check) => check.status === 'pass').length }
  report.verdict = fail.length ? 'fail' : warn.length ? 'pass-with-warnings' : 'pass'
}

function writeReports(report) {
  if (options.json) {
    const file = path.resolve(repo, options.json)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n', 'utf8')
    log('JSON report:', file)
  }
  if (options.html) {
    const file = path.resolve(repo, options.html)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, renderPerformanceHtml(report), 'utf8')
    log('HTML report:', file)
  }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-performance-'))
const originalContentDts = fs.existsSync(path.join(repo, 'packages', 'template-astro', '.astro', 'content.d.ts'))
  ? fs.readFileSync(path.join(repo, 'packages', 'template-astro', '.astro', 'content.d.ts'))
  : null
let baseline = null
let exitCode = 0
const startedAt = Date.now()
const report = {
  schemaVersion: 1,
  tool: 'chronicle-performance',
  generatedAt: new Date().toISOString(),
  command: `npm run test:performance -- ${argv.join(' ')}`.trim(),
  environment: {
    node: process.version,
    platform: process.platform,
    release: os.release(),
    arch: process.arch,
    cpu: os.cpus()[0]?.model || 'unknown',
    cores: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    chrome: fs.existsSync(findChrome()) ? 'available' : 'missing',
  },
  options: {
    data: path.relative(repo, options.data).replaceAll('\\', '/') || '.',
    baseline: options.baseline,
    buildRuns: options.buildRuns,
    runtimeRuns: options.runtimeRuns,
    settleMs: options.settleMs,
    throttle: options.throttle,
    profiles: options.profiles,
    pages: options.pages,
    only: options.only,
  },
  git: gitInfo(),
}

try {
  const dataDir = prepareFixture(root)
  report.build = { fixture: { dataSource: options.data, files: measureDirectory(dataDir).files, bytes: measureDirectory(dataDir).bytes } }
  const currentVariant = {
    name: 'current',
    rootDir: repo,
    cli: path.join(repo, 'packages', 'gen', 'bin', 'cli.mjs'),
    codeDir: path.join(repo, 'packages', 'template-astro'),
    targetDir: path.join(root, 'dist-current'),
  }
  const variants = [currentVariant]
  if (options.baseline) {
    baseline = prepareBaseline(root, options.baseline)
    report.baseline = { ref: options.baseline, ...baseline.git }
    variants.push(baseline)
  }

  const wantsBuild = options.only === 'all' || options.only === 'build'
  const wantsRuntime = options.only === 'all' || options.only === 'runtime'
  if (wantsBuild) {
    log('measuring production builds:', variants.map((variant) => variant.name).join(' vs '))
    Object.assign(report.build, await benchmarkBuilds(variants, dataDir))
  } else {
    // Runtime-only runs still need one real build per variant.
    for (const variant of variants) {
      log('prepare runtime build', variant.name)
      runBuild(variant, dataDir)
    }
  }
  if (wantsRuntime) {
    log('measuring runtime Web Vitals:', throttle.label)
    report.runtime = {
      conditions: {
        throttle: options.throttle,
        network: throttle.label,
        latencyMs: throttle.latency,
        downloadThroughputBytesPerSec: throttle.downloadThroughput,
        uploadThroughputBytesPerSec: throttle.uploadThroughput,
        cpuSlowdown: throttle.cpu,
        profiles: Object.fromEntries(options.profiles.map((name) => [name, PROFILES[name]])),
        settleMs: options.settleMs,
        runsPerPage: options.runtimeRuns,
      },
      variants: await benchmarkRuntime(variants, baseline),
    }
  }
  evaluateChecks(report)
  report.durationMs = Date.now() - startedAt
  if (report.verdict === 'fail') exitCode = 1
  log(`verdict: ${report.verdict} (${report.summary.pass} pass, ${report.summary.warn} warn, ${report.summary.fail} fail)`)
  for (const check of report.checks.filter((entry) => entry.status !== 'pass')) log(`${check.status.toUpperCase()}: ${check.id} — ${check.detail}`)
  writeReports(report)
} catch (error) {
  report.verdict = 'error'
  report.error = String(error?.stack || error)
  report.durationMs = Date.now() - startedAt
  console.error('[performance] FAILED:', error)
  if (options.json) {
    try {
      const file = path.resolve(repo, options.json)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n', 'utf8')
    } catch {}
  }
  exitCode = 1
} finally {
  if (originalContentDts && fs.existsSync(path.join(repo, 'packages', 'template-astro', '.astro'))) {
    fs.writeFileSync(path.join(repo, 'packages', 'template-astro', '.astro', 'content.d.ts'), originalContentDts)
  }
  try { baseline?.cleanup() } catch {}
  if (options.keep) log('kept scratch directory:', root)
  else {
    try { fs.rmSync(root, { recursive: true, force: true }) } catch {}
  }
}
process.exit(exitCode)
