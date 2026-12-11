/**
 * Chronicle — build profiler
 *
 * Zero-cost unless enabled. Two processes take part in a build:
 *
 *   - the generator (packages/gen) times the coarse phases it owns: content
 *     model preflight, the spawn of `astro build`, and output sync;
 *   - the Astro child (packages/template-astro/astro.config.mjs) wraps every
 *     integration / vite lifecycle hook and records how long each took.
 *
 * Both write the same JSON file (`CHRONICLE_PROFILE_OUT`); the parent merges the
 * child's hook timings into one report at the end.
 *
 * Nothing here runs in the browser: build-time only. When the flag is off every
 * helper is a no-op and `withBuildProfile()` returns its input untouched, so a
 * normal build behaves exactly as before.
 */

import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

let enabled = process.env.CHRONICLE_PROFILE === '1';
// 'astro' for the build child (it flushes its own hook timings on exit),
// 'gen' for the orchestrating process (it flushes explicitly, after merging).
const SIDE = process.env.CHRONICLE_PROFILE_SIDE === 'astro' ? 'astro' : 'gen';

/** Coarse phases owned by the generator (preflight / astro / sync). */
const phases = [];
/** Hook timings collected inside the Astro process. */
const hooks = [];
const startedAt = Date.now();

const outFile = () =>
  process.env.CHRONICLE_PROFILE_OUT
    ? resolve(process.env.CHRONICLE_PROFILE_OUT)
    : resolve(process.cwd(), '.chronicle', 'build-profile.json');

export const isProfileEnabled = () => enabled;
export const getProfileFile = () => outFile();

/** Turn profiling on from code (the `--profile` CLI flag does this). */
export function setProfileEnabled(value = true) {
  enabled = !!value;
  return enabled;
}

/* ── Recording ─────────────────────────────────────────────── */

export function recordPhase(name, ms, detail) {
  if (!enabled) return;
  const entry = { name, ms: Math.round(ms), detail: detail || null };
  phases.push(entry);
  console.log(`[profile] phase ${name.padEnd(26)} ${String(entry.ms).padStart(7)} ms${detail ? `  ${detail}` : ''}`);
}

/** Record one hook duration (called by the `withBuildProfile` wrappers). */
export function recordHook(name, ms, detail) {
  if (!enabled) return;
  const entry = { name, ms: Math.round(ms), detail: detail || null };
  hooks.push(entry);
  // Live progress: the post-processing tail is the slowest, most opaque part of
  // a build, so each finished hook prints one line as it completes.
  console.log(`[profile] hook  ${name.padEnd(36)} ${String(entry.ms).padStart(7)} ms${detail ? `  ${detail}` : ''}`);
}

/**
 * Wrap a list of Astro integrations *or* Vite plugins so their lifecycle hooks
 * are timed. With profiling off the input array is returned as-is, so ordering,
 * identity and behaviour are exactly what they were before.
 */
export function withBuildProfile(items) {
  if (!enabled || !Array.isArray(items)) return items;
  return items.map((item) => (item ? wrapOne(item) : item));
}

function wrapOne(item) {
  // Astro integration: { name, hooks: { 'astro:build:done': fn, ... } }
  if (item.hooks && typeof item.hooks === 'object' && !Array.isArray(item.hooks)) {
    const wrapped = {};
    for (const [event, fn] of Object.entries(item.hooks)) {
      if (typeof fn !== 'function') {
        wrapped[event] = fn;
        continue;
      }
      wrapped[event] = async (...args) => {
        const t0 = performance.now();
        try {
          return await fn(...args);
        } finally {
          recordHook(`${item.name} · ${event.replace(/^astro:/, '')}`, performance.now() - t0);
        }
      };
    }
    return { ...item, hooks: wrapped };
  }

  // Vite plugin: only the coarse lifecycle hooks. Per-module hooks (`load`,
  // `transform`) run hundreds of times and would drown the profile.
  const out = { ...item };
  for (const key of ['buildStart', 'buildEnd', 'generateBundle', 'closeBundle']) {
    const fn = item[key];
    if (typeof fn !== 'function') continue;
    out[key] = async (...args) => {
      const t0 = performance.now();
      try {
        return await fn.apply(item, args);
      } finally {
        recordHook(`${item.name} · ${key}`, performance.now() - t0);
      }
    };
  }
  return out;
}

