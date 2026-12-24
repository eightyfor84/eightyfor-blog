import { defineConfig, envField } from 'astro/config';
import { readFileSync, existsSync, readdirSync, copyFileSync, mkdirSync, statSync, writeFileSync, rmSync, createReadStream, renameSync, unlinkSync } from 'fs';
import { createHash } from 'crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { dirname, join, extname, parse, relative, resolve } from 'path';

import icon from 'astro-icon';
import { checkContentModel, formatContentModelIssue } from '../shared/src/contentModel.ts';
import { rebuildPostIndex } from '../gen/src/builder/indexer.mjs';
import { withBuildProfile, flushProfile } from '../gen/src/builder/profile.mjs';
import { normalizePostIndex } from '../shared/src/postIndex.ts';
import { assignCollectionSlugs } from '../shared/src/collections.ts';
import { readFriendStoryTerms } from './src/plugins/friends/data.ts';
import { pickUiRuntimeName } from './src/ui-runtime/selection.ts';
import { loadMergedSiteConfig } from './src/utils/site/pluginConfigs.ts';
import { resolveLanguageSettings } from './src/utils/site/languageSettings.ts';
import { siteConfig as routeSiteConfig } from './src/site.config.ts';
import { pruneColorModeCss } from './src/utils/css/pruneColorMode.mjs';
import { IMAGE_WIDTHS as PIPELINE_IMAGE_WIDTHS, createMarkupReader, planImageWork, variantCacheKey } from './astro-media-pipeline.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const UI_RUNTIME_DIR = join(__dirname, 'src', 'ui-runtime');
const ACTIVE_UI_RUNTIME = pickUiRuntimeName(
  readdirSync(UI_RUNTIME_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => readdirSync(join(UI_RUNTIME_DIR, name)).some((file) => /^manifest\./.test(file))),
);
const pkg = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf-8'));
// Single source of truth for the template version: the root package.json.
const rootPkg = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf-8'));
const VERSION = rootPkg.version || pkg.version;
// Deploy base path: '/' for a domain root, '/repo/' for a GitHub Pages project
// site. CI passes BASE_PATH; absolute links rendered by the template go through
// src/utils/routing/basePath.ts so they follow this value.
//
// Language routing is a source-level route layer. Multi-language builds inject
// locale-prefixed routes and run once; the legacy per-locale path (and a
// single-locale base override) still passes CHRONICLE_LOCALE_SEGMENT and uses
// `<deploy-base>/<locale>/` as the Astro base.
const deployBase = ('/' + (process.env.BASE_PATH || '/').replace(/^\/+|\/+$/g, '') + '/').replace(/^\/\/$/, '/');
const localeSegment = String(process.env.CHRONICLE_LOCALE_SEGMENT || '').replace(/^\/+|\/+$/g, '');
const BASE_PATH = (() => {
  const core = `${deployBase}${localeSegment}`.replace(/^\/+|\/+$/g, '');
  return core ? `/${core}/` : '/';
})();
// Each language build writes to its own final output directory. The builder
// passes this explicitly; bare Astro builds keep the conventional dist/ dir.
const BUILD_OUT_DIR = process.env.CHRONICLE_OUT_DIR
  ? resolve(process.env.CHRONICLE_OUT_DIR)
  : join(__dirname, 'dist');
const ROUTE_LAYER_AVAILABLE = existsSync(join(__dirname, 'src', 'routes', 'build-plan.ts'));
const REQUESTED_LANGUAGE_MODE = process.env.CHRONICLE_LANGUAGE_MODE;
const IS_ASTRO_BUILD = process.argv.includes('build');
// gen's multi-language build used to spawn one Astro build per locale. With
// this flag it builds once and injects the locale-prefixed page routes below.
const MULTI_SINGLE_BUILD = process.env.CHRONICLE_MULTI_SINGLE_BUILD === '1';

// ── Image formats to compress ─────────────────────────────
const IMG_RE = /\.(jpg|jpeg|png|gif)$/i;

/** Responsive image widths emitted for jpg/jpeg/png sources (see utils/responsiveImage.ts). */
const IMAGE_WIDTHS = [160, 360, 720, 1440];
// Keep the literal above for the source-level contract tests; runtime work uses
// the shared list exported by the pipeline helper.
if (PIPELINE_IMAGE_WIDTHS.join(',') !== IMAGE_WIDTHS.join(',')) {
  throw new Error('[chronicle-asset-pipeline] image width ladder is out of sync');
}

// ── Background video guardrail ────────────────────────────
// Videos are copied verbatim (sharp can't decode them), so an oversized source
// lands on the CDN as-is. Warn (never fail) when a background video exceeds the
// threshold — the author should compress it with `scripts/convert-video.mjs`.
// statSync only — no ffmpeg dependency at build time.
const BG_VIDEO_RE = /\.(mp4|webm|mov|ogg)$/i;
const BG_VIDEO_MAX_MB = Number(process.env.CHRONICLE_BG_VIDEO_MAX_MB || 10);
let _sharpMod = null;
let _sharpLoaded = false;
// Resolve sharp from the repository root, not from this package: Vite loads the
// config with its own resolver and the workspace hoists sharp to the root
// node_modules. A dynamic import() here runs after the Vite module runner has
// closed, so this is a plain require.
const _requireFromRoot = createRequire(join(__dirname, '..', '..', 'package.json'));
function loadSharp() {
  if (!_sharpLoaded) {
    _sharpLoaded = true;
    try {
      _sharpMod = _requireFromRoot('sharp');
    } catch (error) {
      _sharpMod = null;
      console.warn('[astro] sharp not available — skipping image compression', error?.message || '');
    }
  }
  return _sharpMod;
}

const DATA_DIR = process.env.CHRONICLE_DATA_DIR || join(__dirname, '..', '..', 'data');
// `npm run gallery` sets this internally. The gallery uses the active data
// directory for real settings; the flag only opts this dev session into the
// development-only gallery routes.
const GALLERY_DEV = process.env.CHRONICLE_GALLERY === '1';

// Dev-only request locale carrier. Middleware reads this same global key; a
// plain header/query marker is lost when Vite rewrites the request URL.
const DEV_LOCALE_ALS = new AsyncLocalStorage();
globalThis.__chronicleDevLocaleALS = DEV_LOCALE_ALS;

// ── Full-text search index (build-time only) ───────────
// data/ 是唯一数据源；full_index.json 只在构建时写入 dist，不进 data/。
function readSiteConfig() {
  try {
    return loadMergedSiteConfig(DATA_DIR);
  } catch {}
  return {};
}

// Module-level site config (used by feature flags).
const siteConfig = readSiteConfig();
// Static color lock: when the CMS fixes a light/dark scheme, the opposite
// color CSS is unreachable. Prune generated CSS and inline critical styles.
const appearanceSettings = siteConfig?.appearance && typeof siteConfig.appearance === 'object'
  ? siteConfig.appearance
  : {};
const configuredColorScheme = String(
  appearanceSettings.colorScheme ?? appearanceSettings.theme ?? siteConfig?.colorScheme ?? 'follow',
).toLowerCase();
const lockColorScheme = appearanceSettings.lockColorScheme === true || siteConfig?.lockColorScheme === true;
const cssColorPruneMode = lockColorScheme && (configuredColorScheme === 'light' || configuredColorScheme === 'dark')
  ? configuredColorScheme
  : null;

// Language mode and active packs come from the CMS-managed `language` block in
// data/site.yml. The generator passes the requested mode explicitly for each
// locale; dev and bare Astro runs read the same data directly.
const languageSettings = resolveLanguageSettings(siteConfig?.language);
const EFFECTIVE_LANGUAGE_MODE = ROUTE_LAYER_AVAILABLE
  ? (REQUESTED_LANGUAGE_MODE === 'single' || REQUESTED_LANGUAGE_MODE === 'multi'
      ? REQUESTED_LANGUAGE_MODE
      : (IS_ASTRO_BUILD ? 'single' : languageSettings.mode))
  : 'single';
const activeLanguagePacks = EFFECTIVE_LANGUAGE_MODE === 'single'
  ? [languageSettings.defaultPack]
  : languageSettings.enabledPacks;

// ── Derived post index ────────────────────────────────────
// data/posts/index.json is a derived artifact consumed by the client (search)
// and the CMS. Rebuild it at the start of every build, so `astro build` is a
// supported entry point on its own and not only through the generator.
function chronicleDataIndex() {
  return {
    name: 'chronicle-data-index',
    hooks: {
      'astro:config:setup': ({ command }) => {
        if (command !== 'build') return;
        try {
          const count = rebuildPostIndex(DATA_DIR);
          console.log(`[chronicle] post index rebuilt: ${count} post(s)`);
        } catch (error) {
          throw new Error(`[chronicle] could not rebuild data/posts/index.json: ${error.message}`);
        }
      },
    },
  };
}

// ── Content model check ───────────────────────────────────
// data/site.yml declares which layout the site is written in (`contentModel`,
// see docs/versioning.md). The generator preflight covers `npm run build`;
// this integration makes a bare `astro build` refuse the same data before any
// page renders. In dev it only warns, so editing stays possible.
function chronicleContentModel() {
  return {
    name: 'chronicle-content-model',
    hooks: {
      'astro:config:setup': ({ command, logger }) => {
        const siteFile = join(DATA_DIR, 'site.yml');
        const check = checkContentModel(readSiteConfig(), { siteFound: existsSync(siteFile) });
        if (check.level === 'ok') return;
        const issue = formatContentModelIssue(check, siteFile);
        if (check.level !== 'error') {
          logger.warn(issue);
          return;
        }
        if (command === 'build') throw new Error(issue);
        // Dev keeps running so the author can still edit; only a build stops.
        const notice = formatContentModelIssue({ ...check, level: 'warn' }, siteFile);
        logger.warn(`${notice}\n    (this ${command} run continues; a production build stops here)`);
      },
    },
  };
}

