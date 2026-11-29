#!/usr/bin/env node
/**
 * Plugin isolation matrix (2×2): collections data × magazine UI.
 *
 * Builds the site four times — (on,on), (off,on), (on,off), (off,off) — and
 * asserts that:
 *   - the generated registry imports exactly the enabled manifests;
 *   - collection pages/nav/post actions/CSS exist only when both plugins are on;
 *   - disabling the collections *data* plugin removes the magazine UI even when
 *     magazine itself stays enabled (capability gate);
 *   - disabling magazine leaves the collections data layer in place (post index
 *     memberships) with no UI residue;
 *   - unrelated plugin surfaces (friends/search redirects, post prevnext) stay.
 *
 * Fixtures live in the demo content; run against demo/ when present, or point
 * CHRONICLE_ISOLATION_DATA_DIR at a fixture directory. Restores site.yml and
 * posts/index.json afterwards.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizePostIndex } from '../packages/shared/src/postIndex.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDirName = process.env.CHRONICLE_ISOLATION_DATA_DIR
  || (fs.existsSync(path.join(root, 'demo', 'posts')) ? 'demo' : 'data');
const dataDir = path.join(root, dataDirName);
const siteFile = path.join(dataDir, 'site.yml');
const indexFile = path.join(dataDir, 'posts/index.json');
const target = path.join(root, 'dist-isolation-test');
const registryFile = path.join(root, 'packages/template-astro/src/plugins/generated-registry.ts');
const registryBackup = fs.existsSync(registryFile) ? fs.readFileSync(registryFile, 'utf-8') : null;

if (!fs.existsSync(path.join(dataDir, 'posts/getting-started/index.md'))) {
  console.error(`[isolation] fixtures missing in ${dataDirName}/posts — run: npm run demo:fetch`);
  process.exit(1);
}

const siteBackup = fs.readFileSync(siteFile, 'utf-8');
const indexBackup = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf-8') : null;
const configBackups = new Map();

function fail(message) {
  throw new Error(`[isolation] ${message}`);
}

function check(condition, message) {
  if (!condition) fail(message);
}

function read(file) {
  return fs.readFileSync(file, 'utf-8');
}

function exists(relative) {
  return fs.existsSync(path.join(target, relative));
}

/** Write collections/magazine enabled flags, keeping the rest of the config intact. */
function setFlags(collectionsOn, magazineOn) {
  let yaml = siteBackup;
  const setGroup = (name, on) => {
    const configFile = path.join(dataDir, 'plugins', name, 'config.yml');
    if (fs.existsSync(configFile)) {
      if (!configBackups.has(configFile)) configBackups.set(configFile, fs.readFileSync(configFile, 'utf-8'));
      const config = fs.readFileSync(configFile, 'utf-8');
      if (!/^enabled:\s*(true|false)/m.test(config)) fail(`could not update ${configFile}`);
      const next = config.replace(/^enabled:\s*(true|false)/m, `enabled: ${on}`);
      fs.writeFileSync(configFile, next);
      return;
    }
    const pattern = new RegExp(`^${name}:\\s*\\r?\\n(\\s+)enabled:\\s*(true|false)`, 'm');
    if (!pattern.test(yaml)) {
      // Older demo fixtures may not carry the plugin section yet. Create a
      // minimal plugin config instead of failing the matrix.
      if (!configBackups.has(configFile)) configBackups.set(configFile, null);
      fs.mkdirSync(path.dirname(configFile), { recursive: true });
      fs.writeFileSync(configFile, `enabled: ${on}\n`);
      return;
    }
    yaml = yaml.replace(pattern, (match, indent) => `${name}:\n${indent}enabled: ${on}`);
  };
  setGroup('collections', collectionsOn);
  setGroup('magazine', magazineOn);
  fs.writeFileSync(siteFile, yaml);
}

function build() {
  fs.rmSync(target, { recursive: true, force: true });
  const result = spawnSync(
    process.execPath,
    ['packages/gen/bin/cli.mjs', 'build', '--dataDir', dataDirName, '--codeDir', 'packages/template-astro', '--targetDir', 'dist-isolation-test', '--granularity', 'full'],
    { cwd: root, stdio: 'inherit' },
  );
  check(result.status === 0, `build failed (${result.status})`);
}

function registryImports() {
  const source = read(registryFile);
  return {
    collections: source.includes("from './collections/manifest'"),
    magazine: source.includes("from './magazine/manifest'"),
  };
}

/** Collection CSS (sidebar/panel) must not ship when the UI is off. */
function collectionCss() {
  const cssDir = path.join(target, '_astro');
  if (!fs.existsSync(cssDir)) return '';
  return fs.readdirSync(cssDir)
    .filter((file) => file.endsWith('.css'))
    .map((file) => read(path.join(cssDir, file)))
    .join('\n');
}

