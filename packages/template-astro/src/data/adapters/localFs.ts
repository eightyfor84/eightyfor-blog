/**
 * Chronicle Template — Local Fs Adapter
 *
 * DataSource 的默认实现：构建期直接读 data/ 文件系统（YAML/JSON/Markdown）。
 * 无 API 后端——data/ 是唯一数据源（本地优先，见 CLAUDE.md）。
 * 注册点：src/data/index.ts（渲染层只 import 那里）。
 */

/**
 * Usage:
 *   DATA_SOURCE=local npm run build
 *
 * The Chronicle data directory is resolved as:
 *   1. CHRONICLE_DATA_DIR env var (absolute path)
 *   2. ../data relative to template-astro/ (monorepo layout)
 *   3. ./data relative to CWD (standalone lite checkout)
 */

import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import crypto from 'node:crypto';
import { renderChronicleMarkdown, setRenderPostId, setRelativeAssetBase, setRenderPageRoute, setRenderProfiles } from '../../utils/content/chronicleMarkdown';
import { resolveDataDir } from '../dataDir';
import { hasPostSource, pruneGhostNodes } from '../postSource';
import { discoverPageSources, type PageSource } from '../loaders/pagesLoader';
import { parsePostFile } from '../loaders/postsLoader';
import { normalizeAuthors } from '@chronicle/shared/src/utils';
import { classifyPostEntry, hasFrontmatter } from '@chronicle/shared/src/posts';
import { buildPageMeta } from '@chronicle/shared/src/pages';
import { loadMergedSiteConfig } from '../../utils/site/pluginConfigs';
import { normalizeColorTintStrength } from '../../utils/site/colorTint';
import { localizedPostFields, normalizePostIndex } from '@chronicle/shared/src/postIndex';
import type { FooterLinkConfig } from '../../utils/site/siteFooter';
import {
  POST_LOCALES,
  hashTranslationSource,
  normalizePostLocale,
  parseTranslationFilename,
} from '@chronicle/shared/src/translations';
import { extractBodySummary } from '@chronicle/shared/src/utils/summary';
import {
  isLegacyFeaturedTag,
  stripLegacyFeaturedTag,
} from '@chronicle/shared/src/tags';
import { getTagMetadata, loadTagResolver } from '../tagMeta';
import { setDataContext, applyPostExtensions, applySettingsExtensions, getDataHook } from '../pluginHooks';
import type { DataSource, PostMeta, LocalPost, LocalSettings, ChronicleComment, CommentTreeNode, PostPageConfig, PageMeta, LocalPage } from '../types';

/** Resolve asset:// protocol to /assets/ (public URL) */
function resolveAssetUrl(url: string): string {
  if (!url) return ''
  if (url.startsWith('asset://')) return '/assets/' + url.slice(8)
  return url
}

/** Read a YAML or JSON file, returning the parsed object */
function readDataFile(filePath: string): Record<string, any> | null {
  if (!fs.existsSync(filePath)) return null
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    if (filePath.endsWith('.yml') || filePath.endsWith('.yaml')) return YAML.parse(raw) ?? null
    return JSON.parse(raw)
  } catch { return null }
}

// Content-hash cache keyed by (path, size, mtime): a background video is large,
// and getPublicSettings() runs once per rendered page, so we must not re-read +
// re-hash the whole file 38× per build. Size+mtime is a safe "did it change"
// proxy — dev edits bump mtime and recompute the hash.
const _fileHashCache = new Map<string, string>();
function fileHash(src: string): string {
  const stat = fs.statSync(src);
  const key = `${src}:${stat.size}:${stat.mtimeMs}`;
  let hash = _fileHashCache.get(key);
  if (!hash) {
    hash = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex').slice(0, 8);
    _fileHashCache.set(key, hash);
  }
  return hash;
}

const BG_IMAGE_RE = /\.(jpg|jpeg|png|gif|webp|avif|svg)$/i;
const BG_VIDEO_RE = /\.(mp4|webm|ogg|mov)$/i;
// A fallback first-frame poster (background_alt.<ext>) is NOT a background image —
// it is the <video> poster. Skip it in image discovery so it never "covers" the video.
const BG_POSTER_RE = /_alt\.(jpg|jpeg|png|gif|webp|avif|svg)$/i;

/** Raster source types the asset pipeline compresses to .webp/.avif siblings. */
const BG_RASTER_RE = /\.(jpg|jpeg|png|gif)$/i;

/**
 * Build the compressed-variant candidates for a background file, best first:
 * [avif, webp, original]. The asset pipeline (astro.config.mjs) emits
 * `<base>.webp` / `<base>.avif` next to jpg/jpeg/png/gif sources — but ONLY if
 * the variants actually exist on disk at build time, so a variant that wasn't
 * generated (e.g. source already webp/avif, or pipeline skipped) is omitted.
 * JS probes these in order and uses the first that decodes → smallest bytes.
 */
function backgroundCandidates(file: string, dir: string): string[] {
  const base = file.replace(/\.[^.]+$/, '');
  const cands: string[] = [];
  if (BG_RASTER_RE.test(file)) {
    for (const ext of ['avif', 'webp']) {
      const variant = `${base}.${ext}`;
      try {
        if (fs.existsSync(path.join(dir, variant))) {
          cands.push(`/data/background/${variant}?v=${fileHash(path.join(dir, variant))}`);
        }
      } catch { /* ignore */ }
    }
  }
  try {
    cands.push(`/data/background/${file}?v=${fileHash(path.join(dir, file))}`);
  } catch { /* ignore */ }
  return cands;
}

/** Auto-discover background image from data/background/ (poster files are skipped) */
function readBackgroundUrl(): string {
  try {
    const bgDir = path.join(DATA_DIR, 'background')
    if (!fs.existsSync(bgDir)) return ''
    const imgs = fs.readdirSync(bgDir).filter(f => BG_IMAGE_RE.test(f) && !f.startsWith('.') && !BG_POSTER_RE.test(f))
    if (imgs.length === 0) return ''
    const file = imgs[0]
    return `/data/background/${file}?v=${fileHash(path.join(bgDir, file))}`
  } catch { return '' }
}

/** Candidate list for the bg image (avif > webp > original), empty when no bg. */
function readBackgroundUrlCandidates(): string[] {
  try {
    const bgDir = path.join(DATA_DIR, 'background')
    if (!fs.existsSync(bgDir)) return []
    const imgs = fs.readdirSync(bgDir).filter(f => BG_IMAGE_RE.test(f) && !f.startsWith('.') && !BG_POSTER_RE.test(f))
    if (imgs.length === 0) return []
    return backgroundCandidates(imgs[0], bgDir)
  } catch { return [] }
}

