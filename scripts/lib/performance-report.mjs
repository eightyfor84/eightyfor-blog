/** Render the optional self-contained HTML performance report. */

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const n = (value, digits = 1) => value === null || value === undefined || Number.isNaN(Number(value))
  ? '—'
  : Number(value).toFixed(digits)
const ms = (value) => value === null || value === undefined ? '—' : `${Math.round(Number(value))} ms`
const cls = (value) => value === null || value === undefined ? '—' : Number(value).toFixed(5)
const bytes = (value) => {
  if (value === null || value === undefined) return '—'
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${value} B`
}
const delta = (current, baseline, suffix = '', pctToo = false) => {
  if (current === null || current === undefined || baseline === null || baseline === undefined) return '—'
  const difference = Number(current) - Number(baseline)
  const pct = Number(baseline) === 0 ? null : ((difference / Number(baseline)) * 100)
  return `${difference > 0 ? '+' : ''}${suffix === 'ms' ? Math.round(difference) : n(difference, suffix === '' ? 5 : 2)}${suffix}${pct === null ? '' : ` (${difference >= 0 ? '+' : ''}${n(pct, 1)}%)`}`
}
const toneForDelta = (current, baseline, tolerance) => {
  if (current === null || current === undefined || baseline === null || baseline === undefined) return ''
  return Number(current) - Number(baseline) > tolerance ? 'bad' : 'good'
}

function verdictLabel(verdict) {
  if (verdict === 'pass') return 'PASS'
  if (verdict === 'pass-with-warnings') return 'PASS WITH WARNINGS'
  if (verdict === 'fail') return 'FAIL'
  return 'ERROR'
}

function buildSection(report) {
  if (!report.build) return ''
  const current = report.build.current
  const baseline = report.build.baseline
  const row = (label, value, base = null) => `
    <tr>
      <th>${escapeHtml(label)}</th>
      <td class="num">${value}</td>
      ${baseline ? `<td class="num">${base ?? '—'}</td>` : ''}
    </tr>`
  const stats = current?.stats
  const baseStats = baseline?.stats
  const main = current ? `
    <table class="data">
      <thead><tr><th>Build metric</th><th class="num">Current</th>${baseline ? '<th class="num">Baseline</th>' : ''}</tr></thead>
      <tbody>
        ${row('Median wall time', ms(current.medianMs), baseline ? ms(baseline.medianMs) : null)}
        ${row('Mean wall time', ms(current.meanMs), baseline ? ms(baseline.meanMs) : null)}
        ${row('Fastest / slowest', `${ms(current.minMs)} / ${ms(current.maxMs)}`, baseline ? `${ms(baseline.minMs)} / ${ms(baseline.maxMs)}` : null)}
        ${row('Median per emitted page', `${n(current.msPerPage, 2)} ms`, baseline ? `${n(baseline.msPerPage, 2)} ms` : null)}
        ${row('Measured runs', current.runsMs?.map((value) => `${Math.round(value)} ms`).join(' · ') || '—', baseline ? baseline.runsMs?.map((value) => `${Math.round(value)} ms`).join(' · ') : null)}
        ${row('Pages built', current.pages ?? '—', baseline ? baseline.pages ?? '—' : null)}
        ${row('Output size', stats ? `${bytes(stats.bytes)} · ${stats.files} files` : '—', baseline ? (baseStats ? `${bytes(baseStats.bytes)} · ${baseStats.files} files` : '—') : null)}
        ${row('HTML files / size', stats ? `${stats.htmlFiles} / ${bytes(stats.htmlBytes)}` : '—', baseline ? (baseStats ? `${baseStats.htmlFiles} / ${bytes(baseStats.htmlBytes)}` : '—') : null)}
        ${row('CSS / JS / image bytes', stats ? `${bytes(stats.cssBytes)} / ${bytes(stats.jsBytes)} / ${bytes(stats.imageBytes)}` : '—', baseline ? (baseStats ? `${bytes(baseStats.cssBytes)} / ${bytes(baseStats.jsBytes)} / ${bytes(baseStats.imageBytes)}` : '—') : null)}
      </tbody>
    </table>
    ${baseline ? `<p class="delta ${current.msPerPage > baseline.msPerPage * 1.15 ? 'bad' : (current.msPerPage <= baseline.msPerPage ? 'good' : '')}">Raw median delta: ${escapeHtml(delta(current.medianMs, baseline.medianMs, 'ms'))} · normalized per-page delta: ${escapeHtml(delta(current.msPerPage, baseline.msPerPage, 'ms'))}. ${current.pages !== baseline.pages ? `This build emits ${current.pages} pages vs ${baseline.pages} baseline pages; the normalized figure is the fair code-speed comparison.` : 'Both builds emit the same page count.'}</p>` : ''}
    <p class="muted">Each measured build is a fresh target plus the generator's normal fresh Astro cache; both variants share the same copied data fixture and image cache. Wall time is the full CLI process time. The regression gate allows +15% per emitted page so intentional extra routes are visible without hiding a real slowdown.</p>
  ` : '<p class="muted">Build benchmark was skipped.</p>'
  return `<section id="build"><h2>Production build</h2>${main}</section>`
}

function runtimeSections(report) {
  if (!report.runtime) return ''
  const { variants, conditions } = report.runtime
  const currentPages = variants.current || []
  const baselinePages = variants.baseline || []
  const profiles = Object.keys(conditions.profiles || {})
  const sections = profiles.map((profile) => {
    const rows = currentPages.map((page) => {
      const current = page.profiles?.[profile]
      const basePage = baselinePages.find((entry) => entry.page === page.page)
      const base = basePage?.profiles?.[profile]
      if (!current) return ''
      const metrics = [
        ['CLS', cls(current.cls), base ? cls(base.cls) : '—', delta(current.cls, base?.cls), toneForDelta(current.cls, base?.cls, 0.02), current.cls > 0.1],
        ['LCP', ms(current.lcp), base ? ms(base.lcp) : '—', delta(current.lcp, base?.lcp, 'ms'), toneForDelta(current.lcp, base?.lcp, Math.max(250, (base?.lcp || 0) * 0.25)), false],
        ['FCP', ms(current.fcp), base ? ms(base.fcp) : '—', delta(current.fcp, base?.fcp, 'ms'), toneForDelta(current.fcp, base?.fcp, 250), false],
        ['TBT', ms(current.tbt), base ? ms(base.tbt) : '—', delta(current.tbt, base?.tbt, 'ms'), toneForDelta(current.tbt, base?.tbt, Math.max(100, (base?.tbt || 0) * 0.25)), false],
        ['Transfer', bytes(current.transferBytes), base ? bytes(base.transferBytes) : '—', delta(current.transferBytes, base?.transferBytes, ' B'), '', false],
        ['Load', ms(current.load), base ? ms(base.load) : '—', delta(current.load, base?.load, 'ms'), '', false],
      ]
      return `<tr>
        <th><code>${escapeHtml(page.page)}</code></th>
        ${metrics.map(([label, value, baseValue, difference, tone, bad]) => `<td class="metric ${tone} ${bad ? 'bad' : ''}"><span class="metric-label">${label}</span><strong>${escapeHtml(value)}</strong><small>${base ? `${escapeHtml(baseValue)} base · ${escapeHtml(difference)}` : ''}</small></td>`).join('')}
      </tr>`
    }).join('\n')
    return `<article class="profile-card">
      <h3>${escapeHtml(conditions.profiles?.[profile]?.label || profile)}</h3>
      <div class="table-scroll"><table class="runtime"><thead><tr><th>Page</th><th>CLS</th><th>LCP</th><th>FCP</th><th>TBT</th><th>Transfer</th><th>Load</th></tr></thead><tbody>${rows}</tbody></table></div>
    </article>`
  }).join('\n')
  const worst = currentPages.map((page) => {
    const entries = Object.entries(page.profiles || {}).map(([profile, metrics]) => ({ profile, value: metrics.cls }))
    return { page: page.page, ...entries.sort((a, b) => b.value - a.value)[0] }
  }).sort((a, b) => b.value - a.value).slice(0, 4)
  return `<section id="runtime"><h2>Runtime Web Vitals</h2>
    <p class="muted">${escapeHtml(conditions.network)}; ${conditions.runsPerPage} measured run(s) per page/profile after a ${conditions.settleMs}ms post-load settle. Values are medians. CLS is the max session window from non-input layout shifts.</p>
    <div class="worst">${worst.map((entry) => `<div><span>${escapeHtml(entry.profile)}</span><strong>${escapeHtml(entry.page)}</strong><b class="${entry.value > 0.1 ? 'bad' : 'good'}">${cls(entry.value)}</b><small>worst median CLS</small></div>`).join('')}</div>
    ${sections}
    ${!baselinePages.length ? '<p class="muted">No baseline runtime data was requested. Absolute CLS values and browser errors are still checked.</p>' : ''}
  </section>`
}

function checksSection(report) {
  const checks = report.checks || []
  const important = checks.filter((check) => check.status !== 'pass')
  const item = (check) => `<li class="${escapeHtml(check.status)}"><span class="status">${escapeHtml(check.status)}</span><code>${escapeHtml(check.id)}</code><span>${escapeHtml(check.detail)}</span></li>`
  const passed = checks.filter((check) => check.status === 'pass')
  return `<section id="checks"><h2>Checks</h2>
    ${important.length ? `<ul class="checks">${important.map(item).join('')}</ul>` : '<p class="muted">No warnings or failures.</p>'}
    ${passed.length ? `<details><summary>${passed.length} passing checks</summary><ul class="checks">${passed.map(item).join('')}</ul></details>` : ''}
  </section>`
}

export function renderPerformanceHtml(report) {
  const build = report.build
  const baselineLabel = report.baseline ? `${report.baseline.ref} (${report.baseline.commit || '?'})` : 'not requested'
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Chronicle performance report · ${escapeHtml(report.generatedAt)}</title>
<style>
  :root { color-scheme: dark; --bg:#0c1215; --panel:#111b20; --panel2:#0f171c; --line:#26353b; --text:#e2ecef; --muted:#8fa4ad; --accent:#7ee7c5; --good:#57d68b; --bad:#ff7b72; --warn:#f2c35a; --mono:"Cascadia Code","SFMono-Regular",Consolas,monospace; }
  * { box-sizing:border-box; }
  body { margin:0; background:radial-gradient(1200px 600px at 80% -10%,rgba(46,163,95,.18),transparent 70%),var(--bg); color:var(--text); font:15px/1.55 "Segoe UI",system-ui,sans-serif; }
  main { width:min(1320px,calc(100% - 40px)); margin:0 auto; padding:36px 0 64px; }
  h1 { margin:0 0 6px; font-size:clamp(28px,4vw,44px); letter-spacing:-.03em; }
  h2 { margin:38px 0 12px; font-size:22px; letter-spacing:-.02em; }
  h3 { margin:0 0 10px; font-size:16px; }
  p { margin:8px 0; }
  code { font-family:var(--mono); font-size:.9em; }
  .top { display:flex; align-items:flex-start; justify-content:space-between; gap:20px; flex-wrap:wrap; }
  .verdict { padding:8px 14px; border:1px solid var(--line); border-radius:999px; font-weight:700; letter-spacing:.04em; }
  .verdict.pass { color:var(--good); border-color:rgba(87,214,139,.5); }
  .verdict.pass-with-warnings { color:var(--warn); border-color:rgba(242,195,90,.5); }
  .verdict.fail, .verdict.error { color:var(--bad); border-color:rgba(255,123,114,.5); }
  .meta { display:flex; gap:8px 20px; flex-wrap:wrap; margin-top:14px; color:var(--muted); font-size:13px; }
  .meta b { color:var(--text); font-weight:600; }
  .cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin:22px 0 0; }
  .card { border:1px solid var(--line); background:linear-gradient(145deg,var(--panel),var(--panel2)); border-radius:14px; padding:16px; }
  .card small { display:block; color:var(--muted); text-transform:uppercase; letter-spacing:.06em; font-size:11px; }
  .card strong { display:block; margin-top:4px; font-size:24px; font-variant-numeric:tabular-nums; }
  .card p { margin:2px 0 0; color:var(--muted); font-size:12px; }
  section { border:1px solid var(--line); border-radius:16px; padding:20px; margin-top:24px; background:rgba(17,27,32,.72); }
  table { width:100%; border-collapse:collapse; }
  th, td { text-align:left; padding:9px 10px; border-bottom:1px solid var(--line); vertical-align:top; }
  thead th { color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:.05em; font-weight:600; }
  tbody tr:last-child th, tbody tr:last-child td { border-bottom:0; }
  .num { text-align:right; font-variant-numeric:tabular-nums; }
  .data th { width:30%; color:var(--muted); font-weight:500; }
  .muted { color:var(--muted); font-size:13px; }
  .delta { margin-top:14px; font-weight:600; }
  .good { color:var(--good); } .bad { color:var(--bad); } .warn { color:var(--warn); }
  .profile-card { margin-top:20px; }
  .table-scroll { overflow-x:auto; }
  .runtime th { white-space:nowrap; }
  .runtime th code { color:var(--accent); }
  .runtime td { min-width:128px; }
  .metric strong { display:block; font-variant-numeric:tabular-nums; }
  .metric small { display:block; color:var(--muted); font-size:11px; margin-top:1px; }
  .metric-label { display:none; color:var(--muted); font-size:11px; }
  .worst { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:10px; margin:16px 0 4px; }
  .worst div { border:1px solid var(--line); border-radius:11px; padding:11px 12px; background:rgba(0,0,0,.12); }
  .worst span, .worst small { display:block; color:var(--muted); font-size:11px; }
  .worst strong { display:block; margin:2px 0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .worst b { font-family:var(--mono); font-size:19px; }
  .checks { list-style:none; padding:0; margin:10px 0 0; display:grid; gap:8px; }
  .checks li { display:flex; align-items:flex-start; gap:10px; flex-wrap:wrap; padding:9px 10px; border:1px solid var(--line); border-radius:9px; font-size:13px; }
  .checks .status { text-transform:uppercase; font-size:11px; font-weight:700; letter-spacing:.06em; min-width:42px; }
  .checks li.pass .status { color:var(--good); } .checks li.warn .status { color:var(--warn); } .checks li.fail .status { color:var(--bad); }
  details { margin-top:14px; } summary { cursor:pointer; color:var(--muted); font-size:13px; }
  footer { margin-top:28px; color:var(--muted); font-size:12px; }
  @media (max-width:720px) { main { width:calc(100% - 24px); padding-top:22px; } section { padding:14px; } .metric-label { display:block; } }
  @media print { :root { color-scheme:light; --bg:#fff; --panel:#fff; --panel2:#fff; --line:#ccd4d8; --text:#152126; --muted:#57666d; } body { background:#fff; } section { break-inside:avoid; } }
</style>
</head>
<body>
<main>
  <header class="top">
    <div>
      <p class="muted">Chronicle developer tools</p>
      <h1>Performance report</h1>
    </div>
    <div class="verdict ${escapeHtml(report.verdict || 'error')}">${escapeHtml(verdictLabel(report.verdict))}</div>
  </header>
  <div class="meta">
    <span>Generated <b>${escapeHtml(report.generatedAt)}</b></span>
    <span>Commit <b>${escapeHtml(report.git?.commit || '?')}</b></span>
    <span>Baseline <b>${escapeHtml(baselineLabel)}</b></span>
    <span>Node <b>${escapeHtml(report.environment?.node || '?')}</b></span>
    <span>Chrome <b>${escapeHtml(report.environment?.chrome || '?')}</b></span>
    <span>Elapsed <b>${escapeHtml(ms(report.durationMs))}</b></span>
  </div>
  <div class="cards">
    <div class="card"><small>Production build median</small><strong>${report.build?.current ? escapeHtml((report.build.current.medianMs / 1000).toFixed(2)) + ' s' : '—'}</strong><p>${report.build?.baseline ? 'Baseline ' + escapeHtml((report.build.baseline.medianMs / 1000).toFixed(2)) + ' s' : 'No baseline requested'}</p></div>
    <div class="card"><small>Worst runtime CLS</small><strong class="${(report.runtime?.variants.current || []).some((page) => Object.values(page.profiles || {}).some((metrics) => metrics.cls > 0.1)) ? 'bad' : 'good'}">${escapeHtml(cls(Math.max(0, ...(report.runtime?.variants.current || []).flatMap((page) => Object.values(page.profiles || {}).map((metrics) => metrics.cls ?? 0))))) }</strong><p>Target: ≤ 0.1 for every measured page</p></div>
    <div class="card"><small>Checks</small><strong>${escapeHtml(report.summary?.pass ?? '—')} <span class="muted">pass</span></strong><p>${report.summary?.warn ?? 0} warnings · ${report.summary?.fail ?? 0} failures</p></div>
    <div class="card"><small>Environment</small><strong style="font-size:15px">${escapeHtml(report.environment?.platform || '?')} / ${escapeHtml(report.environment?.arch || '?')}</strong><p>${escapeHtml(report.environment?.cores || '?')} logical cores · ${escapeHtml(report.environment?.cpu || '')}</p></div>
  </div>
  ${report.error ? `<section><h2>Error</h2><pre>${escapeHtml(report.error)}</pre></section>` : ''}
  ${buildSection(report)}
  ${runtimeSections(report)}
  ${checksSection(report)}
  <footer>Generated by <code>scripts/test-performance.mjs</code>. Wall-clock build timings are single-machine measurements; compare median deltas under the same fixture and throttling profile. Optional JSON contains the raw run arrays and layout-shift sources.</footer>
</main>
</body>
</html>`
}
