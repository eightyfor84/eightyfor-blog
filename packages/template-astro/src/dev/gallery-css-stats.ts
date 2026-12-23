import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

export interface GalleryCssFile {
  path: string;
  raw: number;
  gzip: number;
  brotli: number;
}

export interface GalleryCssStats {
  files: GalleryCssFile[];
  count: number;
  raw: number;
  gzip: number;
  brotli: number;
  average: number;
  largest: GalleryCssFile;
}

const DEFAULT_DIST_DIR = fileURLToPath(new URL('../../../../dist', import.meta.url));

let cached: { stamp: string; stats: GalleryCssStats } | null = null;

function collectCssFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  const visit = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) visit(fullPath);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.css')) files.push(fullPath);
    }
  };
  visit(dir);
  return files;
}

/**
 * Read the CSS files emitted into the production build directory and compute
 * their raw and compressed sizes. The gallery is a dev page, but this report
 * intentionally describes the build artifacts rather than source CSS.
 */
export function getGalleryCssStats(
  distDir: string = process.env.CHRONICLE_OUT_DIR
    ? path.resolve(process.env.CHRONICLE_OUT_DIR)
    : DEFAULT_DIST_DIR,
): GalleryCssStats | null {
  const files = collectCssFiles(distDir);
  if (files.length === 0) return null;

  const stamp = files
    .map((file) => {
      const stat = fs.statSync(file);
      return `${file}:${stat.size}:${stat.mtimeMs}`;
    })
    .sort()
    .join('|');
  if (cached?.stamp === stamp) return cached.stats;

  const rows: GalleryCssFile[] = files.map((file) => {
    const rawBuffer = fs.readFileSync(file);
    return {
      path: path.relative(distDir, file).split(path.sep).join('/'),
      raw: rawBuffer.length,
      gzip: gzipSync(rawBuffer, { level: 9 }).length,
      brotli: brotliCompressSync(rawBuffer, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
      }).length,
    };
  }).sort((a, b) => b.raw - a.raw || a.path.localeCompare(b.path));

  const sum = (key: 'raw' | 'gzip' | 'brotli') => rows.reduce((total, row) => total + row[key], 0);
  const stats: GalleryCssStats = {
    files: rows,
    count: rows.length,
    raw: sum('raw'),
    gzip: sum('gzip'),
    brotli: sum('brotli'),
    average: Math.round(sum('raw') / rows.length),
    largest: rows[0],
  };
  cached = { stamp, stats };
  return stats;
}
