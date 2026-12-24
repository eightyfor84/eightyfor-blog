/**
 * Pure helpers for the build-time image compression pipeline.
 *
 * The pipeline is demand-driven: after Astro has written every page, the
 * finished HTML/CSS is scanned for compressed candidate URLs. Only candidates
 * that are actually referenced get encoded/copied into dist. The persistent
 * cache is keyed per source hash + width + format + quality so adding a new
 * tier/usage only encodes the missing variant instead of the whole ladder.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const IMAGE_WIDTHS = [160, 360, 720, 1440];

/** Cache key: every dimension that changes the encoded bytes is explicit. */
export function variantCacheKey(source, width, format, quality) {
  const w = width == null ? 'full' : String(width);
  return `${source}|${w}|${format}|q${quality}`;
}

function normalizeRel(value) {
  return String(value).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

const COMPRESSED_RE = /\.(?:avif|webp)(?:[?#]|$)/i;
const URL_RE = /[^\s"'()<>,`]+\.(?:avif|webp)(?:[?#][^\s"'()<>,`]*)?/gi;
// CSS only loads images through url() (image-set composes url() entries), so
// scanning those — not arbitrary prose/code-block text — is what matters.
const CSS_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;
const HTML_MEDIA_ATTR_RE = /(?:^|\s)(src|srcset|imagesrcset|poster|data-bg-src|data-bg-image|style|content)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const HTML_TOKEN_RE = /<(script|style)\b[^>]*>([\s\S]*?)<\/\1\s*>|<[a-zA-Z][^>]*>/gi;

function decodeEntities(value) {
  return String(value)
    .replace(/&quot;/gi, '"').replace(/&#34;/g, '"').replace(/&#x22;/gi, '"')
    .replace(/&#39;/g, "'").replace(/&#x27;/gi, "'").replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function normalizeBasePath(basePath) {
  return basePath && basePath !== '/' ? `/${String(basePath).replace(/^\/+|\/+$/g, '')}/` : '/';
}

/**
 * Build a one-pass reference index over every self-produced HTML/CSS file.
 *
 * Earlier revisions joined every output file into one string and ran a
 * full-text `indexOf` per candidate variant — O(images × output bytes). This
 * version scans the output once into Sets so candidate lookups are O(1), and
 * only parses real tags / CSS url() values (scripts, prose and escaped code
 * samples are not requests). The same reference list is reused for build-end
 * validation, so HTML/CSS is not read a second time.
 */
export function createMarkupReader(distDir, basePath = '/') {
  const base = normalizeBasePath(basePath);
  const referenced = new Set();
  // Source stems that might own a referenced compressed file. Both the full
  // stem (`cat-720w.webp` → `cat-720w`) and the width-stripped stem
  // (`cat-720w-360w.webp` → `cat`) are kept, so unusual filenames ending in
  // `-720w` still resolve to their source.
  const sourceBases = new Set();
  const references = [];
  const seenReferences = new Set();

  const addCandidate = (rawValue, relFrom) => {
    const raw = String(rawValue || '').trim();
    if (!raw || /^(?:data:|blob:|https?:|\/\/)/i.test(raw)) return;
    const clean = raw.split(/[?#]/, 1)[0];
    if (!COMPRESSED_RE.test(clean)) return;
    let pathname = clean;
    try { pathname = decodeURIComponent(clean); } catch { /* keep raw */ }
    if (!pathname.startsWith('/')) {
      // Resolve a relative CSS/HTML URL against the referencing file.
      const dirRel = relFrom.slice(0, relFrom.lastIndexOf('/') + 1);
      pathname = `/${dirRel}${pathname}`;
    }
    let rel = pathname;
    if (base !== '/' && pathname.startsWith(base)) rel = `/${pathname.slice(base.length)}`;
    else if (base !== '/' && pathname === base.slice(0, -1)) rel = '/';
    const normalized = normalizeRel(rel);
    referenced.add(normalized);
    // `has()` also checks the percent-encoded spelling, so keep that spelling
    // usable as a source stem when decodeURIComponent rejected the URL.
    sourceBases.add(normalized);
    const withoutExt = normalized.replace(/\.(?:avif|webp)$/i, '');
    sourceBases.add(withoutExt);
    const widthStem = /^(.*)-\d+w$/i.exec(withoutExt);
    if (widthStem) sourceBases.add(widthStem[1]);
    const key = `${raw}|${relFrom}`;
    if (!seenReferences.has(key)) {
      seenReferences.add(key);
      references.push({ url: raw, rel: normalized, source: relFrom });
    }
  };

  const scanCss = (cssText, relFrom) => {
    if (!/\.(?:avif|webp)/i.test(cssText)) return;
    for (const match of cssText.matchAll(CSS_URL_RE)) {
      addCandidate(match[1] ?? match[2] ?? match[3] ?? '', relFrom);
    }
  };

  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      const isCss = /\.css$/i.test(entry.name);
      if (!isCss && !/\.html$/i.test(entry.name)) continue;
      let text;
      try { text = readFileSync(full, 'utf8'); } catch { continue; }
      if (!/\.(?:avif|webp)/i.test(text)) continue;
      const relFrom = normalizeRel(relative(distDir, full));
      if (isCss) { scanCss(text, relFrom); continue; }
      // One token pass handles real tags and style blocks while skipping
      // script bodies entirely (they are code, not network requests).
      for (const token of text.matchAll(HTML_TOKEN_RE)) {
        if (token[1]) {
          if (token[1].toLowerCase() === 'style') scanCss(token[2], relFrom);
          continue;
        }
        const tag = token[0];
        if (!/\.(?:avif|webp)/i.test(tag)) continue;
        for (const attr of tag.matchAll(HTML_MEDIA_ATTR_RE)) {
          const name = attr[1].toLowerCase();
          const value = decodeEntities(attr[2] ?? attr[3] ?? attr[4] ?? '');
          if (name === 'style') {
            scanCss(value, relFrom);
          } else {
            for (const match of value.matchAll(URL_RE)) addCandidate(match[0], relFrom);
          }
        }
      }
    }
  };
  walk(distDir);

  return {
    /** @param {string} dirRel directory relative to dist ('.' for dist root) */
    has(dirRel, file) {
      const dir = normalizeRel(dirRel);
      const rel = normalizeRel(`${dir && dir !== '.' ? `${dir}/` : ''}${file}`);
      return referenced.has(rel) || referenced.has(encodeURI(rel));
    },
    /** True when any compressed URL exists for this source base (cheap lookup). */
    hasSource(dirRel, baseName) {
      const dir = normalizeRel(dirRel);
      const key = normalizeRel(`${dir && dir !== '.' ? `${dir}/` : ''}${baseName}`);
      return sourceBases.has(key);
    },
    /** Validate the already-indexed references against the current dist tree. */
    missingReferences() {
      const missing = [];
      const seen = new Set();
      for (const ref of references) {
        if (existsSync(join(distDir, ref.rel))) continue;
        const key = `${ref.url}|${ref.source}`;
        if (seen.has(key)) continue;
        seen.add(key);
        missing.push({ url: ref.url, source: ref.source });
      }
      return missing;
    },
    get references() { return references; },
  };
}

/**
 * Decide which compressed files a source needs from the actual references.
 * No reference → no work. Widths above the intrinsic source width are never
 * planned (no upscaling); unknown intrinsic width also disables width variants.
 */
export function planImageWork({ name, relDir, intrinsicWidth, hasFile, widths = IMAGE_WIDTHS }) {
  const base = name.replace(/\.[^.]+$/, '');
  const isGif = /\.gif$/i.test(name);
  const variantFiles = [];
  if (!isGif && Number(intrinsicWidth) > 0) {
    for (const width of widths) {
      if (width > Number(intrinsicWidth)) continue;
      const webp = `${base}-${width}w.webp`;
      const avif = `${base}-${width}w.avif`;
      const needWebp = hasFile(relDir, webp);
      const needAvif = hasFile(relDir, avif);
      if (needWebp || needAvif) variantFiles.push({ width, webp, avif, needWebp, needAvif });
    }
  }
  const baseWebp = `${base}.webp`;
  const baseAvif = `${base}.avif`;
  return {
    base,
    baseWebp,
    baseAvif,
    needBaseWebp: hasFile(relDir, baseWebp),
    needBaseAvif: hasFile(relDir, baseAvif),
    variantFiles,
  };
}

/**
 * Validate every local compressed URL referenced by the built HTML/CSS.
 * Returns a list of `{ url, source }` entries whose target file is missing.
 * External/data/blob URLs are ignored.
 */
export function findMissingCompressedReferences(distDir, basePath = '/') {
  return createMarkupReader(distDir, basePath).missingReferences();
}

/** Normalize an absolute path's separator for cache/dist mirror comparisons. */
export function relDirForCache(distDir, destDir, normalize = (p) => p.split(sep).join('/')) {
  return normalize(relative(distDir, destDir)) || '.';
}