/** Auto-discover the fallback first-frame poster (background_alt.<ext>) for the video. */
function readBackgroundPoster(): string {
  try {
    const bgDir = path.join(DATA_DIR, 'background')
    if (!fs.existsSync(bgDir)) return ''
    const posters = fs.readdirSync(bgDir).filter(f => BG_POSTER_RE.test(f) && !f.startsWith('.'))
    if (posters.length === 0) return ''
    const file = posters[0]
    return `/data/background/${file}?v=${fileHash(path.join(bgDir, file))}`
  } catch { return '' }
}

/** Candidate list for the poster (avif > webp > original), empty when none. */
function readBackgroundPosterCandidates(): string[] {
  try {
    const bgDir = path.join(DATA_DIR, 'background')
    if (!fs.existsSync(bgDir)) return []
    const posters = fs.readdirSync(bgDir).filter(f => BG_POSTER_RE.test(f) && !f.startsWith('.'))
    if (posters.length === 0) return []
    return backgroundCandidates(posters[0], bgDir)
  } catch { return [] }
}

/** Auto-discover background video from data/background/ (image/poster = above) */
function readBackgroundVideo(): string {
  try {
    const bgDir = path.join(DATA_DIR, 'background')
    if (!fs.existsSync(bgDir)) return ''
    const vids = fs.readdirSync(bgDir).filter(f => BG_VIDEO_RE.test(f) && !f.startsWith('.'))
    if (vids.length === 0) return ''
    const file = vids[0]
    return `/data/background/${file}?v=${fileHash(path.join(bgDir, file))}`
  } catch { return '' }
}

/** Read background metadata from data/background/background.yml */
function readBackgroundMeta(): string {
  const bgMeta = readDataFile(path.join(DATA_DIR, 'background', 'background.yml'))
  return bgMeta ? JSON.stringify(bgMeta) : ''
}

/** Read a single key from data/background/background.yml (e.g. backgroundColorLight). */
function parseBackgroundColor(key: string): string {
  try {
    const meta = readDataFile(path.join(DATA_DIR, 'background', 'background.yml'))
    if (meta && typeof meta === 'object') return String((meta as Record<string, any>)[key] || '')
  } catch { /* ignore */ }
  return ''
}

/** Strip YAML frontmatter, returning the body */
function stripFrontmatter(content: string): string {
    if (!content) return '';
    if (content.startsWith('---')) {
        const end = content.indexOf('---', 3);
        if (end !== -1) return content.slice(end + 3).trim();
    }
    return content;
}

/** Parse YAML frontmatter attributes from markdown content */
function parseFrontmatterYaml(content: string): Record<string, unknown> {
    const attrs: Record<string, unknown> = {};
    if (!content || !content.startsWith('---')) return attrs;
    const end = content.indexOf('---', 3);
    if (end === -1) return attrs;
    const fm = content.slice(3, end);

    // Simple line-by-line YAML parser for frontmatter subset
    const lines = fm.split('\n');
    const stack: { key: string; indent: number }[] = [];
    let currentIndent = 0;

    for (const line of lines) {
        if (!line.trim() || line.trim().startsWith('#')) continue;
        const indent = line.search(/\S/);
        const trimmed = line.trim();

        // Key: value or Key:
        const kvMatch = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_]*):\s*(.*)$/);
        if (kvMatch) {
            const key = kvMatch[1];
            let value = kvMatch[2].trim();

            // Pop stack for dedent
            while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
                stack.pop();
            }

            if (value === '') {
                // Key with no value — might start a list on next lines
                // For now, initialize as empty array (will be populated by list items)
                attrs[key] = [];
                stack.push({ key, indent });
            } else {
                // Remove surrounding quotes
                if ((value.startsWith('"') && value.endsWith('"')) ||
                    (value.startsWith("'") && value.endsWith("'"))) {
                    value = value.slice(1, -1);
                }
                const converted = value === 'null' ? null : value === 'true' ? true : value === 'false' ? false : value;
                if (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
                    attrs[key] = converted;
                } else {
                    attrs[key] = converted;
                }
            }
            continue;
        }

        // List item: - value
        const listMatch = trimmed.match(/^-\s+(.*)$/);
        if (listMatch) {
            let itemValue = listMatch[1].trim();
            // Remove quotes
            if ((itemValue.startsWith('"') && itemValue.endsWith('"')) ||
                (itemValue.startsWith("'") && itemValue.endsWith("'"))) {
                itemValue = itemValue.slice(1, -1);
            }
            // Find the active list key (last in stack or direct attr)
            const activeKey = stack.length > 0 ? stack[stack.length - 1].key : null;
            if (activeKey && Array.isArray(attrs[activeKey])) {
                (attrs[activeKey] as unknown[]).push(itemValue);
            }
        }
    }

    return attrs;
}

// ── Path Resolution ─────────────────────────────────────

const DATA_DIR = resolveDataDir();
setDataContext({ dataDir: DATA_DIR });
const POSTS_DIR = path.join(DATA_DIR, 'posts');
const INDEX_FILE = path.join(POSTS_DIR, 'index.json');

const PROFILE_FILE = path.join(DATA_DIR, 'profile.yml');

// Markdown rendering centralized in src/utils/content/chronicleMarkdown.ts
// Uses markdown-it with custom rules for katex, code chunks, file cards, images.

// ── Post page config (3.1.x) — flat top-level groups from site.yml ──
// （类型定义见 src/data/types.ts；此处仅保留合并逻辑）

const POST_TOC_DEFAULTS = { inlineToc: true, tocFloat: true, mobileTocControl: true };
const POST_PAGE_DEFAULTS: Record<string, any> = {
  postMeta: { metaUpdated: true, metaStats: true, metaAiBadge: true, showTags: true },
  postToc: POST_TOC_DEFAULTS,
  postRails: { leftAlwaysFloat: false, rightAlwaysFloat: false },
  postCover: { list: true, detail: true, collapsed: false },
  postTocEnabled: true,
};

/**
 * Merge raw site.yml values over defaults. Accepts the flat 3.1.x keys
 * (postMeta / postToc / ...), the nested `post:` block, and the legacy
 * `reading-experience` plugin group for TOC settings. TOC is now a core
 * feature, so its settings are normalized here rather than by a plugin hook.
 */
