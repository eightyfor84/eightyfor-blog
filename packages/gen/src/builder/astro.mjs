/**
 * Chronicle Gen — Astro Build Engine
 *
 * Runs the Astro SSG build and syncs output. Called by CLI or host.
 *
 * Usage:
 *   npx chronicle-gen build --dataDir /path/to/data --codeDir /path/to/astro --targetDir /var/www [--granularity full]
 *
 *   node src/builder/astro.mjs --dataDir ... --codeDir ... --targetDir ...
 */

import { execSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, rmSync, chmodSync, renameSync, readdirSync, statSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs';
import { join, resolve, parse, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertContentModel } from './contentModel.mjs';
import { recordPhase, flushProfile, readProfile, printBuildReport, isProfileEnabled, getProfileFile, setProfileEnabled } from './profile.mjs';
import { computeBuildSignature, isUpToDate, writeManifest } from './manifest.mjs';

// ── CLI argument parsing ──────────────────────────────────

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dataDir' || argv[i] === '-d') args.dataDir = argv[++i];
    else if (argv[i] === '--codeDir' || argv[i] === '-c') args.codeDir = argv[++i];
    else if (argv[i] === '--targetDir' || argv[i] === '-t') args.targetDir = argv[++i];
    else if (argv[i] === '--granularity' || argv[i] === '-g') args.granularity = argv[++i];
    else if (argv[i] === '--keep-astro-cache') args.keepAstroCache = true;
    else if (argv[i] === '--profile') args.profile = true;
    else if (argv[i] === '--force') args.force = true;
  }
  return args;
}

// ── File utilities ────────────────────────────────────────

function ensureWritableTree(targetPath, dirMode = 0o775, fileMode = 0o664) {
  if (!targetPath || !existsSync(targetPath)) return;
  const stat = lstatSync(targetPath);
  if (stat.isDirectory()) {
    try { chmodSync(targetPath, dirMode); } catch {}
    for (const entry of readdirSync(targetPath)) {
      ensureWritableTree(join(targetPath, entry), dirMode, fileMode);
    }
    return;
  }
  try { chmodSync(targetPath, fileMode); } catch {}
}

/**
 * Windows can keep the just-deleted output directory locked for a moment
 * (antivirus scanning, an open handle, a pending delete), so the immediate
 * rename of the staging directory fails with EPERM. Retry briefly instead of
 * failing a build whose pages were all generated.
 */
function renameWithRetry(from, to, attempts = 15) {
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      const retryable = process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code);
      if (!retryable || attempt >= attempts - 1) throw error;
      Atomics.wait(sleeper, 0, 0, 100 + attempt * 50);
    }
  }
}

function copyEntry(sourcePath, targetPath) {
  if (!existsSync(sourcePath)) return false;
  const sourceStat = lstatSync(sourcePath);
  if (sourceStat.isDirectory()) {
    mkdirSync(targetPath, { recursive: true, mode: 0o775 });
    cpSync(sourcePath, targetPath, { recursive: true, force: true, dereference: true });
    return true;
  }
  mkdirSync(dirname(targetPath), { recursive: true, mode: 0o775 });
  try { cpSync(sourcePath, targetPath, { force: true }); } catch { return false; }
  return true;
}

// ── Language route assembly ────────────────────────────────────────────────

function normalizeDeployBase(value) {
  const core = String(value || '/').replace(/^\/+|\/+$/g, '');
  return core ? `/${core}/` : '/';
}

function normalizeRoute(route) {
  const value = `/${String(route || '/').replace(/^\/+/, '')}`;
  return value === '/' ? '/' : value.replace(/\/+$/g, '');
}