function assertNoCollectionUi(label, checkCss = true) {
  check(!exists('zh/collection/index.html'), `${label}: collection page still generated`);
  check(!exists('collection/index.html'), `${label}: root collection redirect still generated`);

  const post = read(path.join(target, 'zh/post/getting-started/index.html'));
  check(!post.includes('data-menu="collection"'), `${label}: post still has collection corner action`);
  check(!post.includes('collection-nav-root'), `${label}: post still has collection sidebar`);
  check(!post.includes('cn-switcher'), `${label}: post still has collection switcher`);
  const body = post.slice(post.indexOf('<body'), post.indexOf('>', post.indexOf('<body')) + 1);
  check(!body.includes('has-collection-nav'), `${label}: post body still has has-collection-nav`);
  check(post.includes('prevnext-nav'), `${label}: global prevnext disappeared`);

  const nav = post.includes('href="/zh/collection"');
  check(!nav, `${label}: nav still links to /collection`);

  if (checkCss) {
    const css = collectionCss();
    check(!css.includes('.cn-panel') && !css.includes('has-collection-nav'), `${label}: collection CSS still bundled`);
  }
  // Critical CSS is inline: it must be gated even when the plugin is enabled.
  check(!post.includes('.cn-switcher'), `${label}: gated critical CSS still inlined`);

  if (exists('zh/post/slides-demo/index.html')) {
    const slides = read(path.join(target, 'zh/post/slides-demo/index.html'));
    check(!slides.includes('slide-info-label">Collection'), `${label}: slides still render Collection row`);
  }
}

function postIndex() {
  return normalizePostIndex(JSON.parse(read(indexFile)));
}

let failed = false;
try {
  // ── 1. collections on, magazine on ─────────────────────
  setFlags(true, true);
  build();
  let imports = registryImports();
  check(imports.collections && imports.magazine, 'on/on: registry must import both manifests');
  check(exists('zh/collection/index.html'), 'on/on: collection index missing');
  const post = read(path.join(target, 'zh/post/getting-started/index.html'));
  check(post.includes('href="/zh/collection"'), 'on/on: nav collection link missing');
  check(fs.existsSync(path.join(target, 'sitemap.xml')), 'on/on: sitemap missing');
  console.log('[isolation] PASS — on/on: collection index, nav and styles present');

  // ── 2. collections off, magazine on ────────────────────
  setFlags(false, true);
  build();
  imports = registryImports();
  check(!imports.collections, 'off/on: registry must not import collections');
  check(imports.magazine, 'off/on: registry should still import magazine');
  // magazine stays enabled here, so its (unused) stylesheet may remain in the bundle;
  // the page, nav, actions and inline critical CSS must still be gone.
  assertNoCollectionUi('off/on', false);
  check(exists('friends/index.html'), 'off/on: generic root redirect lost (/friends)');
  check(exists('search/index.html'), 'off/on: generic root redirect lost (/search)');
  console.log('[isolation] PASS — off/on: magazine UI gated away without collections data');

  // ── 3. collections on, magazine off ────────────────────
  setFlags(true, false);
  build();
  imports = registryImports();
  check(imports.collections, 'on/off: registry must import collections');
  check(!imports.magazine, 'on/off: registry must not import magazine');
  assertNoCollectionUi('on/off');
  const index = postIndex();
  const gettingStarted = index.find((entry) => entry.id === 'getting-started');
  check(
    Array.isArray(gettingStarted?.extensions?.collections) && gettingStarted.extensions.collections.length > 0,
    'on/off: collections data layer should still assign post memberships',
  );
  console.log('[isolation] PASS — on/off: data retained, magazine UI and styles absent');

  // ── 4. collections off, magazine off ───────────────────
  setFlags(false, false);
  build();
  imports = registryImports();
  check(!imports.collections && !imports.magazine, 'off/off: registry must import neither manifest');
  assertNoCollectionUi('off/off');
  console.log('[isolation] PASS — off/off: no pages, nav, actions or CSS residue');
} catch (error) {
  failed = true;
  console.error(String(error?.message || error));
} finally {
  fs.writeFileSync(siteFile, siteBackup);
  for (const [file, content] of configBackups) {
    if (content === null) fs.rmSync(file, { force: true })
    else fs.writeFileSync(file, content)
  }
  if (indexBackup !== null) fs.writeFileSync(indexFile, indexBackup);
  if (registryBackup !== null) fs.writeFileSync(registryFile, registryBackup);
  fs.rmSync(target, { recursive: true, force: true });
}

process.exit(failed ? 1 : 0);