function normalizePostConfig(raw: unknown): PostPageConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const legacy = src.post && typeof src.post === 'object' ? (src.post as Record<string, any>) : {};
  const reading = src['reading-experience'] && typeof src['reading-experience'] === 'object'
    ? (src['reading-experience'] as Record<string, any>)
    : {};
  const out: Record<string, any> = {};
  for (const key of Object.keys(POST_PAGE_DEFAULTS)) {
    const def = (POST_PAGE_DEFAULTS as Record<string, any>)[key];
    const legacyKey = { postMeta: 'meta', postToc: 'toc', postRails: 'rails', postCover: 'cover', postCollectionNav: 'collectionNav', postEndOfArticle: 'endOfArticle', postComments: 'comments', postTocEnabled: 'toc.enabled', postCollectionNavEnabled: 'collectionNav.enabled' }[key];
    let legacyVal: unknown;
    if (legacyKey) {
      legacyVal = legacy;
      for (const p of String(legacyKey).split('.')) {
        if (legacyVal == null || typeof legacyVal !== 'object') { legacyVal = undefined; break; }
        legacyVal = (legacyVal as Record<string, any>)[p];
      }
    }
    let groupVal: unknown;
    if (key === 'postToc') groupVal = reading.toc;
    else if (key === 'postTocEnabled') groupVal = reading.toc?.enabled;
    // Core post/TOC settings win over the legacy plugin group; older sites
    // that still store TOC in reading-experience/config.yml keep working.
    const val = key === 'postToc' || key === 'postTocEnabled'
      ? (src[key] ?? legacyVal ?? groupVal)
      : (groupVal ?? src[key] ?? legacyVal);
    if (val && typeof val === 'object' && !Array.isArray(val) && def && typeof def === 'object') {
      out[key] = { ...def, ...val };
    } else {
      out[key] = val !== undefined ? val : def;
    }
  }
  return out as PostPageConfig;
}

// ── Post Access ──────────────────────────────────────────

// Cache: avoid re-scanning the filesystem on every call during build.
// In dev mode (astro dev) the cache is bypassed so edits reflect immediately.
let _postCache: PostMeta[] | null = null;
let _postCacheMtime = 0;
// Cache: avoid re-rendering markdown→HTML for the same post across multiple pages
const _htmlCache = new Map<string, string>();

function isCacheStale(): boolean {
  if (!_postCache) return true;
  try {
    const stat = fs.statSync(INDEX_FILE);
    return stat.mtimeMs > _postCacheMtime;
  } catch { return true; }
}