function routeFromHtmlRelative(relativePath) {
  const rel = relativePath.replace(/\\/g, '/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  return `/${rel.replace(/\.html$/i, '')}`;
}

function relativeOutputForRoute(route) {
  const clean = normalizeRoute(route);
  if (clean === '/') return 'index.html';
  if (clean === '/404') return '404.html';
  const noLeading = clean.replace(/^\/+/, '');
  if (/\.[a-z0-9]+$/i.test(noLeading)) return noLeading;
  return `${noLeading}/index.html`;
}

function walkHtmlFiles(dir, prefix = '') {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walkHtmlFiles(abs, rel));
    else if (entry.isFile() && entry.name.endsWith('.html')) out.push(rel);
  }
  return out;
}

async function loadRouteLayer(codeDir, dataDir) {
  const planFile = join(codeDir, 'src', 'routes', 'build-plan.ts');
  if (!existsSync(planFile)) return null;
  try {
    const planMod = await import(pathToFileURL(planFile).href);
    if (typeof planMod.getRouteBuildPlan !== 'function') return null;
    const redirectFile = join(codeDir, 'src', 'routes', 'redirect-page.ts');
    const renderRedirectPage = existsSync(redirectFile)
      ? (await import(pathToFileURL(redirectFile).href)).renderRedirectPage
      : null;
    return { plan: planMod.getRouteBuildPlan(dataDir), renderRedirectPage };
  } catch (error) {
    console.warn('[chronicle-gen] route layer unavailable, using directory routing:', error.message);
    return null;
  }
}

function isNonLocalizedRoute(route, plan) {
  const normalized = normalizeRoute(route);
  return (plan.nonLocalizedRoutes || []).some((entry) => normalizeRoute(entry) === normalized);
}

function localizedHref(base, locale, route) {
  const prefix = locale.segment ? `${locale.segment}/` : '';
  const raw = `/${String(route || '/').replace(/^\/+/, '')}`;
  if (raw === '/') return `${base}${prefix}`;
  return `${base}${prefix}${raw.replace(/^\/+/, '')}`;
}