// ── Brand icons: directory-as-setting, like avatars ────────
// Drop files into data/branding/ (favicon.svg, favicon-32.png, favicon.ico,
// apple-touch-icon.png, icon-192.png, icon-512.png) and they are used as-is.
// With appearance.useAvatarAsIcon, the avatar from data/avatar/ fills any slot
// that has no explicit file.
function brandIconType(href) {
  const ext = extname(href).toLowerCase();
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.ico') return 'image/x-icon';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

function resolveBrandIcons() {
  const brandingDir = join(DATA_DIR, 'branding');
  const avatarDir = join(DATA_DIR, 'avatar');
  const custom = (file) => (existsSync(join(brandingDir, file)) ? `/branding/${file}` : '');

  let avatar = '';
  try {
    const files = readdirSync(avatarDir)
      .filter((file) => /\.(svg|png|jpe?g|webp|avif|gif)$/i.test(file) && !file.startsWith('.'));
    // Prefer the site profile avatar (data/avatar/site.*); if it does not
    // exist, fall back to the first image for older single-avatar sites.
    const siteAvatar = files.find((file) => parse(file).name === 'site');
    const chosen = siteAvatar || files[0];
    if (chosen) avatar = `/data/avatar/${chosen}`;
  } catch { /* no avatar directory */ }

  const useAvatar = (siteConfig.appearance?.useAvatarAsIcon === true || siteConfig.useAvatarAsIcon === true) && Boolean(avatar);
  const avatarOr = (fallback) => (useAvatar ? avatar : fallback);

  const svg = custom('favicon.svg');
  const png = custom('favicon-32.png') || custom('favicon.png');
  const ico = custom('favicon.ico');
  const apple = custom('apple-touch-icon.png') || avatarOr('');
  const icon192 = custom('icon-192.png') || avatarOr('/favicon-192.png');
  const icon512 = custom('icon-512.png') || avatarOr('/favicon-512.png');

  const primary = svg
    ? { href: svg, type: 'image/svg+xml' }
    : png
      ? { href: png, type: brandIconType(png), sizes: '32x32' }
      : ico
        ? { href: ico, type: 'image/x-icon' }
        : useAvatar
          ? { href: avatar, type: brandIconType(avatar) }
          : { href: '/favicon.svg', type: 'image/svg+xml' };

  const pngLink = png
    ? { href: png, type: brandIconType(png), sizes: '32x32' }
    : useAvatar
      ? { href: avatar, type: brandIconType(avatar), sizes: 'any' }
      : { href: '/favicon-32.png', type: 'image/png', sizes: '32x32' };

  const manifestIcons = [
    { src: icon192, sizes: custom('icon-192.png') || !useAvatar ? '192x192' : 'any', type: brandIconType(icon192) },
    { src: icon512, sizes: custom('icon-512.png') || !useAvatar ? '512x512' : 'any', type: brandIconType(icon512) },
  ].filter((icon, index, list) => list.findIndex((other) => other.src === icon.src) === index);

  return {
    primary,
    pngLink,
    appleTouch: apple || '/apple-touch-icon.png',
    manifestIcons,
    themeColor: /^#[0-9a-fA-F]{6}$/.test(String(siteConfig.appearance?.accent || '')) ? siteConfig.appearance.accent : '#10b981',
  };
}

const BRAND_ICONS = resolveBrandIcons();

// Deploy-time origin (see README → Deployment).
// CI sets SITE_URL; local dev falls back to localhost. Absolute links in
// rss.xml / sitemap.xml / robots.txt come from here, so a production build
// without this env var would ship localhost URLs. The `env.schema` below is the
// typed contract for code importing from `astro:env/server` and validates the
// value as an absolute URL.
const SITE_URL = (process.env.SITE_URL || 'http://localhost:4321').trim().replace(/\/+$/, '');
try {
  const parsed = new URL(SITE_URL);
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    console.warn(`[chronicle] SITE_URL should be an origin only (no path), got: ${SITE_URL}`);
  }
} catch {
  // Not an absolute URL: `env.schema` below (`SITE_URL`, `url: true`) reports
  // it with Astro's standard env-validation error, with the field name.
}

function isFullTextEnabled() {
  const site = readSiteConfig();
  if (site.search?.enabled === false) return false;
  // Full-text search is opt-out — on by default (aligned with the schema).
  return (site.search?.fullTextSearch ?? site.fullTextSearch ?? site.featureFlags?.fullTextSearch) !== false;
}