/** Parse a YAML date string into an ISO string (handles both ISO and YAML date formats) */
function normalizeDate(raw: unknown): string {
    if (raw instanceof Date) return raw.toISOString();
    const str = String(raw || '').trim();
    if (!str) return new Date().toISOString();
    // Try parsing — YAML dates like "2024-01-01" parse cleanly
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/** Scan posts/ directory and build PostMeta array from index.md / <id>.md files (fallback when index.json is missing) */
function scanPostsFromDisk(): PostMeta[] {
    const posts: PostMeta[] = [];

    if (!fs.existsSync(POSTS_DIR)) return posts;

    const entries = fs.readdirSync(POSTS_DIR, { withFileTypes: true });
    for (const entry of entries) {
        // 两种文章形态：posts/<id>/index.md（可带附件）与 posts/<id>.md（扁平，无附件）
        const ref = classifyPostEntry(entry.name, entry.isDirectory());
        if (!ref) continue;

        const id = ref.id;
        const mdPath = ref.shape === 'folder'
            ? path.join(POSTS_DIR, id, ref.filename)
            : path.join(POSTS_DIR, ref.filename);
        if (!fs.existsSync(mdPath)) continue;

        let raw: string;
        try {
            raw = fs.readFileSync(mdPath, 'utf-8');
        } catch {
            continue;
        }
        // 扁平文件只有在带 frontmatter 时才算文章（避免把 README.md 之类当文章）
        if (ref.shape === 'flat' && !hasFrontmatter(raw)) continue;

        // Parse frontmatter
        const attrs = parseFrontmatterYaml(raw);
        // 多作者：author 支持 YAML 列表或逗号分隔；author 保留首个、authors 存完整列表
        // 归一化：$site$ → 网站作者名，撞车去重（如 [$site$, Eightyfor] + name=Eightyfor → [Eightyfor]）
        const rawAuthors = Array.isArray(attrs.author)
            ? attrs.author.map((a: any) => String(a)).filter(Boolean)
            : (typeof attrs.author === 'string' && attrs.author.trim())
                ? attrs.author.split(',').map((s: string) => s.trim()).filter(Boolean)
                : [];
        const profileName = (getProfile() as Record<string, any>)?.name as string | undefined;
        const authorList = normalizeAuthors(rawAuthors, profileName);

        // tags: YAML 列表或逗号分隔；经 tags.yml 归一并去掉旧版 featured 魔法 tag
        const rawTags = Array.isArray(attrs.tags)
            ? attrs.tags.map((tag: unknown) => String(tag))
            : (typeof attrs.tags === 'string' && attrs.tags.trim())
                ? String(attrs.tags).split(',').map((tag: string) => tag.trim()).filter(Boolean)
                : [];
        const tags = loadTagResolver().canonicalize(stripLegacyFeaturedTag(rawTags));
        const featured = attrs.featured === true || rawTags.some(isLegacyFeaturedTag);

        posts.push({
            id,
            title: String(attrs.title || id),
            date: normalizeDate(attrs.date),
            updatedAt: attrs.updatedAt ? normalizeDate(attrs.updatedAt) : undefined,
            filename: ref.filename,
            summary: String(attrs.summary || ''),
            image: attrs.image ? String(attrs.image) : undefined,
            cover: attrs.cover ? String(attrs.cover) : undefined,
            tags,
            featured,
            status: String(attrs.status || 'published'),
            font: attrs.font ? String(attrs.font) : undefined,
            author: authorList[0] || undefined,
            authors: authorList.length ? authorList : undefined,
            aiGenerated: !!attrs.aiGenerated,
            type: (attrs.type === 'slides' || !!attrs.marp) ? 'slides' : (String(attrs.type || '') || undefined),
            slideshow: attrs.slideshow || undefined,
            // 扁平文章没有附件目录；dir 只对目录形态有意义。
            dir: ref.shape === 'folder' ? id : '',
            toc: [],
        });
    }

    // 插件扩展字段（合集归属等）由注册的 data hook 注入。
    for (const p of posts) applyPostExtensions(p);
    return posts;
}

/** Load all post metadata — index.json first, fall back to scanning directories */
function getAllPosts(): PostMeta[] {
    // In dev mode, check if cache is stale (index.json was rewritten)
    if (_postCache && !isCacheStale()) return _postCache;

    // Try index.json first (fast path)
    if (fs.existsSync(INDEX_FILE)) {
        try {
            const raw = fs.readFileSync(INDEX_FILE, 'utf-8');
            const parsed = JSON.parse(raw || '{}');
            // indexVersion 2 is `{ indexVersion, posts: [...] }`; the legacy
            // object keyed by id is still accepted (shared/postIndex).
            const entries = normalizePostIndex(parsed);
            let posts: any[] = [];
            if (entries.length > 0) {
              const profileName = (getProfile() as Record<string, any>)?.name as string | undefined;
              const tagResolver = loadTagResolver();
              // 作者归一化：$site$ → 网站作者名，撞车去重（如 [$site$, Eightyfor] + name=Eightyfor → [Eightyfor]）
              posts = entries.map((e) => {
                const rawAuthors = Array.isArray(e.authors) ? e.authors : (e.author ? [e.author] : []);
                const authors = normalizeAuthors(rawAuthors, profileName);
                const rawTags = Array.isArray(e.tags) ? e.tags.map((tag: unknown) => String(tag)) : [];
                // 标签经 tags.yml 归一（别名合并）；旧版魔法 featured tag → featured 布尔值
                const tags = tagResolver.canonicalize(stripLegacyFeaturedTag(rawTags));
                const featured = e.featured === true || rawTags.some(isLegacyFeaturedTag);
                return { ...e, tags, featured, author: authors[0] || undefined, authors: authors.length ? authors : undefined };
              });
              // Drop entries whose markdown file is gone: lists, feeds,
              // collections and prev/next all read this cache, so filtering here
              // keeps a stale index from surfacing posts that cannot be opened.
              const ghosts: string[] = [];
              posts = posts.filter((post) => {
                const exists = hasPostSource(DATA_DIR, post.id);
                if (!exists) ghosts.push(String(post.id));
                return exists;
              });
              if (ghosts.length > 0) {
                console.warn(
                  `[localDataSource] ignoring ${ghosts.length} post index entr${ghosts.length === 1 ? 'y' : 'ies'} ` +
                  `with no markdown file: ${ghosts.join(', ')}`,
                );
              }
            }
            if (posts.length > 0) {
                // 插件扩展字段（合集归属等）由注册的 data hook 注入。
                for (const p of posts) applyPostExtensions(p);
                _postCache = posts;
                _postCacheMtime = fs.statSync(INDEX_FILE).mtimeMs;
                return _postCache;
            }
        } catch { /* fall through to scan */ }
    }

    // Fallback: scan posts/ directory
    _postCache = scanPostsFromDisk();
    _postCacheMtime = Date.now();
    if (_postCache.length > 0) {
        if (import.meta.env.DEV) console.log(`[localDataSource] Scanned ${_postCache.length} posts from ${POSTS_DIR}`);
    } else {
        console.warn('[localDataSource] No posts found in', POSTS_DIR);
    }
    return _postCache;
}

/**
 * Get published posts only.
 *
 * With a locale, each post's display fields (title/summary/tags) are replaced by
 * its translation when one exists, so lists, cards, collection trees, prev/next
 * and search show the reader's language instead of the source language.
 */
export function getPublishedPosts(locale?: string): PostMeta[] {
    const published = getAllPosts().filter(p => p.status === 'published');
    const contentLocale = normalizePostLocale(locale);
    if (!contentLocale) return published;
    return published.map((post) => {
        const fields = localizedPostFields(post as any, contentLocale);
        return Object.keys(fields).length ? { ...post, ...fields } : post;
    });
}

interface PostVariant {
    /** Markdown file that will be rendered. */
    filePath: string;
    /** Content locale of the rendered file (translation locale or source lang). */
    lang?: string;
    /** The requested locale's translation file is used. */
    translated: boolean;
    /** A different-language file is shown because the translation is missing. */
    untranslated: boolean;
    /** The translation lags behind the source body (sourceHash mismatch). */
    stale: boolean;
    /** Source language declared by the post, when known. */
    sourceLang?: string;
    /** Locales that have a real translation file. */
    translations: string[];
    /** The translation file says it was produced by AI. */
    aiTranslated: boolean;
}

/**
 * Resolve which file to render for a post in a locale.
 *
 * Folder shape: index.md + index.<locale>.md siblings; flat shape: <id>.md +
 * <id>.<locale>.md siblings. A missing translation falls back to the source
 * file and is marked untranslated; a translation whose `sourceHash` no longer
 * matches the source body is marked stale.
 */
function resolvePostVariant(id: string, locale?: string): PostVariant | null {
    const folderFile = path.join(POSTS_DIR, id, 'index.md');
    const flatFile = path.join(POSTS_DIR, `${id}.md`);
    const shape: 'folder' | 'flat' | null = fs.existsSync(folderFile)
        ? 'folder'
        : fs.existsSync(flatFile) ? 'flat' : null;
    if (!shape) return null;

    const sourceFile = shape === 'folder' ? folderFile : flatFile;
    const sourceRaw = fs.readFileSync(sourceFile, 'utf-8');
    const sourceData = parsePostFile(sourceRaw, sourceFile).data as Record<string, unknown>;
    const sourceLang = normalizePostLocale(sourceData.lang) || undefined;

    /** locale → absolute file path */
    const translationFiles = new Map<string, string>();
    try {
        if (shape === 'folder') {
            for (const name of fs.readdirSync(path.join(POSTS_DIR, id))) {
                const translationLocale = parseTranslationFilename(name, 'folder', id);
                if (translationLocale) translationFiles.set(translationLocale, path.join(POSTS_DIR, id, name));
            }
        } else {
            for (const name of fs.readdirSync(POSTS_DIR)) {
                const translationLocale = parseTranslationFilename(name, 'flat', id);
                if (translationLocale) translationFiles.set(translationLocale, path.join(POSTS_DIR, name));
            }
        }
    } catch { /* unreadable folder: no translations */ }

    const translations = POST_LOCALES.filter((item) => translationFiles.has(item));
    // A post with translations but no declared `lang` is treated as English (the
    // default source locale): its source file must still be advertised as the
    // en variant, not just the translation locales.
    const effectiveSourceLang = sourceLang || (translations.length ? 'en' : undefined);
    const requested = normalizePostLocale(locale);

    if (requested && translationFiles.has(requested)) {
        const filePath = translationFiles.get(requested)!;
        const translationData = parsePostFile(fs.readFileSync(filePath, 'utf-8'), filePath).data as Record<string, unknown>;
        const staleHash = String(translationData.sourceHash || '');
        return {
            filePath,
            lang: requested,
            translated: true,
            untranslated: false,
            stale: Boolean(staleHash) && staleHash !== hashTranslationSource(sourceRaw),
            sourceLang: effectiveSourceLang,
            translations,
            aiTranslated: translationData.aiTranslated === true,
        };
    }

    // No translation for the requested locale: fall back to the source file.
    // Mark it untranslated when the post is multilingual (has translations) or
    // declares a source language that differs from the requested locale.
    const fallbackLang = effectiveSourceLang;
    const untranslated = Boolean(requested && fallbackLang && requested !== fallbackLang);
    return {
        filePath: sourceFile,
        lang: sourceLang,
        translated: false,
        untranslated,
        stale: false,
        sourceLang: effectiveSourceLang,
        translations,
        aiTranslated: false,
    };
}

/** Frontmatter fields a translation may override on the source metadata. */
function translationOverrides(data: Record<string, unknown>): Partial<PostMeta> {
    const overrides: Partial<PostMeta> = {};
    if (data.title) overrides.title = String(data.title);
    if (data.summary) overrides.summary = String(data.summary);
    if (Array.isArray(data.tags)) overrides.tags = data.tags.map(String);
    if (data.image) overrides.image = String(data.image);
    if (data.cover) overrides.cover = String(data.cover);
    if (data.updatedAt) overrides.updatedAt = normalizeDate(data.updatedAt);
    if (data.featured !== undefined) overrides.featured = data.featured === true;
    return overrides;
}

/** Get a single post with content */
export function getPostById(id: string, locale?: string): LocalPost | null {
    const posts = getAllPosts();
    const meta = posts.find(p => p.id === id);
    if (!meta) return null;
    const variant = resolvePostVariant(id, locale);
    if (!variant) return null;
    const raw = fs.readFileSync(variant.filePath, "utf-8");
    const content = meta?.type === "slides" ? raw : stripFrontmatter(raw);
    const overrides = variant.translated
        ? translationOverrides(parsePostFile(raw, variant.filePath).data as Record<string, unknown>)
        : {};
    // A translated page without its own summary describes its own body.
    if (variant.translated && !overrides.summary) {
        overrides.summary = extractBodySummary(content);
    }

    // Render markdown to HTML (cached per locale — SSG builds en/zh in parallel)
    const loc = locale || 'en';
    const cacheKey = id + ':' + loc;
    let compiledHtml = _htmlCache.get(cacheKey) || '';
    if (!compiledHtml && content) {
        try {
            setRenderPostId(id);
            setRenderProfiles(getProfiles());
            compiledHtml = renderChronicleMarkdown(content, loc);
            _htmlCache.set(cacheKey, compiledHtml);
        } catch (e) {
            console.warn('[localDataSource] Failed to render markdown for', id, e);
        }
    }

    // 插件扩展字段（合集归属等）由注册的 data hook 注入。
    return applyPostExtensions({
        ...meta,
        ...overrides,
        content,
        compiledHtml,
        lang: variant.lang,
        translated: variant.translated,
        untranslated: variant.untranslated,
        staleTranslation: variant.stale,
        translations: variant.translations,
        sourceLang: variant.sourceLang,
        aiTranslated: variant.aiTranslated,
    });
}

// ── Pages（about / legal）─────────────────────────────────

interface PageEntry {
    meta: PageMeta;
    filePath: string;
    /** Served from data/__about__/index.md until the v4 migration runs. */
    legacy: boolean;
    /** Relative asset base for markdown inside the page. */
    assetBase: string;
    /** shape decides where translations live. */
    shape: 'folder' | 'flat';
    /** locale → absolute translation file. */
    translationFiles: Map<string, string>;
    /** Source language, defaulting to English when translations exist. */
    sourceLang?: string;
}

/** Find `index.<locale>.md` / `<id>.<locale>.md` files beside a page source. */
function pageTranslationFiles(source: PageSource): Map<string, string> {
    const files = new Map<string, string>();
    if (source.format !== 'article') return files;
    const dir = path.dirname(source.filePath);
    try {
        for (const name of fs.readdirSync(dir)) {
            const locale = parseTranslationFilename(name, source.shape, source.id);
            if (locale) files.set(locale, path.join(dir, name));
        }
    } catch {
        // Unreadable folder: no translations.
    }
    return files;
}

/** Overlay a translation's own page metadata on the source metadata. */
function localizedPageMeta(meta: PageMeta, data: Record<string, unknown>): PageMeta {
    return {
        ...meta,
        title: data.title ? String(data.title).trim() || meta.title : meta.title,
        ...(data.summary ? { summary: String(data.summary) } : {}),
        ...(data.updatedAt ? { updatedAt: String(data.updatedAt) } : {}),
    };
}

/**
 * Read every page (data/pages/ plus the legacy about fallback) with its
 * normalised metadata. Rules (ids, kind, status, dates) come from
 * @chronicle/shared/src/pages so the content loader agrees.
 */
function readPageEntries(): PageEntry[] {
    const entries: PageEntry[] = [];
    for (const source of discoverPageSources(DATA_DIR)) {
        const raw = fs.readFileSync(source.filePath, 'utf-8');
        const { data } = parsePostFile(raw, source.filePath);
        let meta: PageMeta;
        try {
            meta = buildPageMeta(source.id, data, source.format)
        } catch (e) {
            throw new Error(`${e instanceof Error ? e.message : e} (${source.filePath})`);
        }
        const translationFiles = pageTranslationFiles(source);
        const translations = POST_LOCALES.filter((locale) => translationFiles.has(locale));
        const sourceLang = normalizePostLocale(data.lang) || (translations.length ? 'en' : undefined);
        meta = {
            ...meta,
            ...(sourceLang ? { lang: sourceLang } : {}),
            ...(translations.length ? { translations } : {}),
        };
        entries.push({
            meta,
            filePath: source.filePath,
            legacy: source.legacy === true,
            assetBase: source.legacy
                ? '/about'
                : source.shape === 'folder'
                    ? `/data/pages/${source.id}`
                    : '/data/pages',
            shape: source.shape,
            translationFiles,
            sourceLang,
        });
    }
    return entries;
}

/** Site footer links from data/site.yml `footer.links` (legacy: data/footer.yml). */
export function getFooterLinks(): FooterLinkConfig[] | null {
    const normalize = (links: unknown[]): FooterLinkConfig[] => links
        .filter((link): link is Record<string, unknown> => !!link && typeof link === 'object')
        .map((link) => {
            const labels = link.labels && typeof link.labels === 'object' && !Array.isArray(link.labels)
                ? Object.fromEntries(
                    Object.entries(link.labels as Record<string, unknown>)
                        .filter(([locale, label]) => locale && typeof label === 'string' && label.trim())
                        .map(([locale, label]) => [locale, String(label).trim()]),
                )
                : undefined;
            return {
                label: String(link.label ?? '').trim(),
                ...(labels && Object.keys(labels).length ? { labels } : {}),
                target: (link.target === 'page' || link.target === 'post' ? link.target : 'external') as FooterLinkConfig['target'],
                value: String(link.value ?? '').trim(),
                ...(link.newTab === false ? { newTab: false } : {}),
            };
        })
        .filter((link) => link.label && link.value);

    try {
        const siteFile = path.join(DATA_DIR, 'site.yml');
        if (fs.existsSync(siteFile)) {
            const site = YAML.parse(fs.readFileSync(siteFile, 'utf-8')) as Record<string, any> | null;
        if (site && typeof site === 'object') {
            if (Array.isArray((site as any).homepage?.footer?.links)) return normalize((site as any).homepage.footer.links);
            // Early 4.0 builds stored the footer at the top level.
            if (Array.isArray((site as any).footer?.links)) return normalize((site as any).footer.links);
        }
        }
        // Pre-4.0/early-4.0 fallback.
        const legacyFile = path.join(DATA_DIR, 'footer.yml');
        if (fs.existsSync(legacyFile)) {
            const legacy = YAML.parse(fs.readFileSync(legacyFile, 'utf-8')) as Record<string, unknown> | null;
            return Array.isArray(legacy?.links) ? normalize(legacy.links) : null;
        }
        return null;
    } catch (e) {
        console.warn('[localFs] Failed to parse footer links:', e);
        return null;
    }
}

/** Page metadata (about / legal), without the body; optional localized titles. */
export function getPages(locale?: string): PageMeta[] {
    const entries = readPageEntries();
    const requested = normalizePostLocale(locale);
    if (!requested) return entries.map((entry) => entry.meta);
    return entries.map((entry) => {
        const file = entry.translationFiles.get(requested);
        if (!file) return { ...entry.meta, lang: entry.sourceLang };
        try {
            const { data } = parsePostFile(fs.readFileSync(file, 'utf-8'), file);
            return { ...localizedPageMeta(entry.meta, data), lang: requested };
        } catch {
            return entry.meta;
        }
    });
}

/** A single page with its rendered markdown; `about` falls back to __about__. */
export function getPage(id: string, locale?: string): LocalPage | null {
    const entry = readPageEntries().find((candidate) => candidate.meta.id === id);
    if (!entry) return null;

    const requested = normalizePostLocale(locale);
    const translationFile = requested ? entry.translationFiles.get(requested) : undefined;
    const selectedFile = translationFile || entry.filePath;
    const raw = fs.readFileSync(selectedFile, 'utf-8');
    const { data, body } = parsePostFile(raw, selectedFile);
    const meta = translationFile ? localizedPageMeta(entry.meta, data) : entry.meta;
    const selectedLang = translationFile ? requested : entry.sourceLang;

    // Render markdown to HTML (cached per locale — SSG builds en/zh in parallel).
    // Custom HTML pages are emitted verbatim and never parsed as markdown.
    const loc = locale || 'en';
    const cacheKey = `page:${id}:${selectedFile}:${loc}`;
    let compiledHtml = meta.type === 'html' ? body : (_htmlCache.get(cacheKey) || '');
    if (meta.type !== 'html' && !compiledHtml && body) {
        try {
            // No post context: relative assets resolve inside the page directory.
            setRenderPostId('');
            setRelativeAssetBase(entry.assetBase);
            setRenderPageRoute('/p/' + id + '/');
            setRenderProfiles(getProfiles());
            compiledHtml = renderChronicleMarkdown(body, loc);
            setRenderPageRoute('');
            _htmlCache.set(cacheKey, compiledHtml);
        } catch (e) {
            console.warn('[localDataSource] Failed to render markdown for page', id, e);
        }
    }

    return {
        ...meta,
        ...(selectedLang ? { lang: selectedLang } : {}),
        translations: entry.meta.translations || [],
        sourceLang: entry.sourceLang,
        translated: Boolean(translationFile),
        untranslated: Boolean(requested && entry.sourceLang && requested !== entry.sourceLang && !translationFile),
        content: body,
        compiledHtml,
        sourcePath: selectedFile,
    };
}

// ── Settings ─────────────────────────────────────────────

/** Get public-safe settings */
const HOME_CARD_IDS = ['intro', 'recent', 'taxonomy', 'author', 'activity', 'carousel'] as const;

/**
 * Normalize homepage `columns` from site.yml (3.2): max 3 columns, unknown card
 * ids dropped, empty columns removed. Returns undefined when nothing valid is
 * configured, so the legacy layout (cardVisibility / singleColumnHomepage) keeps
 * working for existing sites.
 */
/**
 * Legacy sites (pre cardColumns) describe the homepage with
 * singleColumnHomepage + cardVisibility. Derive the equivalent columns so the
 * renderer and the CMS both see the new shape:
 *   [ { width: 300, cards: [intro, recent] },
 *     { width: 200, cards: [author, taxonomy, activity] } ]
 * A true singleColumnHomepage collapses everything into one 300-wide column.
 */
function deriveLegacyHomeColumns(raw: Record<string, any>): Array<{
  width: number;
  cards: Array<{ type: string }>;
}> {
  const visibility = raw.cardVisibility || {};
  const secondary = [
    ...(visibility.author === false ? [] : ['author']),
    ...(visibility.taxonomy === false ? [] : ['taxonomy']),
    ...(visibility.activity === false ? [] : ['activity']),
  ].map((type) => ({ type }));

  if (raw.singleColumnHomepage === true) {
    return [{ width: 300, cards: [{ type: 'intro' }, { type: 'recent' }, ...secondary] }];
  }

  return [
    { width: 300, cards: [{ type: 'intro' }, { type: 'recent' }] },
    { width: 200, cards: secondary },
  ].filter((column) => column.cards.length > 0);
}

interface HomeColumnCard {
  type: string;
  [key: string]: unknown;
}

function normalizeHomeColumns(value: unknown): Array<{ width?: number; maxWidth?: number; fullWidth?: boolean; cards: HomeColumnCard[] }> | undefined {
  if (!Array.isArray(value)) return undefined;
  const mapped = value.map((entry) => {
    const source = (entry ?? {}) as { cards?: unknown; width?: unknown; maxWidth?: unknown; fullWidth?: unknown };
    // Cards are ordered child objects (`{ type: intro }`) so the same card
    // may repeat.
    const rawCards = source.cards;
    const cards: HomeColumnCard[] = (Array.isArray(rawCards) ? rawCards : [])
      .flatMap((card) => {
        if (!card || typeof card !== 'object') return [];
        const type = (card as Record<string, unknown>).type;
        if (typeof type !== 'string' || !(HOME_CARD_IDS as readonly string[]).includes(type)) return [];
        return [{ ...(card as Record<string, unknown>), type }];
      });
    const width = Number(source.width);
    const maxWidth = Number(source.maxWidth);
    return {
      cards,
      ...(source.fullWidth === true ? { fullWidth: true } : {}),
      ...(Number.isFinite(width) && width > 0 ? { width } : {}),
      ...(Number.isFinite(maxWidth) && maxWidth > 0 ? { maxWidth } : {}),
    };
  }).filter((column) => column.cards.length > 0);
  // Full-width leading columns (normally one) are rendered before all regular
  // columns; the regular-column cap remains three.
  const leading = mapped.find((column) => column.fullWidth === true);
  const regular = mapped.filter((column) => column.fullWidth !== true).slice(0, 3);
  const columns = [...(leading ? [leading] : []), ...regular];
  return columns.length > 0 ? columns : undefined;
}

export function getPublicSettings(): LocalSettings {
    let raw = loadMergedSiteConfig(DATA_DIR) as Record<string, any>;
    // 树结构兼容：homepage/appearance/search 顶层块（对应 template-settings 的 x-tab 分块）
    // 摊平到顶层，顶层显式键优先；features 相关（comments/pages/rss/analytics）本就留顶层
    const BLOCKS = ['homepage', 'appearance', 'search']
    const flat: Record<string, any> = {}
    for (const b of BLOCKS) {
      const block = raw[b]
      if (block && typeof block === 'object') Object.assign(flat, block)
    }
    if (Object.keys(flat).length > 0) raw = { ...flat, ...raw }
    const result: Record<string, any> = {
        siteName: raw.siteName || raw.sitename || raw.site_name,
        siteDescription: raw.siteDescription || '',
        // 4.1.0: appearance.theme → colorScheme; 兼容 3.1.x frontend 前缀与旧 theme。
        colorScheme: raw.colorScheme ?? raw.theme ?? raw.frontendTheme,
        lockColorScheme: raw.lockColorScheme === true,
        colorTint: raw.colorTint === 'theme' || raw.colorTint === 'custom' ? raw.colorTint : 'off',
        colorTintColor: raw.colorTintColor,
        colorTintStrength: normalizeColorTintStrength(raw.colorTintStrength),
        accent: raw.accent ?? raw.frontendAccent,
        background: readBackgroundUrl(),
        backgroundVideo: readBackgroundVideo(),
        backgroundPoster: readBackgroundPoster(),
        backgroundCandidates: readBackgroundUrlCandidates(),
        backgroundPosterCandidates: readBackgroundPosterCandidates(),
        backgroundMeta: readBackgroundMeta(),
        // 背景色持久化在 background.yml（3.1.x）；兼容旧键（baseColor* / backgroundColor* / frontend*）
        baseColorLight: raw.baseColorLight ?? raw.backgroundColorLight ?? raw.frontendBackgroundColorLight
          ?? parseBackgroundColor('baseColorLight') ?? parseBackgroundColor('backgroundColorLight') ?? '',
        baseColorDark: raw.baseColorDark ?? raw.backgroundColorDark ?? raw.frontendBackgroundColorDark
          ?? parseBackgroundColor('baseColorDark') ?? parseBackgroundColor('backgroundColorDark') ?? '',
        font: raw.font ?? raw.frontendFont,
        fontSources: raw.fontSources || {},
        // ── 开关按插件分组读取（site.yml 每插件一段，组内开关键 = featureFlag 名）──
        // 单功能插件（friends/collections/slides）site.yml 只存 enabled——页面开关 = 总开关，
        // 顶层镜像键作为派生值回退到组内 enabled（兼容旧消费方）
        friendsPage: raw.friends?.friendsPage ?? raw.friends?.enabled ?? raw.friendsPage ?? true,
        rss: raw.rss ?? true,
        searchSuggestions: raw.search?.searchSuggestions ?? true,
        globalSearch: raw.search?.globalSearch ?? raw.globalSearch ?? true,
        fullTextSearch: raw.search?.fullTextSearch ?? true,
        // comments：enabled 总开关优先折叠；comments 子开关（评论区显隐）在其上叠加
        comments: raw.comments?.enabled === false ? false : (raw.comments?.comments ?? raw.comments ?? true),
        // 单功能插件（reading-experience）：组内只存 enabled——readingExperience 派生键回退到 enabled
        readingExperience: raw['reading-experience']?.enabled ?? true,
        slides: raw.slides?.slides ?? raw.slides?.enabled ?? true,
        // featureFlags 镜像（when.featureFlag 评估读这里）：组内开关键 + featureFlags 段 +
        // 顶层布尔键（兼容）；键名由插件声明（TEMPLATE_MANIFEST.plugins.featureFlag）
        featureFlags: {
            ...(raw.featureFlags || {}),
            searchSuggestions: raw.search?.searchSuggestions ?? raw.featureFlags?.searchSuggestions ?? true,
            globalSearch: raw.search?.globalSearch ?? raw.featureFlags?.globalSearch ?? true,
            fullTextSearch: raw.search?.fullTextSearch ?? raw.featureFlags?.fullTextSearch ?? true,
            comments: raw.comments?.enabled === false ? false : (raw.comments?.comments ?? raw.comments?.enabled ?? raw.featureFlags?.comments ?? true),
            readingExperience: raw['reading-experience']?.enabled ?? raw.featureFlags?.readingExperience ?? true,
            friendsPage: raw.friends?.friendsPage ?? raw.friends?.enabled ?? raw.featureFlags?.friendsPage ?? true,
            slides: raw.slides?.slides ?? raw.slides?.enabled ?? raw.featureFlags?.slides ?? true,
            rss: raw.rss ?? raw.featureFlags?.rss ?? true,
            ...Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'boolean')),
        },
        homepageMode: raw.homepageMode,
        coverDeck: typeof raw.coverDeck === 'string' && raw.coverDeck ? raw.coverDeck : 'auto',
        carousel: raw.carousel && typeof raw.carousel === 'object' ? raw.carousel : {},
        // Per-placement cover-deck carousel config. Legacy sites fall back to
        // the plugin-level `carousel` section in DeckProvider.
        coverCarousel: raw.coverCarousel && typeof raw.coverCarousel === 'object' && !Array.isArray(raw.coverCarousel)
          ? raw.coverCarousel
          : undefined,
        singleColumnHomepage: raw.singleColumnHomepage,
        cardColumns: normalizeHomeColumns(raw.cardColumns) ?? deriveLegacyHomeColumns(raw),        cardFlowMaxWidth: Number.isFinite(Number(raw.cardFlowMaxWidth)) && Number(raw.cardFlowMaxWidth) > 0
          ? Number(raw.cardFlowMaxWidth)
          : 1200,
        cardVisibility: raw.cardVisibility || {},
        recentUpdates: raw.recentUpdates || {},
        gaMeasurementId: raw.analytics?.gaMeasurementId ?? raw.gaMeasurementId,
        analytics: raw.analytics || {},
        icpNumber: raw.icpNumber || '',
        defaultPerformanceMode: raw.defaultPerformanceMode || 'auto',
        comment: raw.comment || {},
        post: normalizePostConfig(raw),
    };
    applySettingsExtensions(result);
    return result as LocalSettings;
}