function copyNonLocalizedOutputs(stageDir, defaultLocaleDir, plan) {
  for (const route of plan.nonLocalizedRoutes || []) {
    const rel = relativeOutputForRoute(route);
    const source = join(defaultLocaleDir, rel);
    if (!existsSync(source) || !statSync(source).isFile()) continue;
    const target = join(stageDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
}

function writeLanguageRedirects(stageDir, plan, renderRedirectPage) {
  if (plan.mode !== 'multi' || !plan.preset.redirects) return [];
  if (typeof renderRedirectPage !== 'function') {
    throw new Error('Language route layer is present but redirect-page.ts does not export renderRedirectPage');
  }
  const base = normalizeDeployBase(process.env.BASE_PATH);
  const targetsByRoute = new Map();
  for (const locale of plan.locales) {
    const localeDir = join(stageDir, locale.segment);
    for (const rel of walkHtmlFiles(localeDir)) {
      const route = routeFromHtmlRelative(rel);
      if (isNonLocalizedRoute(route, plan)) continue;
      let targets = targetsByRoute.get(route);
      if (!targets) {
        targets = {};
        targetsByRoute.set(route, targets);
      }
      targets[locale.code] = localizedHref(base, locale, route);
    }
  }

  const written = [];
  for (const [route, targets] of targetsByRoute) {
    const rel = relativeOutputForRoute(route);
    const html = renderRedirectPage({ path: route, targets, defaultLocale: plan.defaultLocale });
    const target = join(stageDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html, 'utf8');
    written.push(rel);
  }
  return written;
}

function copyPublicRoot(codeDir, stageDir) {
  const publicDir = join(codeDir, 'public');
  if (!existsSync(publicDir)) return;
  cpSync(publicDir, stageDir, { recursive: true, force: true, dereference: true });
}

function runAstroBuild({ codeDir, dataDir, outDir, locale, keepAstroCache, profile, profileFile, mode, singleBuildMulti = false }) {
  const env = {
    ...process.env,
    CHRONICLE_DATA_DIR: resolve(dataDir),
    DATA_SOURCE: 'local',
    CHRONICLE_OUT_DIR: resolve(outDir),
    CHRONICLE_LOCALE_SEGMENT: locale?.segment || '',
    CHRONICLE_LOCALE: locale?.code || '',
    CHRONICLE_LANGUAGE_MODE: mode || '',
    CHRONICLE_MULTI_SINGLE_BUILD: singleBuildMulti ? '1' : '',
    NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=768',
    ...(keepAstroCache ? { CHRONICLE_KEEP_ASTRO_CACHE: '1' } : {}),
    ...(isProfileEnabled() ? {
      CHRONICLE_PROFILE: '1',
      CHRONICLE_PROFILE_OUT: profileFile,
      CHRONICLE_PROFILE_SIDE: 'astro',
    } : {}),
  };
  execSync('npm run build', { cwd: codeDir, stdio: 'inherit', env });
}

async function buildMultiLocale({ routeLayer, dataDir, codeDir, targetDir, keepAstroCache, profile, profileFile }) {
  if (!routeLayer?.plan) throw new Error('Language route layer is missing');
  const plan = routeLayer.plan;
  const targetAbs = resolve(targetDir);
  const stageDir = `${targetAbs}.stage-${Date.now()}`;
  if (existsSync(stageDir)) rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(dirname(stageDir), { recursive: true });
  mkdirSync(stageDir, { recursive: true });

  try {
    if (process.env.CHRONICLE_MULTI_BUILD === 'per-locale') {
      for (const locale of plan.locales) {
        const outDir = join(stageDir, locale.segment);
        console.log(`[chronicle-gen]   locale ${locale.code}${locale.segment ? ` (${locale.prefix})` : ''}`);
        runAstroBuild({ codeDir, dataDir, outDir, locale, keepAstroCache, profile, profileFile, mode: plan.mode });
        if (!existsSync(outDir)) throw new Error(`Locale build output not found: ${outDir}`);
      }
    } else {
      // Build every locale route tree in one Astro pass. The locale-prefixed
      // routes are injected in astro.config; shared content indexing, image
      // processing, CSS bundling and assets are therefore paid once.
      console.log(`[chronicle-gen]   single Astro build for ${plan.locales.map((entry) => entry.code).join(', ')}`);
      runAstroBuild({
        codeDir,
        dataDir,
        outDir: stageDir,
        locale: null,
        keepAstroCache,
        profile,
        profileFile,
        mode: plan.mode,
        singleBuildMulti: true,
      });
      if (!existsSync(stageDir)) throw new Error(`Multi-language build output not found: ${stageDir}`);
    }

    const defaultLocale = plan.locales.find((entry) => entry.code === plan.defaultLocale) || plan.locales[0];
    const defaultLocaleDir = join(stageDir, defaultLocale.segment);
    copyPublicRoot(codeDir, stageDir);
    copyNonLocalizedOutputs(stageDir, defaultLocaleDir, plan);
    writeLanguageRedirects(stageDir, plan, routeLayer.renderRedirectPage);

    ensureWritableTree(stageDir);
    ensureWritableTree(targetAbs);
    rmSync(targetAbs, { recursive: true, force: true });
    renameWithRetry(stageDir, targetAbs);
    ensureWritableTree(targetAbs);
    return { distDir: targetAbs, copiedPaths: ['*'], granularity: 'full' };
  } catch (error) {
    if (existsSync(stageDir)) rmSync(stageDir, { recursive: true, force: true });
    throw error;
  }
}

// ── Settings sync (no-op in Aurora) ─────────────────────────

async function syncBuildSettings(dataDir, codeDir) {
  // Aurora: template reads YAML directly via CHRONICLE_DATA_DIR.
  // Public assets are selectively copied post-build — no full data/ symlink needed.
}

// ── Output sync ───────────────────────────────────────────

function syncBuildOutputByGranularity(distDir, targetDir, granularity) {
  const normalized = (granularity || 'full').trim().toLowerCase();
  if (!['full', 'posts', 'index'].includes(normalized)) {
    throw new Error(`Invalid granularity: ${granularity}`);
  }

  mkdirSync(targetDir, { recursive: true, mode: 0o775 });

  if (normalized === 'full') {
    const stageDir = `${targetDir}.stage-${Date.now()}`;
    if (existsSync(stageDir)) rmSync(stageDir, { recursive: true, force: true });

    mkdirSync(stageDir, { recursive: true, mode: 0o775 });
    cpSync(distDir, stageDir, { recursive: true, force: true, dereference: true });
    ensureWritableTree(stageDir);
    ensureWritableTree(targetDir);
    rmSync(targetDir, { recursive: true, force: true });
    renameWithRetry(stageDir, targetDir);
    ensureWritableTree(targetDir);
    return { granularity: normalized, copiedPaths: ['*'], targetDir };
  }

  const copiedPaths = [];
  const copyIfExists = (relativePath) => {
    const src = join(distDir, relativePath);
    const dst = join(targetDir, relativePath);
    if (copyEntry(src, dst)) copiedPaths.push(relativePath);
  };

  copyIfExists('assets');

  if (normalized === 'index') {
    copyIfExists('index.html');
    copyIfExists('blogs');
    copyIfExists('friends');
    copyIfExists('search');
    copyIfExists('post');
    copyIfExists(join('en', 'index.html'));
    copyIfExists(join('zh', 'index.html'));
  } else if (normalized === 'posts') {
    copyIfExists('blogs');
    copyIfExists('friends');
    copyIfExists('search');
    copyIfExists('post');
    copyIfExists(join('en', 'blogs'));
    copyIfExists(join('zh', 'blogs'));
    copyIfExists(join('en', 'post'));
    copyIfExists(join('zh', 'post'));
  }

  ensureWritableTree(targetDir);
  return { granularity: normalized, copiedPaths, targetDir };
}

// ── Main build function ───────────────────────────────────

/**
 * Run a complete Astro SSG build.
 *
 * @param {{ dataDir: string, codeDir: string, targetDir: string, granularity?: string, keepAstroCache?: boolean, profile?: boolean, force?: boolean }} opts
 * @returns {{ success: boolean, skipped?: boolean, codeDir: string, targetDir: string, granularity: string, copiedPaths: string[], duration: number, distDir: string }}
 */
export async function runBuild({ dataDir, codeDir, targetDir, granularity, keepAstroCache, profile, force }) {
  if (!codeDir || !existsSync(codeDir)) {
    throw new Error(`Frontend code dir not found: ${codeDir}`);
  }
  if (!targetDir || targetDir === parse(targetDir).root) {
    throw new Error(`Invalid build target dir: ${targetDir}`);
  }

  const startTime = Date.now();
  if (profile) setProfileEnabled(true);
  const profileFile = getProfileFile();

  const routeLayer = await loadRouteLayer(resolve(codeDir), dataDir);
  const routePlan = routeLayer?.plan || null;
  const routeMode = routePlan?.mode || 'single';

  // ── Phase 0: short-circuit when nothing that affects the output changed ──
  // Only a full build can be skipped: partial granularities rewrite a subset of
  // the target and must always run.
  const isFullBuild = !granularity || granularity === 'full';
  if (routeMode === 'multi' && !isFullBuild) {
    throw new Error('Multi-language builds require --granularity full');
  }
  const buildSignature = isFullBuild ? computeBuildSignature({ dataDir, codeDir }) : null;
  if (buildSignature && !force && isUpToDate({ codeDir, targetDir, signature: buildSignature })) {
    const duration = Date.now() - startTime;
    console.log(`[chronicle-gen] no changes since the last build (${buildSignature.slice(0, 12)}) — skipped in ${duration}ms`);
    return {
      success: true,
      skipped: true,
      codeDir,
      targetDir,
      granularity: 'full',
      copiedPaths: [],
      duration,
      distDir: routeMode === 'multi' ? resolve(targetDir) : join(codeDir, 'dist'),
    };
  }

  // ── Phase 1: content model preflight ───────────────────────────────
  //    Refuse data this build cannot read (site.yml `contentModel`;
  //    warns when the marker is absent).
  console.log('[chronicle-gen] ▸ 1/3 content-model preflight');
  const tPreflight = performance.now();
  assertContentModel(dataDir);

  // Sync settings (no-op in Aurora)
  await syncBuildSettings(dataDir, codeDir);
  recordPhase('1/3 content-model preflight', performance.now() - tPreflight);

  // ── Phase 2: Astro build ───────────────────────────────────────────
  // posts/index.json is rebuilt by the template itself: the chronicle-data-index
  // integration in astro.config.mjs runs before any page renders, so
  // `astro build` (not just this generator) has a fresh index.
  // The vite plugin chronicle-asset-pipeline handles image compression + asset
  // copying inside this step, so its cost lands in the hooks table.
  console.log('[chronicle-gen] ▸ 2/3 astro build');
  const tBuild = performance.now();
  let distDir;
  let result;
  if (routeMode === 'multi') {
    result = await buildMultiLocale({
      routeLayer,
      dataDir,
      codeDir,
      targetDir,
      keepAstroCache,
      profile,
      profileFile,
    });
    distDir = result.distDir;
  } else {
    const singleLocale = routePlan?.locales?.[0] || { code: '', segment: '' };
    const outDir = resolve(codeDir, 'dist');
    runAstroBuild({
      codeDir,
      dataDir,
      outDir,
      locale: singleLocale,
      keepAstroCache,
      profile,
      profileFile,
      mode: 'single',
    });
    if (!existsSync(outDir)) {
      throw new Error(`Build output not found: ${outDir}`);
    }
    distDir = outDir;
  }
  recordPhase('2/3 astro build', performance.now() - tBuild);

  // ── Phase 3: sync output to target ─────────────────────────────────
  if (routeMode !== 'multi') {
    console.log('[chronicle-gen] ▸ 3/3 sync output');
    const tSync = performance.now();
    result = syncBuildOutputByGranularity(distDir, targetDir, granularity || 'full');
    recordPhase('3/3 sync output', performance.now() - tSync);
  }
  const duration = Date.now() - startTime;

  // Record what this build was made from, so the next invocation can skip.
  if (buildSignature) {
    writeManifest(codeDir, {
      signature: buildSignature,
      targetDir,
      distDir,
      at: new Date().toISOString(),
    });
  }

  console.log(`[chronicle-gen] Build completed in ${duration}ms`);

  if (isProfileEnabled()) {
    // Merge the hook timings the Astro child wrote on its way out.
    flushProfile({ hooks: readProfile(profileFile)?.hooks ?? [] });
    printBuildReport(profileFile);
  }

  return {
    success: true,
    codeDir,
    targetDir,
    granularity: result.granularity,
    copiedPaths: result.copiedPaths,
    duration,
    distDir,
  };
}

// ── CLI entry ─────────────────────────────────────────────

export function buildCommand(argv = []) {
  const args = parseArgs(argv);
  doBuild(args);
}

async function doBuild(args) {
  if (!args.dataDir || !args.codeDir || !args.targetDir) {
    console.error('Usage: npx chronicle-gen build --dataDir <path> --codeDir <path> --targetDir <path> [--granularity full|posts|index] [--keep-astro-cache] [--profile] [--force]');
    process.exit(1);
  }

  try {
    const result = await runBuild(args);
    console.log(JSON.stringify(result));
  } catch (err) {
    console.error('[chronicle-gen] Build failed:', err.message);
    process.exit(1);
  }
}
