/**
 * Chronicle — build signature + short-circuit
 *
 * A full build renders every page and re-verifies every asset. When nothing that
 * affects the output has changed since the previous build, doing it again is pure
 * waste (a `git pull` that only touches README, a CI retry, a second `npm run
 * build` in a row).
 *
 * The signature is metadata-based (path + size + mtime), not a content hash: it
 * is ~100x cheaper to compute on a large `data/` tree, and it can only ever err
 * towards rebuilding, never towards a stale skip. If a file keeps its size and
 * mtime with different bytes (rare, and not something editors do), the skip would
 * be wrong — `--force` is the escape hatch.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Directories that never contribute to the emitted site. */
const SKIP_DIRS = new Set([
  'node_modules', '.git', '.astro', '.chronicle', 'dist', 'dist-demo', 'dist-baseline',
  'dist-shots', 'dist-fp', 'dist-about', '.github', 'coverage',
]);

/**
 * Files the build itself rewrites. Hashing their mtime would make every build
 * look different from the previous one and defeat the short-circuit:
 *   - posts/index.json is rebuilt by chronicle-data-index at config:setup;
 *   - generated-*.ts are emitted by chronicle-plugin-registry at config:setup.
 * Both are derived from inputs that are already part of the signature.
 */
function isBuildGenerated(rel) {
  // Paths arrive relative to whichever root is being walked (`data/` vs
  // `packages/template-astro/src/`), so match on the tail, not the full path.
  return /(^|\/)posts\/index\.json$/.test(rel)
    || /(^|\/)generated-(registry|locales)\.(ts|mjs)$/.test(rel);
}

function walkInto(hash, root, dir = root) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  // Deterministic order regardless of filesystem enumeration order.
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkInto(hash, root, abs);
      continue;
    }
    const rel = relative(root, abs).replace(/\\/g, '/');
    if (isBuildGenerated(rel)) continue;
    try {
      const stat = statSync(abs);
      hash.update(`${rel}|${stat.size}|${Math.round(stat.mtimeMs)}\n`);
    } catch {
      // A file that vanishes mid-walk just makes the signature different next time.
    }
  }
}

/**
 * Hash everything that can change the emitted bytes: the content tree, the
 * template + shared framework sources, and the deploy-time env.
 */
export function computeBuildSignature({ dataDir, codeDir }) {
  const hash = createHash('sha256');
  walkInto(hash, dataDir);
  walkInto(hash, join(codeDir, 'src'));
  walkInto(hash, join(codeDir, 'locales'));
  for (const file of ['astro.config.mjs', 'content.config.ts', 'package.json', 'tsconfig.json']) {
    const abs = join(codeDir, file);
    try {
      const stat = statSync(abs);
      hash.update(`${file}|${stat.size}|${Math.round(stat.mtimeMs)}\n`);
    } catch {
      // optional file
    }
  }
  const sharedDir = join(codeDir, '..', 'shared', 'src');
  if (existsSync(sharedDir)) walkInto(hash, sharedDir);
  hash.update(`BASE_PATH=${process.env.BASE_PATH || ''}\nSITE_URL=${process.env.SITE_URL || ''}\n`);
  return hash.digest('hex').slice(0, 32);
}

/** Where the last successful build is recorded (outside dist, survives a rebuild). */
export function manifestPath(codeDir) {
  return join(codeDir, 'node_modules', '.cache', 'chronicle-build.json');
}

export function readManifest(codeDir) {
  const file = manifestPath(codeDir);
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
}

export function writeManifest(codeDir, payload) {
  const file = manifestPath(codeDir);
  try {
    mkdirSync(join(codeDir, 'node_modules', '.cache'), { recursive: true });
    writeFileSync(file, JSON.stringify(payload, null, 2));
  } catch {
    // A missing manifest only costs one extra build next time.
  }
}

/**
 * True when the previous build used the same signature and its target still
 * exists. `targetDir` is part of the record so building two different targets
 * from the same source never skips the second one.
 */
export function isUpToDate({ codeDir, targetDir, signature }) {
  const manifest = readManifest(codeDir);
  if (!manifest) return false;
  if (manifest.signature !== signature) return false;
  if (manifest.targetDir !== targetDir) return false;
  return existsSync(join(targetDir, 'index.html'));
}