/** Get author profile — avatar auto-discovered from data/avatar/<id>.* */
function discoverAvatar(id: string): string {
    const avatarDir = path.join(DATA_DIR, 'avatar')
    const exts = /\.(jpg|jpeg|png|gif|webp|avif|svg)$/i
    try {
        if (!fs.existsSync(avatarDir)) return ''
        const entries = fs.readdirSync(avatarDir, { withFileTypes: true })
        // data/avatar/<id>.<ext>
        const direct = entries
            .filter(entry => entry.isFile() && exts.test(entry.name) && !entry.name.startsWith('.'))
            .map(entry => entry.name)
            .find(name => path.parse(name).name === id)
        if (direct) return `/data/avatar/${direct}`
        // data/avatar/<id>/<first image>
        const folder = entries.find(entry => entry.isDirectory() && entry.name === id)
        if (folder) {
            const nested = fs.readdirSync(path.join(avatarDir, id), { withFileTypes: true })
                .filter(entry => entry.isFile() && exts.test(entry.name) && !entry.name.startsWith('.'))
                .map(entry => entry.name)
            if (nested.length > 0) return `/data/avatar/${id}/${nested[0]}`
        }
    } catch {}
    return ''
}

function readProfileFile(): Record<string, any> {
    const raw = readDataFile(PROFILE_FILE) || {}
    // New shape: profiles: { site: {...}, alice: {...} }
    if (raw.profiles && typeof raw.profiles === 'object' && !Array.isArray(raw.profiles)) return raw
    // Legacy shape: one site profile at the top level.
    return {
        profiles: {
            site: {
                ...raw,
                kind: raw.kind || 'person',
                id: 'site',
                loc: raw.loc ?? raw.location ?? '',
            },
        },
    }
}