/* ── Persistence ───────────────────────────────────────────── */

export function flushProfile(extra = {}) {
  if (!enabled) return null;
  // The Astro child writes first; the parent merges those hook timings when it
  // flushes at the end of runBuild(), so `extra.hooks` wins when present.
  let previous = null;
  if (extra.hooks == null) {
    try {
      if (existsSync(outFile())) previous = JSON.parse(readFileSync(outFile(), 'utf-8'));
    } catch {
      previous = null;
    }
  }
  const payload = {
    version: 1,
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date().toISOString(),
    totalMs: Date.now() - startedAt,
    phases: [...phases],
    // Priority: hooks passed in explicitly (the parent merging the child's build)
    // > hooks recorded in this process > whatever a previous build left on disk.
    // The on-disk value must never win over live data — that made every run after
    // the first report the first run's timings.
    hooks: [...(extra.hooks ?? (hooks.length ? hooks : previous?.hooks ?? []))].sort((a, b) => b.ms - a.ms),
  };
  try {
    mkdirSync(dirname(outFile()), { recursive: true });
    writeFileSync(outFile(), JSON.stringify(payload, null, 2));
  } catch (error) {
    console.warn(`[profile] could not write ${outFile()}: ${error.message}`);
  }
  return payload;
}

/** Read a profile file written by the other side of the build. */
export function readProfile(file = outFile()) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
}

// The Astro child flushes on the way out so a failing build still leaves a
// profile behind (that is when it is most useful). The parent flushes
// explicitly at the end of runBuild(), after merging the child's timings.
if (enabled && SIDE === 'astro') {
  process.on('exit', () => {
    if (phases.length || hooks.length) flushProfile();
  });
}

/* ── Report ────────────────────────────────────────────────── */

const fmt = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`);

/** Print one aligned table of phases + hooks. Safe to call with no profile. */
export function printBuildReport(file = outFile()) {
  const data = readProfile(file);
  if (!data) {
    console.log(`[chronicle-gen] no build profile at ${file}`);
    return;
  }

  const total = data.phases?.reduce((a, p) => a + p.ms, 0) || data.totalMs || 0;
  const line = (name, ms) => {
    const pct = total ? Math.round((ms / total) * 100) : 0;
    const bar = '█'.repeat(Math.max(0, Math.round(pct / 4)));
    const label = name.length > 40 ? name.slice(0, 39) + '…' : name;
    return `${label.padEnd(41)} ${fmt(ms).padStart(7)}  ${String(pct).padStart(3)}%  ${bar}`;
  };

  // The same plugin hook can run several times per build (Astro runs one Rollup
  // build per environment), so group by name and show the call count.
  const grouped = new Map();
  for (const h of data.hooks || []) {
    const entry = grouped.get(h.name) || { ms: 0, n: 0 };
    entry.ms += h.ms;
    entry.n += 1;
    grouped.set(h.name, entry);
  }

  console.log('\n[chronicle-gen] ── build profile ──────────────────────────────────────────');
  for (const p of data.phases || []) console.log('  ' + line(p.name, p.ms));
  if (grouped.size) {
    console.log('  ── hooks (inside phase 2, slowest first) ───────────────────────');
    for (const [name, v] of [...grouped.entries()].sort((a, b) => b[1].ms - a[1].ms)) {
      console.log('  ' + line('  ' + name + (v.n > 1 ? ` ×${v.n}` : ''), v.ms));
    }
  }
  console.log('  ' + '─'.repeat(70));
  console.log('  ' + line('TOTAL (wall clock)', data.totalMs || total));
  console.log(`  profile → ${file}\n`);
}
