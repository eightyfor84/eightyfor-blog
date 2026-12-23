#!/usr/bin/env node
/** All optional plugins disabled: assert no optional page/UI/index residue; core TOC must remain. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDirName = process.env.CHRONICLE_ISOLATION_DATA_DIR
  || (fs.existsSync(path.join(root, 'demo', 'posts')) ? 'demo' : 'data');
const siteFile = path.join(root, dataDirName, 'site.yml');
const indexFile = path.join(root, dataDirName, 'posts/index.json');
const target = path.join(root, 'dist-isolation-all');

if (!fs.existsSync(path.join(root, dataDirName, 'posts/getting-started/index.md'))) {
  console.error(`[isolation:all] fixtures missing in ${dataDirName}/posts — run: npm run demo:fetch`);
  process.exit(1);
}

const siteBackup = fs.readFileSync(siteFile, 'utf-8');
const indexBackup = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf-8') : null;
const configBackups = new Map();

function check(condition, message) {
  if (!condition) throw new Error(`[isolation:all] ${message}`);
}

function read(file) {
  return fs.readFileSync(file, 'utf-8');
}

try {
  let disabled = siteBackup;
  let changed = false;
  for (const key of ['collections', 'friends', 'comments', 'search', 'slides', 'reading-experience', 'ai-enhance']) {
    const configFile = path.join(root, dataDirName, 'plugins', key, 'config.yml');
    if (fs.existsSync(configFile)) {
      const before = fs.readFileSync(configFile, 'utf-8');
      configBackups.set(configFile, before);
      const after = before.replace(/^enabled:\s*(true|false)/m, 'enabled: false');
      if (after !== before) changed = true;
      fs.writeFileSync(configFile, after);
      continue;
    }
    const before = disabled;
    const pattern = new RegExp(`(${key}:\\s*\\n\\s+enabled:\\s*)true`);
    const after = disabled.replace(pattern, '$1false');
    if (after === before) {
      // Older demo fixtures may not carry this plugin section yet.
      if (!configBackups.has(configFile)) configBackups.set(configFile, null);
      fs.mkdirSync(path.dirname(configFile), { recursive: true });
      fs.writeFileSync(configFile, 'enabled: false\n');
      changed = true;
      continue;
    }
    disabled = after;
    if (disabled !== before) changed = true;
  }
  check(changed, 'plugin flags not found');
  fs.writeFileSync(siteFile, disabled);

  const result = spawnSync(
    process.execPath,
    ['packages/gen/bin/cli.mjs', 'build', '--dataDir', dataDirName, '--codeDir', 'packages/template-astro', '--targetDir', 'dist-isolation-all', '--granularity', 'full'],
    { cwd: root, stdio: 'inherit' },
  );
  check(result.status === 0, `disabled build failed (${result.status})`);

  for (const page of ['zh/collection', 'zh/friends', 'zh/search', 'collection', 'friends', 'search']) {
    check(!fs.existsSync(path.join(target, page, 'index.html')), `page still generated: ${page}`);
  }

  const post = read(path.join(target, 'zh/post/getting-started/index.html'));
  check(!post.includes('data-menu="collection"'), 'collection action still present');
  check(!post.includes('data-action="scrollToComment"'), 'comment action still present');
  check(post.includes('data-menu="toc"'), 'core TOC action disappeared');
  check(!post.includes('collection-nav-root'), 'collection sidebar still present');
  check(post.includes('chronicle-toc-data'), 'core TOC data disappeared');
  check(post.includes('id="inline-toc"'), 'core inline TOC disappeared');
  check(!post.includes('comment-section'), 'comment section still present');
  check(!post.includes('author-card'), 'article-tail author card still present');
  check(!post.includes('class="end-of-article"'), 'article-tail container still present');

  check(!fs.existsSync(path.join(target, 'posts/full_index.json')), 'full_index still generated');
  check(fs.existsSync(path.join(target, 'zh/post/getting-started/index.html')), 'normal post missing');

  console.log('[isolation:all] PASS — all optional plugins disabled leaves no page/UI/index residue');
} finally {
  fs.writeFileSync(siteFile, siteBackup);
  for (const [file, content] of configBackups) {
    if (content === null) fs.rmSync(file, { force: true })
    else fs.writeFileSync(file, content)
  }
  if (indexBackup !== null) fs.writeFileSync(indexFile, indexBackup);
  fs.rmSync(target, { recursive: true, force: true });
}