/** All profiles keyed by id. */
export function getProfiles(): Record<string, Record<string, unknown>> {
    const raw = readProfileFile()
    const out: Record<string, Record<string, unknown>> = {}
    for (const [id, value] of Object.entries(raw.profiles as Record<string, any>)) {
        if (!value || typeof value !== 'object') continue
        const profile: Record<string, any> = { ...value, id }
        if (!profile.avatar) {
            const discovered = discoverAvatar(id)
            if (discovered) profile.avatar = discovered
        }
        if (profile.avatar) profile.avatar = resolveAssetUrl(profile.avatar)
        out[id] = profile
    }
    return out
}

export function getProfile(id = 'site'): Record<string, unknown> {
    return getProfiles()[id] || {}
}

/**
 * Data-source capabilities contributed by plugins (e.g. collections).
 *
 * The collections plugin registers its own `getCollections` hook, which takes
 * precedence in the DataSource proxy; this method stays as the fallback for
 * builds without that plugin and prunes ghost post nodes the same way.
 */
export function getCollections(locale?: string): Record<string, unknown> {
    const hook = getDataHook('getCollections');
    const data = (hook ? hook(locale) : { collections: [] }) as { collections?: any[] };
    const collections = (Array.isArray(data.collections) ? data.collections : []).map((collection) =>
        Array.isArray(collection?.nodes)
            ? { ...collection, nodes: pruneGhostNodes(collection.nodes, DATA_DIR) }
            : collection,
    );
    return { ...data, collections };
}