// Strip a `---` … `---` YAML frontmatter block; return the remaining body.
function stripFrontmatter(content) {
  const m = String(content || '').match(/^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  return m ? content.slice(m[0].length) : content;
}

// Coarse markdown → plain text (sufficient for a search index; not a full render).
function markdownToPlainText(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')          // code fences
    .replace(/`([^`]+)`/g, '$1')              // inline code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')    // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')  // links → text
    .replace(/^#{1,6}\s+/gm, '')              // headings
    .replace(/^\s*[-*+]\s+/gm, '')            // list bullets
    .replace(/^\s*\d+\.\s+/gm, '')            // ordered list
    .replace(/[*_~>]{1,3}/g, '')              // emphasis / blockquote markers
    .replace(/\s+/g, ' ')
    .trim();
}

// The asset pipeline is a Vite plugin, but its asset sync must run once per
// build and *after* Astro has copied `public/` into dist. `closeBundle` fires
// once per Rollup environment, and the early ones run before that copy, so the
// sync is triggered explicitly from `astro:build:done` (chronicle-asset-sync).
let assetPipeline = null;
let buildFullIndexRef = null;

// ── Shared HTML store for the post-processing hooks ──────────────────
// Several integrations each walk dist and read/rewrite every page. Reading
// from disk once per hook is pure I/O: the HTML is small enough to keep in
// memory for one build. Hooks read through this store and write back into it;
// one flush persists the result. Each hook still sees exactly the bytes the
// previous hook produced. CHRONICLE_HTML_CACHE=0 restores direct disk I/O.
const htmlCacheEnabled = process.env.CHRONICLE_HTML_CACHE !== '0';
const htmlStore = new Map(); // abs path -> { html, dirty }
function readHtml(abs) {
  if (!htmlCacheEnabled) return readFileSync(abs, 'utf-8');
  const hit = htmlStore.get(abs);
  if (hit) return hit.html;
  const html = readFileSync(abs, 'utf-8');
  htmlStore.set(abs, { html, dirty: false });
  return html;
}
function writeHtml(abs, html) {
  if (!htmlCacheEnabled) { writeFileSync(abs, html, 'utf-8'); return; }
  const hit = htmlStore.get(abs);
  if (hit) { hit.html = html; hit.dirty = true; }
  else htmlStore.set(abs, { html, dirty: true });
}
function flushHtml() {
  if (!htmlCacheEnabled) return;
  for (const [abs, entry] of htmlStore) {
    if (!entry.dirty) continue;
    writeFileSync(abs, entry.html, 'utf-8');
    entry.dirty = false;
  }
}

// Dev-only language routes. One Astro dev server keeps the root route tree;
// this middleware maps /<locale>/* onto it and passes the request locale to
// Astro middleware through an AsyncLocalStorage value.
function chronicleDevPostsIndexMiddleware(req, res, next) {
  let pathname = '';
  try { pathname = new URL(req.url || '/', 'http://localhost').pathname; } catch { return next(); }
  if (BASE_PATH !== '/' && pathname.startsWith(BASE_PATH)) {
    pathname = `/${pathname.slice(BASE_PATH.length)}`;
  }
  if (EFFECTIVE_LANGUAGE_MODE === 'multi') {
    const localeSegment = pathname.split('/').filter(Boolean)[0];
    if (activeLanguagePacks.some((locale) => locale.segment === localeSegment)) {
      pathname = `/${pathname.slice(localeSegment.length + 1)}`;
    }
  }
  const fullMatch = /^\/posts\/full_index(?:\.([\w-]+))?\.json$/.exec(pathname);
  if (pathname !== '/posts/index.json' && !fullMatch) return next();
  try {
    const indexSrc = join(DATA_DIR, 'posts', 'index.json');
    if (!existsSync(indexSrc)) { res.statusCode = 404; res.end('Not found'); return; }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (pathname === '/posts/index.json') {
      res.end(readFileSync(indexSrc, 'utf-8'));
      return;
    }
    const rawIndex = JSON.parse(readFileSync(indexSrc, 'utf-8'));
    const entries = normalizePostIndex(rawIndex);
    if (typeof buildFullIndexRef !== 'function') {
      res.end(JSON.stringify([]));
      return;
    }
    res.end(JSON.stringify(buildFullIndexRef(entries, fullMatch?.[1] || 'en')));
  } catch (e) {
    res.statusCode = 500;
    res.end('Failed to build search index');
  }
}

function chronicleLanguageDevRoutes() {
  return {
    name: 'chronicle-language-dev-routes',
    apply: 'serve',
    configureServer(server) {
      // Serve derived search indexes before Astro's root-level [module] route
      // can claim /posts/index.json as a missing plugin page.
      if (EFFECTIVE_LANGUAGE_MODE !== 'multi') {
        server.middlewares.use(chronicleDevPostsIndexMiddleware);
        return;
      }
      const basePrefix = BASE_PATH.replace(/\/+$/g, '');
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        const url = new URL(req.url, 'http://chronicle.local');
        let relative = url.pathname;
        let hadBase = false;
        if (basePrefix && (relative === basePrefix || relative.startsWith(`${basePrefix}/`))) {
          relative = relative.slice(basePrefix.length) || '/';
          hadBase = true;
        }
        const segments = relative.split('/').filter(Boolean);
        const entry = activeLanguagePacks.find((locale) => locale.segment === segments[0]);
        if (entry) {
          const rest = relative.slice(entry.segment.length + 1) || '/';
          const nextPath = (hadBase ? basePrefix : '') + rest;
          req.url = nextPath + url.search;
          return DEV_LOCALE_ALS.run(entry.code, () => next());
        }
        if (relative === '/') {
          const defaultLocale = languageSettings.defaultPack;
          res.writeHead(302, { Location: `${BASE_PATH}${defaultLocale.segment}/` });
          res.end();
          return;
        }
        const isInternal = relative.startsWith('/@')
          || relative.startsWith('/__')
          || relative.startsWith('/src/')
          || relative.startsWith('/node_modules/')
          || relative.startsWith('/_astro/');
        const lastSegment = relative.split('/').pop() || '';
        if (!isInternal && !lastSegment.includes('.')) {
          const defaultLocale = languageSettings.defaultPack;
          res.writeHead(302, { Location: `${BASE_PATH}${defaultLocale.segment}${relative}${url.search}` });
          res.end();
          return;
        }
        next();
      });
      server.middlewares.use(chronicleDevPostsIndexMiddleware);
    },
  };
}

/**
 * The design gallery is a development-only entrypoint. It is injected only
 * while `npm run gallery` is running `astro dev`; production builds never see
 * the route or its source module.
 */
function chronicleGalleryDevRoute() {
  return {
    name: 'chronicle-gallery-dev-route',
    hooks: {
      'astro:config:setup': ({ command, injectRoute }) => {
        if (command !== 'dev' || !GALLERY_DEV) return;
        injectRoute({ pattern: '/__gallery', entrypoint: './src/dev/gallery.astro' });
      },
    },
  };
}

/**
 * In gallery mode the Astro "Local" URL and `/gallery` both land on the
 * development gallery instead of the normal site home. Installed before the
 * language dev middleware so multi-language data does not redirect `/` to its
 * default locale first.
 */
function chronicleGalleryDevServer() {
  return {
    name: 'chronicle-gallery-dev-server',
    apply: 'serve',
    configureServer(server) {
      if (!GALLERY_DEV) return;
      const basePrefix = BASE_PATH.replace(/\/+$/, '');
      const galleryAssetsDir = join(__dirname, 'src', 'dev', 'gallery-fixtures', 'assets');
      const assetMime = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
        '.txt': 'text/plain; charset=utf-8',
        '.md': 'text/markdown; charset=utf-8',
      };
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        const url = new URL(req.url, 'http://chronicle.local');
        let pathname = url.pathname;
        if (basePrefix && (pathname === basePrefix || pathname.startsWith(`${basePrefix}/`))) {
          pathname = pathname.slice(basePrefix.length) || '/';
        }
        // Fixture attachments for the Markdown showcase. `asset://meow.jpg`
        // comes through the shared `/assets` namespace; relative showcase
        // images use the explicit `/gallery-assets` base.
        let assetName = pathname === '/assets/meow.jpg' ? 'meow.jpg' : '';
        if (pathname.startsWith('/gallery-assets/')) {
          try { assetName = decodeURIComponent(pathname.slice('/gallery-assets/'.length)); } catch { assetName = ''; }
        }
        if ((req.method === 'GET' || req.method === 'HEAD') && assetName && !assetName.includes('/') && !assetName.includes('\\') && !assetName.includes('..')) {
          const assetFile = join(galleryAssetsDir, assetName);
          if (existsSync(assetFile) && statSync(assetFile).isFile()) {
            res.statusCode = 200;
            res.setHeader('Content-Type', assetMime[extname(assetFile).toLowerCase()] || 'application/octet-stream');
            res.setHeader('Cache-Control', 'no-store');
            if (req.method === 'HEAD') res.end(); else res.end(readFileSync(assetFile));
            return;
          }
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const normalized = pathname.replace(/\/+$/, '') || '/';
        if (normalized === '/' || normalized === '/gallery') {
          res.statusCode = 302;
          res.setHeader('Location', `${basePrefix}/__gallery${url.search}`);
          res.end();
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  site: SITE_URL,
  base: BASE_PATH,
  outDir: BUILD_OUT_DIR,
  output: 'static',
  // ── Build-time deploy config (astro:env) ──────────────────
  // `site` / `base` above still read process.env: the env module is not
  // available that early in config resolution. This schema is the typed
  // contract for everything that imports from `astro:env/server`, and it
  // validates the values at build start: SITE_URL must be an absolute URL and
  // BASE_PATH must start with "/". Both are optional so local builds keep
  // working without them.
  env: {
    schema: {
      SITE_URL: envField.string({ context: 'server', access: 'public', optional: true, url: true }),
      BASE_PATH: envField.string({ context: 'server', access: 'public', optional: true }),
    },
  },
  // Deferred prefetch — Astro's built-in `prefetch` config injects prefetch.js +
  // preload-helper.js (~4 KiB) into the initial bundle, hurting FCP. Instead, we
  // defer: a tiny custom prefetcher in Layout.astro activates after the page is
  // idle (requestIdleCallback / 2s fallback), so the first paint is unaffected and
  // subsequent navigations still benefit from pre-warmed pages.
  integrations: withBuildProfile([
    chronicleGalleryDevRoute(),
    chronicleContentModel(),
    chronicleDataIndex(),
    // ── 插件注册清单生成（构建期）：样式严格跟插件走 ──
    // 只 import「启用」的插件 manifest（读 site.yml featureFlags）——禁用/删除的插件
    // manifest 不被 import → 组件/样式完全不进 bundle。生成 src/plugins/generated-registry.ts。
    {
      name: 'chronicle-plugin-registry',
      hooks: {
        'astro:config:setup': () => {
          try {
            const pluginsDir = join(__dirname, 'src', 'plugins');
            // site.yml 配置（组内禁用判断需要——cfg 提升到 generate 顶层作用域）
            const cfg = readSiteConfig();
            const lines = [
              '// AUTO-GENERATED by chronicle-plugin-registry (astro.config) — 勿手改',
              '// 仅 import 启用的插件 manifest：禁用/删除的插件组件与样式不进 bundle（样式跟插件）',
              "import { registerPlugin } from './registry';",
            ];

            const localeImports = [];
            const localeEntries = [];
            // In single-language mode only the default pack enters the bundle;
            // multi mode imports every enabled pack that the plugin provides.
            const activeLocales = activeLanguagePacks;
            for (const entry of readdirSync(pluginsDir, { withFileTypes: true })) {
              if (!entry.isDirectory()) continue;
              const mf = join(pluginsDir, entry.name, 'manifest.ts');
              if (!existsSync(mf)) continue;
              const src = readFileSync(mf, 'utf-8');
              const ff = src.match(/featureFlag:\s*'([^']+)'/)?.[1];
              // 禁用：组内开关键（site.yml 按插件分组——组名 = 插件目录名，键 = featureFlag 名）
              if (ff && cfg[entry.name]?.[ff] === false) continue;
              const v = 'm_' + entry.name.replace(/[^a-zA-Z0-9]/g, '_');
              lines.push(`import ${v} from './${entry.name}/manifest'; registerPlugin(${v});`);

              // Plugin translations live next to the plugin, not in src/locales.
              // Only enabled plugins and active language packs are imported.
              const localeProps = [];
              for (const locale of activeLocales) {
                const file = join(pluginsDir, entry.name, 'locales', `${locale.code}.json`);
                if (!existsSync(file)) continue;
                const suffix = locale.code.replace(/[^a-zA-Z0-9]/g, '_');
                const identifier = `${v}_${suffix}`;
                localeImports.push(`import ${identifier} from './${entry.name}/locales/${locale.code}.json';`);
                localeProps.push(`${JSON.stringify(locale.code)}: ${identifier}`);
              }
              if (localeProps.length > 0) {
                localeEntries.push(`  { ${localeProps.join(', ')} },`);
              }
            }
            lines.push('');
            writeFileSync(join(__dirname, 'src', 'plugins', 'generated-registry.ts'), lines.join('\n'));

            const localeLines = [
              '// AUTO-GENERATED by chronicle-plugin-registry (astro.config) — do not edit',
              '// Only enabled plugins contribute translations; core locales stay plugin-free.',
              ...localeImports,
              '',
              'export const pluginLocales = [',
              ...localeEntries,
              '];',
              '',
            ];
            writeFileSync(join(__dirname, 'src', 'plugins', 'generated-locales.ts'), localeLines.join('\n'));
          } catch { /* ignore */ }
        },
      },
    },
    icon(),

    // Single-pass localized routes (multi-language builds). The source tree
    // stays language-neutral at the routes root; inject each page under every
    // enabled locale segment and build everything once. Root routes remain for
    // non-localized files; gen replaces localized root aliases with redirects.
    (function chronicleLocalizedRoutes() {
      return {
        name: 'chronicle-localized-routes',
        hooks: {
          'astro:config:setup': ({ injectRoute }) => {
            if (!MULTI_SINGLE_BUILD || EFFECTIVE_LANGUAGE_MODE !== 'multi') return;
            const pagesDir = join(__dirname, 'src', 'pages');
            const walk = (dir, prefix) => {
              const pages = [];
              for (const entry of readdirSync(dir, { withFileTypes: true })) {
                if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
                const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
                const abs = join(dir, entry.name);
                if (entry.isDirectory()) {
                  pages.push(...walk(abs, rel));
                  continue;
                }
                if (!/\.(?:astro|ts)$/.test(entry.name)) continue;
                const withoutExt = rel.replace(/\.(?:astro|ts)$/, '');
                const segments = withoutExt.split('/');
                if (segments[segments.length - 1] === 'index') segments.pop();
                pages.push({ pattern: `/${segments.join('/')}`, entrypoint: `./src/pages/${rel}` });
              }
              return pages;
            };
            const nonLocalized = new Set(routeSiteConfig.nonLocalizedRoutes.map((route) => {
              const value = `/${String(route).replace(/^\/+|\/+$/g, '')}`;
              return value === '//' ? '/' : value;
            }));
            for (const route of walk(pagesDir, '')) {
              if (nonLocalized.has(route.pattern)) continue;
              for (const locale of languageSettings.enabledPacks) {
                if (!locale.segment) continue;
                injectRoute({
                  pattern: route.pattern === '/' ? `/${locale.segment}/` : `/${locale.segment}${route.pattern}`,
                  entrypoint: route.entrypoint,
                });
              }
            }
          },
        },
      };
    })(),

    // ── Safe HTML trim: remove only framework-generated HTML comments ──
    // Author comments inside Markdown and Marp comments are intentionally
    // untouched. Keep this allow-list narrow.
    (function chronicleHtmlCommentTrim() {
      return {
        name: 'chronicle-html-comment-trim',
        hooks: {
          'astro:build:done': async ({ dir }) => {
            const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
            const marker = /^<!--\s*(?:Critical CSS|Critical tokens|Named slot|主题 SSR|主题异步|主题运行时|字体|全局隐藏|背景层|Legacy SW|任何导航后|font-display|prerendered at build time|tocController|必须早于)/i;
            const walk = (current) => {
              for (const entry of readdirSync(current, { withFileTypes: true })) {
                const abs = join(current, entry.name);
                if (entry.isDirectory()) { walk(abs); continue }
                if (!entry.name.endsWith('.html')) continue;
                const html = readHtml(abs);
                let next = html.replace(/<!--[\s\S]*?-->/g, (comment) => marker.test(comment.trim()) ? '' : comment);
                // Plugin components can render the same stylesheet link twice
                // (sidebar + inline variants). Keep the first exact tag only.
                const seenLinks = new Set();
                next = next.replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/g, (tag) => {
                  if (seenLinks.has(tag)) return '';
                  seenLinks.add(tag);
                  return tag;
                });
                if (next !== html) writeHtml(abs, next);
              }
            };
            walk(outDir);
          },
        },
      };
    })(),

    // ── Lazy global search overlay ──────────────────────────────
    // The overlay is ~7 KB on every page even when closed. Extract its markup
    // once per locale into /search-overlay.<lang>.html and inject it on demand.
    // The component's existing script, search bootstrap and CSS stay global.
    // The global search overlay used to be extracted into
    // /search-overlay.<lang>.html and injected by a loader script. That turned
    // one UI into two lifetimes (a mask node plus a fragment that replaced it),
    // needed a hard /search fallback and could not be exercised by the dev
    // server, which has no build-time fragment. The markup now ships inline on
    // every page (~2 KB gzipped) and the heavy parts — engine, index, results —
    // still load lazily.


    // ── Extract the global search runtime from every page ─────────────
    // The overlay markup is lazy now, but its small open/close controller was
    // still inlined on every page. It is identical site-wide, so serve it once
    // as a cacheable module instead.
    (function chronicleExtractSearchRuntime() {
      return {
        name: 'chronicle-extract-search-runtime',
        hooks: {
          'astro:build:done': async ({ dir }) => {
            const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
            const runtimeDir = join(outDir, '_astro');
            const written = new Set();
            const walk = (current) => {
              for (const entry of readdirSync(current, { withFileTypes: true })) {
                const abs = join(current, entry.name);
                if (entry.isDirectory()) { walk(abs); continue }
                if (!entry.name.endsWith('.html')) continue;
                let html = readHtml(abs);
                html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g, (full, attrs = '', body = '') => {
                  // `data-keep-inline` opts a script out: the nav trigger's tiny
                  // first-paint interception must not become a deferred module,
                  // or the click that opens the mask is handled too late.
                  if (attrs.includes('data-keep-inline')) return full;
                  if (!body.includes('data-global-search-overlay') || body.trim().length < 1000) return full;
                  const hash = createHash('sha1').update(body).digest('hex').slice(0, 8);
                  const fileName = `search-runtime.${hash}.js`;
                  if (!written.has(fileName)) {
                    writeFileSync(join(runtimeDir, fileName), body.trim(), 'utf-8');
                    written.add(fileName);
                  }
                  return `<script${attrs} src="${BASE_PATH}_astro/${fileName}"></script>`;
                });
                writeHtml(abs, html);
              }
            };
            walk(outDir);
          },
        },
      };
    })(),

    // ── Extract site-wide inline shell runtimes ─────────────────────
    // Route progress and footer layout logic are identical on every page.
    // Keep only the page-specific boot snippets inline; serve the rest from
    // cacheable modules.
    // ── Preload the search engine chunk ──────────────────────────────────────
    // The overlay panel only opens once the interaction layer is ready, and
    // that layer is a dynamic import the browser discovers only after the
    // bootstrap runs (FCP + idle). On a slow link that meant the panel could
    // wait seconds after the click. A modulepreload link starts the download
    // with the rest of the page, without executing anything.
    (function chroniclePreloadSearchEngine() {
      return {
        name: 'chronicle-preload-search-engine',
        hooks: {
          'astro:build:done': async ({ dir }) => {
            const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
            const assets = join(outDir, '_astro');
            const engine = readdirSync(assets).find((name) => /^search-engine\..*\.js$/.test(name));
            if (!engine) return;
            const href = `${BASE_PATH}_astro/${engine}`;
            const tag = `<link rel="modulepreload" href="${href}" crossorigin>`;
            const walk = (current) => {
              for (const entry of readdirSync(current, { withFileTypes: true })) {
                const abs = join(current, entry.name);
                if (entry.isDirectory()) { walk(abs); continue }
                if (!entry.name.endsWith('.html')) continue;
                let html = readHtml(abs);
                if (html.includes(href)) continue;
                const at = html.search(/<\/head>/i);
                if (at < 0) continue;
                html = html.slice(0, at) + tag + html.slice(at);
                writeHtml(abs, html);
              }
            };
            walk(outDir);
          },
        },
      };
    })(),
    (function chronicleExtractShellRuntime() {
      return {
        name: 'chronicle-extract-shell-runtime',
        hooks: {
          'astro:build:done': async ({ dir }) => {
            const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
            const runtimeDir = join(outDir, '_astro');
            const written = new Set();
            const walk = (current) => {
              for (const entry of readdirSync(current, { withFileTypes: true })) {
                const abs = join(current, entry.name);
                if (entry.isDirectory()) { walk(abs); continue }
                if (!entry.name.endsWith('.html')) continue;
                let html = readHtml(abs);
                html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g, (full, attrs = '', body = '') => {
                  const isShellRuntime = (body.includes('window.__chronicleRouteProgress') || body.includes("querySelector('.site-footer')")) && body.trim().length >= 800;
                  if (!isShellRuntime) return full;
                  const hash = createHash('sha1').update(body).digest('hex').slice(0, 8);
                  const fileName = `shell-runtime.${hash}.js`;
                  if (!written.has(fileName)) {
                    writeFileSync(join(runtimeDir, fileName), body.trim(), 'utf-8');
                    written.add(fileName);
                  }
                  return `<script${attrs} src="${BASE_PATH}_astro/${fileName}"></script>`;
                });
                writeHtml(abs, html);
              }
            };
            walk(outDir);
          },
        },
      };
    })(),

    // ── Bundle page CSS and defer below-the-fold plugin styles ───────
    // Astro emits one stylesheet per component. A post page can end up with
    // 18 CSS requests. Concatenate the page's critical-path stylesheet set
    // into two hashed files — a shared core (global + utilities + Layout,
    // identical on every page) and a page-shape file — plus one async file
    // for body-level plugin styles. The shared core keeps its URL across
    // page shapes, so a visit to a second page type reuses it from cache
    // instead of re-downloading ~10 KB gz of identical rules. Fonts and
    // Markdown typography keep their own links.
    (function chronicleBundlePageCss() {
      return {
        name: 'chronicle-bundle-page-css',
        hooks: {
          'astro:build:done': async ({ dir }) => {
            const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
            const linkRe = /<link\b[^>]*\brel="stylesheet"[^>]*>/g;
            const hrefRe = /\bhref="([^"]+)"/;
            const inNoscript = (source, index) => {
              const open = source.lastIndexOf('<noscript', index);
              const close = source.lastIndexOf('</noscript>', index);
              return open > close;
            };
            const readAsset = (href) => {
              let rel = href.split('?')[0].replace(/^\/+/, '');
              const base = BASE_PATH.replace(/^\/+|\/+$/g, '');
              if (base && rel.startsWith(`${base}/`)) rel = rel.slice(base.length + 1);
              return readFileSync(join(outDir, rel), 'utf-8');
            };
            const bundleCache = new Map();
            const makeBundle = (hrefs, prefix) => {
              const unique = [...new Set(hrefs)];
              if (!unique.length) return null;
              const contents = pruneColorModeCss(unique.map(readAsset).join('\n'), cssColorPruneMode);
              const hash = createHash('sha1').update(contents).digest('hex').slice(0, 10);
              const key = `${prefix}.${hash}`;
              if (!bundleCache.has(key)) {
                const fileName = `${key}.css`;
                writeFileSync(join(outDir, '_astro', fileName), contents, 'utf-8');
                bundleCache.set(key, fileName);
              }
              return `${BASE_PATH}_astro/${bundleCache.get(key)}`;
            };
            // Core stylesheets are emitted on every page. Bundling them apart
            // from the page-shape styles keeps one immutable URL across page
            // types, so soft navigation and repeat visits reuse it. Page CSS
            // that is unlayered (.blogs/.post/.cb__*) does not share a single
            // selector with Layout.css, so moving Layout ahead of it is safe;
            // layered page CSS (chr-component) is unaffected by order.
            const CORE_FILE_RE = /\/_astro\/(?:global|utilities|Layout)\.[\w-]+\.css$/;
            const walk = (current) => {
              for (const entry of readdirSync(current, { withFileTypes: true })) {
                const abs = join(current, entry.name);
                if (entry.isDirectory()) { walk(abs); continue }
                if (!entry.name.endsWith('.html')) continue;
                let html = readHtml(abs);
                const headEnd = html.indexOf('</head>');
                if (headEnd < 0) continue;
                let head = html.slice(0, headEnd);
                let body = html.slice(headEnd);
                const baseHrefs = [];
                const asyncHrefs = [];
                for (const match of head.matchAll(linkRe)) {
                  if (inNoscript(head, match.index || 0)) continue;
                  const tag = match[0];
                  const href = tag.match(hrefRe)?.[1];
                  if (!href || !href.includes('/_astro/') || /media="print"/.test(tag)) continue;
                  if (tag.includes('data-render-blocking')) continue;
                  baseHrefs.push(href);
                }
                for (const match of body.matchAll(linkRe)) {
                  if (inNoscript(body, match.index || 0)) continue;
                  const tag = match[0];
                  const href = tag.match(hrefRe)?.[1];
                  if (!href || !href.includes('/_astro/') || /media="print"/.test(tag)) continue;
                  if (tag.includes('data-render-blocking')) continue;
                  asyncHrefs.push(href);
                }
                const coreHrefs = baseHrefs.filter((href) => CORE_FILE_RE.test(href));
                const pageHrefs = baseHrefs.filter((href) => !CORE_FILE_RE.test(href));
                const coreBundle = makeBundle(coreHrefs, 'chr-core');
                const pageBundle = makeBundle(pageHrefs, 'chr-page');
                const asyncBundle = makeBundle(asyncHrefs, 'chr-async');
                if (coreBundle || pageBundle) {
                  let inserted = false;
                  head = head.replace(linkRe, (tag) => {
                    const href = tag.match(hrefRe)?.[1];
                    if (!href || !baseHrefs.includes(href)) return tag;
                    if (inserted) return '';
                    inserted = true;
                    return [coreBundle, pageBundle]
                      .filter(Boolean)
                      .map((href2) => `<link rel="stylesheet" href="${href2}">`)
                      .join('');
                  });
                }
                if (asyncBundle) {
                  body = body.replace(linkRe, (tag) => {
                    const href = tag.match(hrefRe)?.[1];
                    if (!href || !asyncHrefs.includes(href)) return tag;
                    return '';
                  });
                  head += `<link rel="stylesheet" href="${asyncBundle}" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="${asyncBundle}"></noscript>`;
                }
                writeHtml(abs, head + body);
              }
            };
            walk(outDir);
          },
        },
      };
    })(),

    // ── Defer Astro CSS: move component CSS off the critical path ──
    // Astro bundles all component <style> blocks into /_astro/*.css <link> tags
    // in <head>. These are render-blocking by default. This integration
    // rewrites them to use media="print" + onload, so the browser paints with
    // the inline skeleton CSS first, then applies the full bundle without
    // blocking. A <noscript> fallback preserves styling with JS disabled.
    // ── Prune inline critical CSS for a locked color scheme ──
    // Component/page bundles are pruned before hashing inside
    // chronicle-bundle-page-css. Inline critical style blocks are materialized
    // directly into HTML, so transform them before the minifier runs.
    (function chroniclePruneColorModeInline() {
      return {
        name: 'chronicle-prune-color-mode-inline',
        hooks: {
          'astro:build:done': async ({ dir }) => {
            if (!cssColorPruneMode) return;
            const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
            let changed = 0;
            const STYLE_RE = /<style([^>]*)>([\s\S]*?)<\/style>/g;
            const walk = (current) => {
              for (const entry of readdirSync(current, { withFileTypes: true })) {
                const abs = join(current, entry.name);
                if (entry.isDirectory()) {
                  walk(abs);
                  continue;
                }
                if (!entry.name.endsWith('.html')) continue;
                let html = readHtml(abs);
                let count = 0;
                html = html.replace(STYLE_RE, (full, attrs, css) => {
                  if (/\btype\s*=\s*["'][^"']+["']/i.test(attrs) && !/\btype\s*=\s*["']text\/css["']/i.test(attrs)) return full;
                  const pruned = pruneColorModeCss(css, cssColorPruneMode);
                  if (pruned === css) return full;
                  count++;
                  return `<style${attrs}>${pruned}</style>`;
                });
                if (count > 0) {
                  writeHtml(abs, html);
                  changed += count;
                }
              }
            };
            walk(outDir);
            if (changed > 0) {
              console.log(`[chronicle-prune-color-css] pruned ${changed} inline style block(s) for ${cssColorPruneMode} mode`);
            }
          },
        },
      };
    })(),

    (function chronicleDeferAstroCSS() {
      // base/global consistency needs the same file and parse for every page.
      let baseCssCache = null;
      let baseMapCache = null;
      return {
        name: 'chronicle-defer-astro-css',
        hooks: {
          'astro:build:done': async ({ dir, pages }) => {
            // Links carrying data-render-blocking stay on the critical path on
            // purpose (see [lang]/post/[id].astro — chronicle-markdown.css owns the
            // article typography metrics; deferring it reflowed the whole post after
            // first paint → CLS ~0.8).
            const CSS_LINK_RE = /<link\b[^>]*rel="stylesheet"[^>]*href="(\/_astro\/[^"]+\.css)"[^>]*>/gi;
            const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
            // Component CSS (chr-core / chr-page / chronicle-markdown) normally
            // blocks rendering. Deferring it lets the inlined critical CSS paint
            // first: measured FCP 1580→444 ms and LCP 1596→684 ms on the demo
            // home page (Slow 4G + 4× CPU, cache cleared, n=8), because ~60 KB
            // of CSS leaves the critical path. The cost is a small, bounded
            // shift while the bundles land — CLS 0.0064 (home), 0.0144 (blogs),
            // 0.0074 (post), all well inside the 0.1 "good" threshold — and the
            // settled render is pixel-identical to blocking (24 page × width ×
            // colour-scheme pairs, 0.00%). `CHRONICLE_DEFER_CSS=0` restores
            // blocking; `npm run check:critical` reports first-paint coverage.
            const DEFER_COMPONENT_CSS = process.env.CHRONICLE_DEFER_CSS !== '0';

            // Walk the emitted HTML directly: Astro's `pages` pathnames do not
            // always match the written files (e.g. 404/ vs 404.html), which
            // previously skipped this post-processing entirely.
            const htmlFiles = [];
            const collectHtml = (current) => {
              for (const entry of readdirSync(current, { withFileTypes: true })) {
                const entryPath = join(current, entry.name);
                if (entry.isDirectory()) collectHtml(entryPath);
                else if (entry.name.endsWith('.html')) htmlFiles.push(entryPath);
              }
            };
            collectHtml(outDir);

            for (const filePath of htmlFiles) {
              const relPath = relative(outDir, filePath).replace(/\\/g, '/');
              let html = readHtml(filePath);
              let count = 0;

              html = html.replace(CSS_LINK_RE, (match, href) => {
                if (!DEFER_COMPONENT_CSS) return match;
                // 豁免渲染阻塞样式：data-render-blocking 标记
                if (match.includes('data-render-blocking')) return match;
                count++;
                return `<link rel="stylesheet" href="${href}" media="print" onload="this.onload=null;this.media='all'"><noscript><link rel="stylesheet" href="${href}"></noscript>`;
              });

              if (count > 0) {
                writeHtml(filePath, html);
                console.log(`[chronicle-defer-css] ${relPath}: deferred ${count} CSS file(s)`);
              }

              // ── Base/global 镜像一致性校验 ────────────────────────
              // base 与 global 同层同值：base（内联首帧）是 global（异步迟到）
              // 的手写占位。若 base 漏镜像/值不同步，global 迟到会改变已渲染
              // 布局（CLS）。构建期比对 base 是否 ⊇ global 层内的布局属性且
              // 值一致——不一致仅告警（不 fail），提示同步 critical-base。
              try {
                const baseCssPath = join(__dirname, 'src', 'ui-runtime', ACTIVE_UI_RUNTIME, 'styles', 'critical', 'critical-base.css');
                const baseCss = baseCssCache ??= existsSync(baseCssPath) ? readFileSync(baseCssPath, 'utf-8') : '';
                const astroDir = join(outDir, '_astro');
                const globals = readdirSync(astroDir).filter((f) => /^global\..+\.css$/.test(f));
                for (const g of globals) {
                  const gc = readFileSync(join(astroDir, g), 'utf-8');
                  const lm = gc.match(/@layer\s+chr-global\s*\{([\s\S]*)\}/);
                  if (!lm) continue;
                  const LAYOUT_RE = /^(display|flex|flex-direction|flex-wrap|flex-grow|flex-shrink|flex-basis|grid|grid-template|grid-area|width|min-width|max-width|height|min-height|max-height|margin|margin-top|margin-right|margin-bottom|margin-left|padding|padding-top|padding-right|padding-bottom|padding-left|position|top|right|bottom|left|inset|z-index|float|gap|transform|zoom|font-size|line-height|box-sizing|overflow|overflow-x|overflow-y|object-fit|object-position|order|align-items|justify-content|aspect-ratio|white-space|vertical-align)$/;
                  // 已知豁免（base 刻意不镜像，无 CLS 风险）：
                  //  - h1..h6 裸元素：页面元素都有 class 覆盖（.cover-title/.section-title 等）
                  //  - :hover/:active 交互态：交互发生时 CSS 早已到达
                  //  - #chr-bg-layer 背景视觉层（容器 fixed 已脱离流，子层迟到只影响铺满）
                  //  - .font-* 工具类 / .file-preview-body（后台）/ .math-tooltip（JS 动态浮层）/
                  //    .float-btn（页面型 critical 已覆盖）
                  //  - #route-progress: fixed, empty 2px bar that only ever gets
                  //    width/opacity from JS during navigation. It paints
                  //    nothing at first paint, so it is not a CLS risk and is
                  //    intentionally kept in the async sheet (see global.css).
                  const EXEMPT = (sel) =>
                    /^h[1-6](\s*,|$)/.test(sel) || /:(hover|active)/.test(sel) ||
                    sel.includes('#chr-bg-layer') || sel.includes('.top-fade') ||
                    sel.includes('#route-progress') ||
                    /(^|,) ?\.(font-|file-preview-body|math-tooltip|float-btn)/.test(sel);
                  // 选择器规范化：剥注释 → 剥 @media / @keyframes 块（只比顶层规则，
                  // 避免 media 内移动端值覆盖顶层值，也避免 keyframe 的 `to`/`50%`
                  // 被误认为布局选择器）→ 拆逗号 → 压缩空白。精确匹配（不做"含于"
                  // 宽松匹配，避免注释文本/前缀选择器误命中）。
                  const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
                  const stripMedia = (s) => {
                    let out = '', i = 0;
                    while (i < s.length) {
                      const rest = s.slice(i);
                      const at = rest.match(/@(?:media|-webkit-keyframes|keyframes)\b/);
                      if (!at) {
                        out += rest;
                        break;
                      }
                      const start = i + (at.index ?? 0);
                      out += s.slice(i, start);
                      const open = s.indexOf('{', start);
                      if (open < 0) break;
                      let depth = 0, j = open;
                      while (j < s.length) {
                        if (s[j] === '{') depth++;
                        else if (s[j] === '}') { depth--; if (depth === 0) break; }
                        j++;
                      }
                      i = j + 1;
                    }
                    return out;
                  };
                  const normSel = (s) => s.replace(/\s+/g, ' ').trim();
                  const normVal = (s) => s.replace(/\s+/g, ' ').trim().replace(/^0\./, '.');
                  const parseSelProps = (css) => {
                    const map = new Map(); // normSel -> {prop: value}（同选择器多条规则合并，后者覆盖）
                    const re = /([^{}]+)\{([^}]*)\}/g;
                    let m;
                    while ((m = re.exec(stripMedia(stripComments(css))))) {
                      const body = m[2];
                      if (/^@/.test(m[1].trim())) continue;
                      const props = {};
                      for (const d of body.split(';')) {
                        if (!d.includes(':')) continue;
                        const p = d.split(':')[0].trim();
                        const v = d.slice(d.indexOf(':') + 1).trim();
                        if (LAYOUT_RE.test(p)) props[p] = normVal(v);
                      }
                      if (Object.keys(props).length === 0) continue;
                      for (const part of m[1].split(',')) {
                        const s = normSel(part);
                        if (!s) continue;
                        const prev = map.get(s) || {};
                        map.set(s, { ...prev, ...props });
                      }
                    }
                    return map;
                  };
                  const baseMap = baseMapCache ??= parseSelProps(baseCss);
                  const globalLayer = stripMedia(stripComments(lm[1]));
                  const warnList = [];
                  const selBody = /([^{}]+)\{([^}]*)\}/g;
                  let sm;
                  while ((sm = selBody.exec(globalLayer))) {
                    const rawSel = sm[1].trim();
                    if (/^@/.test(rawSel)) continue;
                    const gProps = {};
                    for (const d of sm[2].split(';')) {
                      if (!d.includes(':')) continue;
                      const p = d.split(':')[0].trim();
                      const v = d.slice(d.indexOf(':') + 1).trim();
                      if (LAYOUT_RE.test(p)) gProps[p] = normVal(v);
                    }
                    if (Object.keys(gProps).length === 0) continue;
                    for (const part of rawSel.split(',')) {
                      const s = normSel(part);
                      if (!s || EXEMPT(s)) continue;
                      const bProps = baseMap.get(s);
                      if (!bProps) {
                        warnList.push(`${s} → ${Object.keys(gProps).join(',')}（base 未镜像）`);
                        continue;
                      }
                      for (const [p, v] of Object.entries(gProps)) {
                        if (bProps[p] === undefined) warnList.push(`${s} ${p}（base 未镜像）`);
                        else if (bProps[p] !== v) warnList.push(`${s} ${p}: base=${bProps[p]} global=${v}`);
                      }
                    }
                  }
                  if (warnList.length > 0) {
                    console.warn(`[chronicle-base-sync] ${relPath}: ${warnList.length} 处 base 与 global 布局不同步（首帧 CLS 风险）:`);
                    for (const w of warnList.slice(0, 12)) console.warn(`    - ${w}`);
                  } else if (process.env.CHRONICLE_VERBOSE === '1') {
                    console.log(`[chronicle-base-sync] ${relPath}: base ⊇ global 布局属性，同值 ✓`);
                  }
                  break;
                }
              } catch {}

              // ── Minify inlined critical CSS ──
              // <style> blocks emitted via set:html bypass Vite's cssMinify
              // pipeline (only /_astro/*.css bundles get minified), so the raw
              // source with comments + indentation shipped to the parser. Run
              // them through the same esbuild engine here — ~30% smaller before
              // the first paint, zero semantic change.
              const STYLE_RE = /<style([^>]*)>([\s\S]*?)<\/style>/g;
              let sm;
              const styleParts = [];
              let styleLast = 0;
              while ((sm = STYLE_RE.exec(html))) {
                styleParts.push(html.slice(styleLast, sm.index));
                try {
                  const { transform: minifyInlineCss } = await import('esbuild');
                  const min = await minifyInlineCss(sm[2], { loader: 'css', minify: true });
                  if (min.code && min.code.length < sm[2].length) {
                    styleParts.push(`<style${sm[1]}>${min.code}</style>`);
                  } else {
                    styleParts.push(sm[0]);
                  }
                } catch {
                  styleParts.push(sm[0]);
                }
                styleLast = sm.index + sm[0].length;
              }
              if (styleParts.length > 0) {
                const minifiedHtml = styleParts.join('') + html.slice(styleLast);
                if (minifiedHtml.length < html.length) {
                  html = minifiedHtml;
                  writeHtml(filePath, html);
                }
              }

              // Inline scripts (theme bootstrap, analytics, page glue) are also
              // emitted via is:inline and bypass Vite's minifier. Leave JSON
              // blocks alone; minify only executable inline scripts.
              const SCRIPT_RE = /<script([^>]*)>([\s\S]*?)<\/script>/g;
              let scriptChanged = false;
              let scriptMatch;
              const scriptParts = [];
              let scriptLast = 0;
              while ((scriptMatch = SCRIPT_RE.exec(html))) {
                const [full, attrs, code] = scriptMatch;
                scriptParts.push(html.slice(scriptLast, scriptMatch.index));
                const isJson = /type=["']application\/(?:ld\+json|json)["']/i.test(attrs);
                if (/\bsrc=/.test(attrs) || isJson || !code.trim()) {
                  scriptParts.push(full);
                } else {
                  try {
                    const { transform: minifyInlineJs } = await import('esbuild');
                    const min = await minifyInlineJs(code, {
                      loader: 'js',
                      minify: true,
                      target: 'es2020',
                    });
                    if (min.code && min.code.length < code.length) {
                      scriptParts.push(`<script${attrs}>${min.code}</script>`);
                      scriptChanged = true;
                    } else {
                      scriptParts.push(full);
                    }
                  } catch {
                    scriptParts.push(full);
                  }
                }
                scriptLast = scriptMatch.index + full.length;
              }
              if (scriptChanged) {
                writeHtml(filePath, scriptParts.join('') + html.slice(scriptLast));
              }
            }
          },
        },
      };
    })(),
    (function chroniclePruneUnreferencedAssets() {
      // Post-build asset GC: delete dist/assets files (originals + webp/avif
      // variants) whose base filename appears in NO built file. References are
      // already resolved in the output (HTML img/picture/srcset, JSON embeds,
      // CSS url()), so a conservative "does base.ext appear anywhere" scan is
      // enough. Kept per-base: if any of the trio is referenced, all are kept.
      return {
        name: 'chronicle-prune-unreferenced-assets',
        hooks: {
          'astro:build:done': async ({ dir }) => {
            const outDir = typeof dir === 'string' ? dir : (dir.pathname || fileURLToPath(dir));
            const assetsDir = join(outDir, 'assets');
            if (!existsSync(assetsDir)) return;
            const chunks = [];
            function collect(dir2) {
              for (const e of readdirSync(dir2, { withFileTypes: true })) {
                const p = join(dir2, e.name);
                if (e.isDirectory()) { if (e.name !== 'assets') collect(p); continue; }
                const ext = extname(e.name).toLowerCase();
                if (!['.html', '.js', '.json', '.css', '.webmanifest', '.xml'].includes(ext)) continue;
                try { chunks.push(ext === '.html' ? readHtml(p) : readFileSync(p, 'utf8')); } catch {}
              }
            }
            collect(outDir);
            const blob = chunks.join('\n');
            const seen = new Set();
            let removed = 0, kept = 0;
            for (const e of readdirSync(assetsDir)) {
              if (e.startsWith('.')) continue;
              const base = parse(e).name;
              if (seen.has(base)) continue;
              seen.add(base);
              const trio = readdirSync(assetsDir).filter((f) => parse(f).name === base);
              if (trio.some((f) => blob.includes(f))) { kept++; continue; }
              for (const f of trio) { try { rmSync(join(assetsDir, f), { force: true }); } catch {} }
              removed++;
            }
            console.log(`[chronicle-prune-assets] removed ${removed} unreferenced asset group(s), kept ${kept}`);
          },
        },
      };
    })(),
      // ── Delete CSS chunks the bundler has already inlined elsewhere ──
      // Astro writes one stylesheet per page/component; chronicle-bundle-page-css
      // then concatenates them into chr-*.css and rewrites the HTML. The source
      // chunks stay on disk untouched and are never requested, so every deploy
      // carries a duplicate copy of the site's CSS.
      //
      // A file is removed only when both hold: nothing references it (HTML,
      // JS or JSON), and its full content is already inside one of the chr-*
      // bundles. Anything that fails either check is reported and kept.
      (function chroniclePruneOrphanCss() {
        return {
          name: 'chronicle-prune-orphan-css',
          hooks: {
            'astro:build:done': async ({ dir }) => {
              const outDir = typeof dir === 'string' ? dir : fileURLToPath(dir);
              const astroDir = join(outDir, '_astro');
              if (!existsSync(astroDir)) return;

              const walk = (current, out = []) => {
                for (const entry of readdirSync(current, { withFileTypes: true })) {
                  const abs = join(current, entry.name);
                  if (entry.isDirectory()) walk(abs, out);
                  else out.push(abs);
                }
                return out;
              };

              const files = walk(outDir);
              // HTML lives in the shared store until chronicle-html-flush runs, so
              // read it from there — reading the stale bytes on disk made every
              // chr-*.css bundle look unreferenced and pruned it.
              const payload = files
                .filter((f) => /\.(html|js|json|xml|txt|webmanifest)$/.test(f))
                .map((f) => (f.endsWith('.html') ? readHtml(f) : readFileSync(f, 'utf-8')))
                .join('\n');
              const bundles = files
                .filter((f) => /_astro[\\/]chr-.*\.css$/.test(f))
                .map((f) => ({ name: f, text: readFileSync(f, 'utf-8') }));

              let removed = 0;
              let removedBytes = 0;
              let kept = 0;
              for (const file of files.filter((f) => f.endsWith('.css'))) {
                const rel = relative(outDir, file).replace(/\\/g, '/');
                const base = rel.split('/').pop();
                if (payload.includes(rel) || payload.includes(base)) continue;
                const text = readFileSync(file, 'utf-8').trim();
                if (!text) { continue }
                const shipped = bundles.some((bundle) => bundle.text.includes(text));
                if (!shipped) {
                  console.warn(`[chronicle-prune-css] kept ${rel}: no page references it and no bundle contains it`);
                  kept++;
                  continue;
                }
                rmSync(file, { force: true });
                removed++;
                removedBytes += Buffer.byteLength(text);
              }
              if (removed || kept) {
                console.log(
                  `[chronicle-prune-css] removed ${removed} unreferenced chunk(s), ${(removedBytes / 1024).toFixed(0)} KB` +
                  (kept ? `; kept ${kept} that no bundle contains` : ''),
                );
              }
            },
          },
        };
      })(),

      // Persist the shared HTML store once, after every post-processing hook
      // and before the asset sync / profile flush below.
      {
        name: 'chronicle-html-flush',
        hooks: { 'astro:build:done': async () => { flushHtml(); } },
      },

      // Asset sync: once per build, after every environment wrote dist.
      // `closeBundle` fires once per Rollup environment and the early calls run
      // before Astro copies `public/` into dist, so syncing there left files
      // overwritten by the later copy (site.webmanifest, favicons).
      {
        name: 'chronicle-asset-sync',
        hooks: {
          'astro:build:done': async () => {
            // With the escape hatch on, closeBundle already syncs per environment.
            if (process.env.CHRONICLE_ASSET_SYNC_EACH === '1') return;
            if (typeof assetPipeline?.closeBundle === 'function') {
              await assetPipeline.closeBundle(true);
            }
          },
        },
      },

      // Flush the profile last, so the table includes every hook above it.
      {
        name: 'chronicle-profile-flush',
        hooks: { 'astro:build:done': async () => { flushProfile(); } },
      },
  ]),

  server: { port: 4321 },
  vite: {
    build: { cssMinify: 'esbuild' },
    resolve: {
      alias: {
        '@chronicle/shared': join(__dirname, '..', 'shared'),
        '@chronicle-ui-runtime': join(__dirname, 'src', 'ui-runtime', ACTIVE_UI_RUNTIME),
      },
    },
    define: {
      __VERSION__: JSON.stringify(VERSION),
      __CHRONICLE_LANGUAGE_MODE__: JSON.stringify(EFFECTIVE_LANGUAGE_MODE),
      __CHRONICLE_DEFAULT_LOCALE__: JSON.stringify(languageSettings.defaultLocale),
      __CHRONICLE_ACTIVE_LOCALES__: JSON.stringify(activeLanguagePacks),
    __BRAND_ICONS__: JSON.stringify(BRAND_ICONS),
      __YEAR__: new Date().getFullYear(),
      'process.env.DATA_SOURCE': JSON.stringify(process.env.DATA_SOURCE || 'local'),
      'process.env.CHRONICLE_DATA_DIR': JSON.stringify(process.env.CHRONICLE_DATA_DIR || ''),
    },
    optimizeDeps: {
      exclude: ['astro-icon'],
    },
    plugins: withBuildProfile([
      chronicleGalleryDevServer(),
      chronicleLanguageDevRoutes(),

      // ── Dev-only data assets ──
      // Production copies data/assets → dist/assets in astro:build:done, but the
      // dev server has no such copy. Serve /assets/* from data/assets so covers,
      // avatars and post images resolve identically in `astro dev`.
      (function chronicleDevDataAssets() {
        return {
          name: 'chronicle-dev-data-assets',
          apply: 'serve',
          configureServer(server) {
            const assetRoot = join(DATA_DIR, 'assets');
            server.middlewares.use('/assets', (req, res, next) => {
              try {
                const pathname = decodeURIComponent((req.url || '').split('?')[0]);
                const filePath = join(assetRoot, pathname);
                if (!filePath.startsWith(assetRoot + (process.platform === 'win32' ? '\\' : '/'))) return next();
                if (!existsSync(filePath) || !statSync(filePath).isFile()) return next();
                const types = {
                  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
                  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif',
                  '.svg': 'image/svg+xml',
                };
                res.setHeader('Content-Type', types[extname(filePath).toLowerCase()] || 'application/octet-stream');
                res.setHeader('Cache-Control', 'no-cache');
                createReadStream(filePath).pipe(res);
              } catch {
                next();
              }
            });

            // Post attachments are copied into dist at build time; in dev there is
            // no route for the originals, so every ![](image.png) in a post 404s.
            // Serve them from data/posts/<id>/ directly, like /assets above.
            const postRoot = join(DATA_DIR, 'posts');
            server.middlewares.use('/post_attachment', (req, res, next) => {
              try {
                const pathname = decodeURIComponent((req.url || '').split('?')[0]);
                const filePath = join(postRoot, pathname);
                if (!filePath.startsWith(postRoot + (process.platform === 'win32' ? '\\' : '/'))) return next();
                if (!existsSync(filePath) || !statSync(filePath).isFile()) return next();
                const types = {
                  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
                  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif',
                  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
                  '.pdf': 'application/pdf',
                };
                res.setHeader('Content-Type', types[extname(filePath).toLowerCase()] || 'application/octet-stream');
                res.setHeader('Cache-Control', 'no-cache');
                createReadStream(filePath).pipe(res);
              } catch {
                next();
              }
            });

            // data/branding/ is synced to dist at build time; in dev serve it
            // from data/branding so demo-specific OG images and icons preview.
            const brandingRoot = join(DATA_DIR, 'branding');
            server.middlewares.use('/branding', (req, res, next) => {
              try {
                const pathname = decodeURIComponent((req.url || '').split('?')[0]);
                const filePath = join(brandingRoot, pathname);
                if (!filePath.startsWith(brandingRoot + (process.platform === 'win32' ? '\\' : '/'))) return next();
                if (!existsSync(filePath) || !statSync(filePath).isFile()) return next();
                const types = {
                  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
                  '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml',
                  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
                };
                res.setHeader('Content-Type', types[extname(filePath).toLowerCase()] || 'application/octet-stream');
                res.setHeader('Cache-Control', 'no-cache');
                createReadStream(filePath).pipe(res);
              } catch {
                next();
              }
            });
          },
        };
      })(),

      // ── Build cache 根治：每次构建强制全量新鲜输出 ──
      // Astro 增量输出会复用旧 dist 产物（改 critical/manifest 后 HTML 不重写 → 产物过期，
      // 必须手动 rm -rf dist .astro）。build:start 显式清理两者，保证「构建 = 当前源码」。
      // 图片压缩产物在 node_modules/.cache/chronicle-images（sha256 键控，dist 之外）——
      // 清理 dist 不影响：命中缓存只拷贝不重压，源图未变不会重新压缩。
      (function chronicleFreshBuild() {
        return {
          name: 'chronicle-fresh-build',
          hooks: {
            'astro:build:start': async ({ logger }) => {
              // Content cache (.astro) speeds up content-layer rebuilds but can
              // serve stale entries if a plugin/schema changed; full fresh build
              // stays the default. Opt in for iterative content-only builds:
              //   chronicle-gen build --keep-astro-cache
              const keepAstroCache = process.env.CHRONICLE_KEEP_ASTRO_CACHE === '1';
              const dirs = keepAstroCache ? [BUILD_OUT_DIR] : [BUILD_OUT_DIR, join(__dirname, '.astro')];
              for (const p of dirs) {
                if (existsSync(p)) rmSync(p, { recursive: true, force: true });
              }
              logger.info(keepAstroCache
                ? `fresh build: cleared ${BUILD_OUT_DIR} (kept .astro content cache)`
                : `fresh build: cleared ${BUILD_OUT_DIR}/.astro`);
            },
          },
        };
      })(),

      // ── Asset pipeline: copy originals + generate WebP/AVIF ──
      // Caching: content-hash based — only recompress when source changes.
      (assetPipeline = (function assetPipelinePlugin() {
        let _cache = null;
        // The sync is idempotent and depends only on data/ + dist, never on the
        // HTML being complete, so running it once per build is enough.
        let assetSyncDone = false;
        const SYNC_EACH_ENV = process.env.CHRONICLE_ASSET_SYNC_EACH === '1';
        // How many sharp encodes may be in flight at once (1 = old behaviour).
        const IMAGE_CONCURRENCY = Math.max(1, Number(process.env.CHRONICLE_IMAGE_CONCURRENCY || 4) || 4);
        async function runWithConcurrency(tasks, limit) {
          let next = 0;
          const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
            while (next < tasks.length) {
              const task = tasks[next++];
              try { await task(); } catch { /* per-image failures stay non-fatal */ }
            }
          });
          await Promise.all(workers);
        }
        // Persistent variant store — lives OUTSIDE dist (Astro wipes dist between
        // environment builds, so variants written there get deleted mid-build and
        // every image re-encodes on every build; and in CI it must survive via the
        // node_modules cache). Mirrors the dist tree under node_modules/.cache/.
        const IMAGE_CACHE_DIR = join(__dirname, 'node_modules', '.cache', 'chronicle-images');
        const cacheFile = join(IMAGE_CACHE_DIR, 'cache.json');

        function loadCache() {
          if (_cache) return _cache;
          try { _cache = JSON.parse(readFileSync(cacheFile, 'utf-8')); }
          catch { _cache = {}; }
          return _cache;
        }
        function saveCache() {
          if (!_cache) return;
          try { mkdirSync(IMAGE_CACHE_DIR, { recursive: true }); } catch {}
          try { writeFileSync(cacheFile, JSON.stringify(_cache)); } catch {}
        }

        /**
         * Warn when a background video in data/background/ exceeds the size
         * threshold. Reads only file stats — no ffmpeg, no re-reading content.
         */
        function warnOversizedBackgroundVideo() {
          const bgDir = join(DATA_DIR, 'background');
          if (!existsSync(bgDir)) return;
          let vids;
          try { vids = readdirSync(bgDir).filter((f) => BG_VIDEO_RE.test(f) && !f.startsWith('.')); } catch { return; }
          for (const name of vids) {
            let size = 0;
            try { size = statSync(join(bgDir, name)).size; } catch { continue; }
            const mb = size / (1024 * 1024);
            if (mb > BG_VIDEO_MAX_MB) {
              console.warn(
                `[chronicle-asset-pipeline] ⚠️  background video "${name}" is ${mb.toFixed(1)} MB (limit ${BG_VIDEO_MAX_MB} MB). ` +
                `Compress it with: node scripts/convert-video.mjs compress data/background/${name}`
              );
            }
          }
        }

        /**
         * Build the body-inclusive search index for one locale.
         *
         * Translated posts use the translation body/title/summary/tags; posts
         * without a translation fall back to the source (their page shows the
         * untranslated notice). Shared by production and the dev middleware.
         */
        function buildFullIndex(entries, locale = 'en') {
          const postsDir = join(DATA_DIR, 'posts');
          // Posts are either a folder (`<id>/index.md`) or a flat file (`<id>.md`).
          const postFile = (id) => {
            const folder = join(postsDir, id, 'index.md');
            if (existsSync(folder)) return folder;
            const flat = join(postsDir, `${id}.md`);
            return existsSync(flat) ? flat : '';
          };
          const translationFile = (id, loc) => {
            const folder = join(postsDir, id, `index.${loc}.md`);
            if (existsSync(folder)) return folder;
            const flat = join(postsDir, `${id}.${loc}.md`);
            return existsSync(flat) ? flat : '';
          };
          const fullIndex = [];
          for (const entry of entries) {
            if (entry.status !== 'published') continue;
            const mdPath = translationFile(entry.id, locale) || postFile(entry.id);
            if (!mdPath) continue;
            const body = markdownToPlainText(stripFrontmatter(readFileSync(mdPath, 'utf-8')));
            fullIndex.push({
              id: entry.id,
              title: entry.translationTitles?.[locale] || entry.title || '',
              date: entry.date || '',
              summary: entry.translationSummaries?.[locale] || entry.summary || '',
              tags: entry.translationTags?.[locale] || entry.tags || [],
              featured: entry.featured === true,
              // Result kind: the client needs it to pick the type glyph
              // (slides posts are articles by route but not by nature).
              type: entry.type || 'article',
              body,
            });
          }
          // Collections and friend edges are search-only metadata: they live in
          // the full index (fetched lazily) and never in posts/index.json.
          try {
            const siteConfig = loadMergedSiteConfig(DATA_DIR);
            const list = Array.isArray(siteConfig?.collections?.collections)
              ? siteConfig.collections.collections
              : [];
            const langPrefix = locale === 'zh-CN' ? 'zh' : 'en';
            // Post ids in document order, so a collection can carry its members
            // (searching a collection aggregates them under "from collection X").
            const flattenPostIds = (nodes, out = []) => {
              for (const node of Array.isArray(nodes) ? nodes : []) {
                if (!node) continue;
                if (node.type === 'post' && node.id) out.push(String(node.id));
                if (node.type === 'group') flattenPostIds(node.children, out);
              }
              return out;
            };
            const byId = new Map(fullIndex.map((doc) => [doc.id, doc]));
            for (const entry of assignCollectionSlugs({ collections: list })) {
              const i18n = (entry.collection?.i18n && entry.collection.i18n[locale]) || {};
              const title = String(i18n.name || entry.name || '');
              const memberIds = flattenPostIds(entry.collection?.nodes);
              fullIndex.push({
                id: `collection:${entry.slug}`,
                kind: 'collection',
                type: 'collection',
                url: `${BASE_PATH}${langPrefix}/collection/${entry.slug}/`,
                title,
                description: String(i18n.description || entry.collection?.description || ''),
                date: '',
                posts: memberIds,
              });
              // Let each member post say where it came from.
              for (const id of memberIds) {
                const doc = byId.get(id);
                if (!doc) continue;
                doc.collections = [...(doc.collections || []), { name: title, slug: entry.slug }];
              }
            }
          } catch (e) {
            console.warn('[chronicle-search] collections not indexed:', e);
          }

          try {
            const storyTerms = readFriendStoryTerms(DATA_DIR);
            for (const doc of fullIndex) {
              if (storyTerms[doc.id]) doc.terms = storyTerms[doc.id];
            }
          } catch (e) {
            console.warn('[chronicle-search] friend terms not indexed:', e);
          }
          return fullIndex;
        }
        buildFullIndexRef = buildFullIndex;
        const FULL_INDEX_FILES = [
          ['en', 'full_index.json'],
          ['zh-CN', 'full_index.zh-CN.json'],
        ];

        return {
          name: 'chronicle-asset-pipeline',
          enforce: 'post',

          // Astro dev never runs closeBundle, so the client-fetched search
          // indexes (/posts/index.json, /posts/full_index.json) would 404 —
          // the tag cloud stays empty and full-text search silently falls back
          // to nothing. Serve both from data/ in dev with the same shape the
          // build writes to dist/.
          configureServer(server) {
            // Responsive image variants on demand (build emits them in closeBundle).
            const variantCache = new Map();
            server.middlewares.use(async (req, res, next) => {
              let pathname = '';
              try { pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname); } catch { return next(); }
              const match = /^(\/.+)-(\d+)w\.(webp|avif)$/.exec(pathname);
              if (!match) return next();
              const [, basePath, widthText, format] = match;
              const width = Number(widthText);
              if (!Number.isFinite(width) || width <= 0) return next();
              if (!IMAGE_WIDTHS.includes(width)) return next();

              // Map a public URL to the source file on disk.
              const candidates = [];
              if (basePath.startsWith('/assets/')) candidates.push(join(DATA_DIR, 'assets', basePath.slice('/assets/'.length)));
              else if (basePath.startsWith('/post_attachment/')) candidates.push(join(DATA_DIR, 'posts', basePath.slice('/post_attachment/'.length)));
              else if (basePath.startsWith('/data/pages/')) candidates.push(join(DATA_DIR, 'pages', basePath.slice('/data/pages/'.length)));
              else if (basePath.startsWith('/data/background/')) candidates.push(join(DATA_DIR, 'background', basePath.slice('/data/background/'.length)));
              else if (basePath.startsWith('/data/avatar/')) candidates.push(join(DATA_DIR, 'avatar', basePath.slice('/data/avatar/'.length)));
              else if (basePath.startsWith('/about/')) candidates.push(join(DATA_DIR, '__about__', basePath.slice('/about/'.length)));

              let source = '';
              let sourceStat = null;
              for (const candidate of candidates) {
                for (const ext of ['.jpg', '.jpeg', '.png']) {
                  const file = candidate + ext;
                  if (existsSync(file)) { source = file; sourceStat = statSync(file); break; }
                }
                if (source) break;
              }
              if (!source) return next();

              const sharp = await loadSharp();
              if (!sharp) return next();
              // Never synthesize (or upscale to) a tier wider than the source.
              try {
                const metadata = await sharp(source).metadata();
                if (!Number(metadata.width) || width > Number(metadata.width)) return next();
              } catch { return next(); }
              const key = source + '|' + sourceStat.mtimeMs + '|' + width + '|' + format;
              try {
                let buffer = variantCache.get(key);
                if (!buffer) {
                  const pipeline = sharp(source).resize({ width });
                  buffer = format === 'avif'
                    ? await pipeline.avif({ quality: 55, effort: 4 }).toBuffer()
                    : await pipeline.webp({ quality: 80, effort: 4 }).toBuffer();
                  variantCache.set(key, buffer);
                }
                res.setHeader('Content-Type', format === 'avif' ? 'image/avif' : 'image/webp');
                res.setHeader('Cache-Control', 'no-cache');
                res.end(buffer);
              } catch {
                next();
              }
            });

          },

          // Called by Vite once per environment (no-op) and once from
          // chronicle-asset-sync at build:done (runAnyway = true).
          async closeBundle(runAnyway = false) {
            if (!runAnyway && !SYNC_EACH_ENV) return;
            if (!SYNC_EACH_ENV && assetSyncDone) return;
            assetSyncDone = true;
            const sharp = await loadSharp();
            const distDir = BUILD_OUT_DIR;
            const cache = loadCache();
            let hits = 0, misses = 0;
            // Demand is derived from the finished HTML and stylesheets. Both
            // inline styles (in HTML) and emitted CSS files are consulted once
            // into a Set; the same reference list validates the result later.
            const markup = createMarkupReader(distDir, BASE_PATH);

            /**
             * Copy a directory tree to dist, skipping .md and hidden files.
             * For images, also generate .webp + .avif variants.
             *
             * Variants are written to the PERSISTENT cache dir (IMAGE_CACHE_DIR,
             * mirrors the dist tree) and then copied into dist. Cache hits are
             * judged against the persistent copies, so a mid-build dist wipe or a
             * fresh CI checkout never forces recompression: on hit we only copy.
             */
            async function syncDir(srcDir, destDir, opts = {}) {
              const { webpQuality = 80, avifQuality = 55, aggressive = false } = opts;
              if (!existsSync(srcDir)) return;
              const rel = relative(distDir, destDir) || '.';
              for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
                const name = entry.name;
                if (name.startsWith('.') || name.endsWith('.md') || name === 'index.json') continue;
                const src = join(srcDir, name);
                if (entry.isDirectory()) {
                  await syncDir(src, join(destDir, name), opts);
                } else {
                  mkdirSync(destDir, { recursive: true });
                  try { copyFileSync(src, join(destDir, name)); } catch (_) {}

                  if (!sharp || !IMG_RE.test(name)) continue;
                  const base = parse(name).name;
                  // Unreferenced images never need metadata or a source hash.
                  if (!markup.hasSource(rel, base)) continue;
                  const persistDir = join(IMAGE_CACHE_DIR, rel);
                  let intrinsicWidth = 0;
                  try { intrinsicWidth = Number((await sharp(src).metadata()).width) || 0; } catch { /* unreadable image */ }
                  // Width variants for responsive srcset (GIF stays animated;
                  // SVG is not matched above). Only referenced candidates the
                  // source is wide enough for are planned — never upscaled.
                  const plan = planImageWork({
                    name,
                    relDir: rel,
                    intrinsicWidth,
                    hasFile: (dirRel, file) => markup.has(dirRel, file),
                  });
                  const hash = createHash('sha256').update(readFileSync(src)).digest('hex');
                  const required = [];
                  if (plan.needBaseWebp) required.push({ file: plan.baseWebp, width: null, format: 'webp', quality: webpQuality });
                  if (plan.needBaseAvif) required.push({ file: plan.baseAvif, width: null, format: 'avif', quality: avifQuality });
                  for (const v of plan.variantFiles) {
                    if (v.needWebp) required.push({ file: v.webp, width: v.width, format: 'webp', quality: webpQuality });
                    if (v.needAvif) required.push({ file: v.avif, width: v.width, format: 'avif', quality: avifQuality });
                  }
                  // No actual reference → leave the original alone and do not
                  // encode or copy any compressed variant.
                  if (!required.length) continue;

                  const toEncode = [];
                  for (const item of required) {
                    const key = variantCacheKey(src, item.width, item.format, item.quality);
                    const persistFile = join(persistDir, item.file);
                    // Per-variant cache: source hash + width + format + quality.
                    if (existsSync(persistFile) && cache[key] === hash) continue;
                    toEncode.push({ ...item, key, persistFile });
                  }
                  if (!toEncode.length) { hits++; }
                  else {
                    misses++;
                    mkdirSync(persistDir, { recursive: true });
                    const effort = aggressive ? 6 : 4;
                    const encodedKeys = new Set();
                    const encodeTasks = toEncode.map((item) => async () => {
                      const tmpFile = `${item.persistFile}.${process.pid}.${item.format}.tmp`;
                      try {
                        const pipeline = item.width == null ? sharp(src) : sharp(src).resize({ width: item.width });
                        await (item.format === 'avif'
                          ? pipeline.avif({ quality: item.quality, effort })
                          : pipeline.webp({ quality: item.quality, effort })
                        ).toFile(tmpFile);
                        renameSync(tmpFile, item.persistFile);
                        encodedKeys.add(item.key);
                      } catch {
                        try { unlinkSync(tmpFile); } catch (_) {}
                      }
                    });
                    await runWithConcurrency(encodeTasks, IMAGE_CONCURRENCY);
                    for (const item of toEncode) if (encodedKeys.has(item.key)) cache[item.key] = hash;
                  }
                  // Copy only variants that are valid for the current source
                  // hash; a failed re-encode must not leak a stale old file.
                  for (const item of required) {
                    const key = variantCacheKey(src, item.width, item.format, item.quality);
                    if (cache[key] !== hash) continue;
                    const persistFile = join(persistDir, item.file);
                    if (!existsSync(persistFile)) continue;
                    try { copyFileSync(persistFile, join(destDir, item.file)); } catch (_) {}
                  }
                }
              }
            }

            // ── Public assets ────────────────────────────────
            await syncDir(join(DATA_DIR, 'assets'), join(distDir, 'assets'));

            // ── Post attachments ─────────────────────────────
            const postsDir = join(DATA_DIR, 'posts');
            if (existsSync(postsDir)) {
              for (const slug of readdirSync(postsDir)) {
                const d = join(postsDir, slug);
                if (slug === 'index.json' || !existsSync(d) || !statSync(d).isDirectory()) continue;
                await syncDir(d, join(distDir, 'post_attachment', slug));
              }
            }

            // ── Search indexes (exposed to client; zero-inline) ──
            // posts/index.json (lightweight) copied verbatim so the client can
            // fetch it. full_index.json (body-inclusive) generated only when
            // fullTextSearch is enabled.
            const indexSrc = join(postsDir, 'index.json');
            if (existsSync(indexSrc)) {
              const indexDest = join(distDir, 'posts', 'index.json');
              mkdirSync(dirname(indexDest), { recursive: true });
              copyFileSync(indexSrc, indexDest);
            }

            if (isFullTextEnabled()) {
              try {
                const rawIndex = JSON.parse(readFileSync(indexSrc, 'utf-8'));
                // index.json is object-keyed ({ "<id>": {...} }); normalise both forms.
                const entries = normalizePostIndex(rawIndex);
                for (const [locale, filename] of FULL_INDEX_FILES) {
                  const fullIndex = buildFullIndex(entries, locale);
                  const fullDest = join(distDir, 'posts', filename);
                  mkdirSync(dirname(fullDest), { recursive: true });
                  writeFileSync(fullDest, JSON.stringify(fullIndex));
                  console.log(`[chronicle-search] ${filename}: ${fullIndex.length} posts`);
                }
              } catch (e) {
                console.warn('[chronicle-search] failed to generate full indexes:', e);
              }
            }

            // ── About attachments ────────────────────────────
            await syncDir(join(DATA_DIR, '__about__'), join(distDir, 'about'), { aggressive: true, webpQuality: 65, avifQuality: 40 });

            // ── Pages (about / legal) attachments ────────────
            // Page markdown resolves relative assets against /data/pages/<id>.
            await syncDir(join(DATA_DIR, 'pages'), join(distDir, 'data', 'pages'));

            // ── Background + Avatar (aggressive, display-size aware) ──
            warnOversizedBackgroundVideo();
            await syncDir(join(DATA_DIR, 'background'), join(distDir, 'data', 'background'), { aggressive: true, webpQuality: 60, avifQuality: 35 });
            await syncDir(join(DATA_DIR, 'avatar'), join(distDir, 'data', 'avatar'), { aggressive: true, webpQuality: 50, avifQuality: 30 });

            // ── Branding ─────────────────────────────────────
            await syncDir(join(DATA_DIR, 'branding'), join(distDir, 'branding'));

            // site.webmanifest reflects the resolved icons (branding/ or avatar).
            try {
              const siteName = String(siteConfig.homepage?.siteName || 'Chronicle').trim();
              const manifest = {
                name: siteName,
                short_name: siteName.length <= 12 ? siteName : (siteName.split(/\s+/)[0] || siteName).slice(0, 12),
                description: String(siteConfig.homepage?.siteDescription || '').trim(),
                start_url: './',
                scope: './',
                display: 'standalone',
                background_color: '#0a0c10',
                theme_color: BRAND_ICONS.themeColor,
                icons: BRAND_ICONS.manifestIcons.map((icon) => ({
                  src: String(icon.src).replace(/^\/+/, ''),
                  sizes: icon.sizes,
                  type: icon.type,
                })),
              };
              writeFileSync(join(distDir, 'site.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
            } catch (error) {
              console.warn('[chronicle-brand-manifest] could not write site.webmanifest:', error.message);
            }
            saveCache();
            if (sharp) console.log(`[chronicle-asset-pipeline] ${hits} hits, ${misses} misses`);
            // Every compressed URL that the finished HTML/CSS asks for must
            // exist in dist. Failing the build here is deliberate: a typo, a
            // missing source or a no-upscale refusal must not ship broken URLs.
            const missingCompressed = markup.missingReferences();
            if (missingCompressed.length) {
              const sample = missingCompressed.slice(0, 20).map((m) => `${m.url} (from ${m.source})`).join('\n  ');
              console.error(`[chronicle-asset-pipeline] ${missingCompressed.length} referenced compressed URL(s) are missing:\n  ${sample}`);
              throw new Error(`[chronicle-asset-pipeline] ${missingCompressed.length} compressed reference(s) in built HTML/CSS do not exist in dist`);
            }
          },
        };
      })(),

      (function excludeArchivePlugin() {
        const archiveMarker = '/src/archive/';
        return {
          name: 'exclude-archive',
          enforce: 'pre',
          load(id) {
            if (!id) return null;
            try {
              const normalized = id.replace(/\\\\/g, '/');
              if (normalized.includes(archiveMarker) || normalized.endsWith('/src/archive')) {
                return 'export default {}';
              }
            } catch (e) { return null; }
            return null;
          }
        };
      })()),

    ])
  }
});