export function getCollectionPostIds(collectionName: string): string[] {
    const hook = getDataHook('getCollectionPostIds');
    return hook ? hook(collectionName) : [];
}

// ── Comments ──────────────────────────────────────────────

/** Comments are provided by the comments plugin data hook. */
export function getComments(postId: string): ChronicleComment[] {
  const hook = getDataHook('getComments');
  return hook ? hook(postId) : [];
}

/**
 * Build a nested tree from a flat parent-reference comment list (Staticman format).
 * Top-level comments have parent === null or undefined.
 * Each returned comment has its children in a `replies` array.
 */
export function buildCommentTree(flat: ChronicleComment[]): CommentTreeNode[] {
  const byParent = new Map<string, CommentTreeNode[]>();

  for (const c of flat) {
    const parentKey = c.parent || '__root__';
    if (!byParent.has(parentKey)) byParent.set(parentKey, []);
    byParent.get(parentKey)!.push({ ...c, replies: [] });
  }

  function attachChildren(parent: CommentTreeNode): CommentTreeNode {
    const children = byParent.get(parent.id) || [];
    parent.replies = children.map(attachChildren);
    // Sort children by date ascending (oldest reply first)
    parent.replies.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return parent;
  }

  const roots = (byParent.get('__root__') || []).map(attachChildren);
  // Sort roots by date descending (newest top-level comment first)
  roots.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return roots;
}

// ── Debug ────────────────────────────────────────────────

if (import.meta.env.DEV) {
  console.log('[localFs] Posts:', getAllPosts().length, '| Published:', getPublishedPosts().length);
}

// ── Adapter 出口 ─────────────────────────────────────────
// DataSource 契约实现（src/data/index.ts 为唯一注册点）。
export const localFsAdapter: DataSource = {
  getPublishedPosts,
  getPostById,
  getProfile,
  getProfiles,
  getPublicSettings,
  getComments,
  getCollections,
  getCollectionPostIds,
  getPages,
  getPage,
  getFooterLinks,
  getTags: getTagMetadata,
};
