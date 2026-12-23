/**
 * Chronicle Gen — Post Index Builder
 *
 * Generates data/posts/index.json from the posts/ directory.
 * Pure function: reads posts/ + collections.yml → writes index.json.
 * Callable from CMS (via Electron IPC), gen build, CI/CD, or CLI.
 *
 * This is the CANONICAL implementation. All index generation flows
 * through rebuildPostIndex() — no other code should build or patch
 * index.json directly.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import YAML from 'yaml'
import { extractBodySummary } from '../../../shared/src/utils/summary.ts'
import { classifyPostEntry, hasFrontmatter } from '../../../shared/src/posts.ts'
import { buildPostIndexFile } from '../../../shared/src/postIndex.ts'
import {
  createTagResolver,
  isLegacyFeaturedTag,
  normalizeTagMetadata,
  stripLegacyFeaturedTag,
} from '../../../shared/src/tags.ts'
import {
  POST_LOCALES,
  hashTranslationSource,
  normalizePostLocale,
  parseTranslationFilename,
} from '../../../shared/src/translations.ts'

/**
 * @typedef {Object} IndexEntry
 * @property {string} id
 * @property {string} title
 * @property {string} date
 * @property {string[]} tags
 * @property {boolean} featured
 * @property {string} status
 * @property {string} [summary]
 * @property {string} [image]
 * @property {string} [cover]
 * @property {string} [font]
 * @property {string|null} [author]
 * @property {string[]} [authors]
 * @property {boolean} [aiGenerated]
 * @property {'article'|'slides'} [type]
 * @property {Record<string, unknown>} [extensions]
 */

/**
 * @typedef {import('../../../shared/src/postIndex.ts').CollectionMembership} CollectionMembership
 */

/**
 * Parse YAML frontmatter into a plain object.
 *
 * Real YAML (not the line-based subset the CMS preview uses) so list syntax
 * works the same way it does in the content loader: `tags: [a, b]`,
 * `tags:` block lists and `author:` lists included.
 * @param {string} raw
 * @returns {Record<string, any>}
 */
function parseFrontmatter(raw) {
  if (!raw.startsWith('---')) return {}
  const end = raw.indexOf('---', 3)
  if (end === -1) return {}

  let fm
  try {
    fm = YAML.parse(raw.slice(3, end))
  } catch {
    return {}
  }
  if (!fm || typeof fm !== 'object' || Array.isArray(fm)) return {}

  // Comma-separated strings and YAML lists are both accepted for tags/author.
  if (typeof fm.tags === 'string') {
    fm.tags = fm.tags.split(',').map((tag) => tag.trim()).filter(Boolean)
  } else if (Array.isArray(fm.tags)) {
    fm.tags = fm.tags.map((tag) => String(tag))
  }
  if (Array.isArray(fm.author)) {
    fm.author = fm.author.map((author) => String(author)).filter(Boolean).join(', ')
  }
  return fm
}

/**
 * Read data/tags.yml and build the tag resolver (canonical names + aliases).
 * Missing or malformed metadata yields an empty resolver: tags stay as authored.
 * @param {string} dataDir
 */
function loadTagResolver(dataDir) {
  const file = path.join(dataDir, 'tags.yml')
  if (!fs.existsSync(file)) return createTagResolver([])
  try {
    return createTagResolver(normalizeTagMetadata(YAML.parse(fs.readFileSync(file, 'utf-8'))))
  } catch {
    return createTagResolver([])
  }
}

/**
 * Build post→collections memberships from collections.yml (many-to-many).
 * Order follows collections.yml; a post may belong to several collections and
 * each membership records the group path. The collection marked `primary` wins
 * when a consumer needs a single collection context.
 * Keep this in sync with template-astro plugins/collections/data.ts.
 * @param {string} dataDir
 * @returns {Map<string, CollectionMembership[]>}
 */
function collectionsEnabled(dataDir) {
  const configFile = path.join(dataDir, 'plugins', 'collections', 'config.yml')
  if (fs.existsSync(configFile)) {
    try {
      const cfg = YAML.parse(fs.readFileSync(configFile, 'utf-8')) || {}
      return cfg.enabled !== false && cfg.post?.collectionNav?.enabled !== false
    } catch { return true }
  }
  const siteFile = path.join(dataDir, 'site.yml')
  if (!fs.existsSync(siteFile)) return true
  try {
    const site = YAML.parse(fs.readFileSync(siteFile, 'utf-8')) || {}
    const cfg = site.collections || {}
    return cfg.enabled !== false && cfg.collectionPage !== false
  } catch {
    return true
  }
}

function buildCollectionIndex(dataDir) {
  /** @type {Map<string, CollectionMembership[]>} */
  const map = new Map()
  if (!collectionsEnabled(dataDir)) return map
  const contentFile = path.join(dataDir, 'plugins', 'collections', 'content.yml')
  const file = fs.existsSync(contentFile) ? contentFile : path.join(dataDir, 'collections.yml')
  if (!fs.existsSync(file)) return map

  try {
    const data = YAML.parse(fs.readFileSync(file, 'utf-8'))
    const cols = Array.isArray(data) ? data : (data?.collections || [])

    /**
     * @param {any[]} nodes
     * @param {string} colName
     * @param {string} colSlug
     * @param {boolean} primary
     * @param {string[]} parents
     */
    function walk(nodes, colName, colSlug, primary, parents) {
      if (!Array.isArray(nodes)) return
      for (const node of nodes) {
        if (node?.type === 'post' && node.id) {
          const id = String(node.id)
          const path = parents.length > 0
            ? `${colName} / ${parents.join(' / ')}`
            : colName
          /** @type {CollectionMembership} */
          const membership = { name: colName, path }
          if (colSlug) membership.slug = colSlug
          if (primary) membership.primary = true
          const existing = map.get(id)
          if (existing) existing.push(membership)
          else map.set(id, [membership])
        }
        if (node?.type === 'group' && Array.isArray(node.children)) {
          walk(node.children, colName, colSlug, primary, [...parents, node.title || 'Untitled'])
        }
      }
    }

    for (const col of cols) {
      if (col.name && Array.isArray(col.nodes)) {
        walk(col.nodes, String(col.name), String(col.slug || ''), col.primary === true, [])
      }
    }
  } catch { /* collections.yml may not exist or be malformed */ }

  return map
}

/**
 * Build the complete posts index from the posts/ directory.
 * Includes both article metadata AND collection assignments in one pass.
 *
 * @param {string} dataDir — path to the data/ directory
 * @returns {IndexEntry[]}
 */
export function buildPostIndex(dataDir) {
  const postsDir = path.join(dataDir, 'posts')
  /** @type {IndexEntry[]} */
  const index = []

  if (!fs.existsSync(postsDir)) return index

  const collectionIndex = buildCollectionIndex(dataDir)
  const tagResolver = loadTagResolver(dataDir)
  // Flat translations are siblings in posts/: <id>.<locale>.md. Index them once.
  /** @type {Map<string, Map<string, string>>} */
  const flatTranslations = new Map()
  for (const entry of fs.readdirSync(postsDir, { withFileTypes: true })) {
    if (entry.isDirectory()) continue
    const name = entry.name
    if (!name.endsWith('.md')) continue
    const base = name.slice(0, -3)
    const dot = base.lastIndexOf('.')
    if (dot <= 0) continue
    const id = base.slice(0, dot)
    const locale = normalizePostLocale(base.slice(dot + 1))
    if (!locale) continue
    const locales = flatTranslations.get(id) || new Map()
    locales.set(locale, name)
    flatTranslations.set(id, locales)
  }
  /** @type {Map<string, string>} id → file path, to catch folder/flat collisions */
  const seen = new Map()

  for (const entry of fs.readdirSync(postsDir, { withFileTypes: true })) {
    // 两种文章形态：posts/<id>/index.md（可带附件）与 posts/<id>.md（扁平，无附件）
    const ref = classifyPostEntry(entry.name, entry.isDirectory())
    if (!ref) continue
    const slug = ref.id
    const mdPath = ref.shape === 'folder'
      ? path.join(postsDir, slug, ref.filename)
      : path.join(postsDir, ref.filename)
    if (!fs.existsSync(mdPath)) continue

    const duplicate = seen.get(slug)
    if (duplicate) {
      throw new Error(
        `Duplicate post id "${slug}": ${duplicate} and ${mdPath}. ` +
        'A post is either a folder (index.md) or a flat file, not both.',
      )
    }
    seen.set(slug, mdPath)

    const raw = fs.readFileSync(mdPath, 'utf-8')
    // 扁平文件只有在带 frontmatter 时才算文章（避免把 README.md 之类当文章）
    if (ref.shape === 'flat' && !hasFrontmatter(raw)) continue
    const fm = parseFrontmatter(raw)

    const memberships = collectionIndex.get(slug)
    const summary = fm.summary || extractBodySummary(raw)
    // Tags are canonicalised through tags.yml (aliases merged); the pre-4.0
    // magic tag becomes the `featured` boolean and never shows up as a tag.
    const rawTags = Array.isArray(fm.tags) ? fm.tags.map((tag) => String(tag)) : []
    const legacyFeatured = rawTags.some(isLegacyFeaturedTag)
    const tags = tagResolver.canonicalize(stripLegacyFeaturedTag(rawTags))
    const featured = fm.featured === true || legacyFeatured
    // Translations: sibling files per content locale, plus stale detection via
    // the translation's own `sourceHash` against the current source body.
    /** @type {Map<string, string>} locale → file name */
    const translationFiles = new Map()
    if (ref.shape === 'folder') {
      try {
        for (const name of fs.readdirSync(path.join(postsDir, slug))) {
          const locale = parseTranslationFilename(name, 'folder', slug)
          if (locale) translationFiles.set(locale, name)
        }
      } catch { /* folder vanished mid-build */ }
    } else {
      const siblings = flatTranslations.get(slug)
      if (siblings) for (const [locale, name] of siblings) translationFiles.set(locale, name)
    }
    const translations = POST_LOCALES.filter((locale) => translationFiles.has(locale))
    const sourceHash = hashTranslationSource(raw)
    const staleTranslations = []
    // Display fields the translation overrides in lists/cards/search.
    const translationTitles = {}
    const translationSummaries = {}
    const translationTags = {}
    for (const locale of translations) {
      const name = translationFiles.get(locale)
      const translationPath = ref.shape === 'folder'
        ? path.join(postsDir, slug, name)
        : path.join(postsDir, name)
      try {
        const translationRaw = fs.readFileSync(translationPath, 'utf-8')
        const translationFm = parseFrontmatter(translationRaw)
        if (translationFm.title) translationTitles[locale] = String(translationFm.title)
        // Prefer an explicit summary; otherwise derive it from the translated
        // body so list cards use the reader's language instead of the source
        // summary (the post page already derives its own summary this way).
        const translationSummary = translationFm.summary
          ? String(translationFm.summary)
          : extractBodySummary(translationRaw)
        if (translationSummary) translationSummaries[locale] = translationSummary
        const rawTranslationTags = Array.isArray(translationFm.tags)
          ? translationFm.tags.map((tag) => String(tag))
          : typeof translationFm.tags === 'string'
            ? translationFm.tags.split(',').map((tag) => tag.trim()).filter(Boolean)
            : []
        if (rawTranslationTags.length) {
          translationTags[locale] = tagResolver.canonicalize(stripLegacyFeaturedTag(rawTranslationTags))
        }
        if (translationFm.sourceHash && String(translationFm.sourceHash) !== sourceHash) {
          staleTranslations.push(locale)
        }
      } catch { /* unreadable translation: ignore */ }
    }
    const sourceLang = normalizePostLocale(fm.lang)
    // 多作者：author 逗号分隔（同 tags 约定）；author 保留首个以兼容单值消费方，authors 存完整列表
    const authors = typeof fm.author === 'string'
      ? fm.author.split(',').map((s) => s.trim()).filter(Boolean)
      : []
    /** @type {IndexEntry} */
    const out = {
      id: slug,
      title: fm.title || slug,
      date: fm.date || new Date().toISOString(),
      ...(fm.updatedAt ? { updatedAt: String(fm.updatedAt) } : {}),
      tags,
      featured,
      ...(sourceLang ? { lang: sourceLang } : {}),
      ...(translations.length ? { translations } : {}),
      ...(staleTranslations.length ? { staleTranslations } : {}),
      ...(Object.keys(translationTitles).length ? { translationTitles } : {}),
      ...(Object.keys(translationSummaries).length ? { translationSummaries } : {}),
      ...(Object.keys(translationTags).length ? { translationTags } : {}),
      status: fm.status || 'draft',
      summary,
      image: typeof fm.image === 'string' ? fm.image : undefined,
      ...(typeof fm.cover === 'string' && fm.cover.trim() ? { cover: fm.cover.trim() } : {}),
      font: fm.font,
      author: authors[0] || null,
      authors: authors.length ? authors : undefined,
      aiGenerated: fm.aiGenerated,
      type: fm.marp ? 'slides' : (fm.type || 'article'),
    }
    if (memberships && memberships.length > 0) {
      out.extensions = {
        ...(out.extensions || {}),
        collections: memberships,
      }
    }
    index.push(out)
  }

  return index
}

/**
 * Rebuild and write index.json. Returns the number of posts indexed.
 * This is the SINGLE CANONICAL entry point for index generation.
 *
 * @param {string} dataDir — path to the data/ directory
 * @returns {number} count of posts indexed
 */
export function rebuildPostIndex(dataDir) {
  const index = buildPostIndex(dataDir)
  const indexFile = path.join(dataDir, 'posts', 'index.json')
  fs.mkdirSync(path.dirname(indexFile), { recursive: true })
  // Versioned, array-shaped file (indexVersion 2). Readers accept the legacy
  // object shape through shared/postIndex.normalizePostIndex().
  fs.writeFileSync(indexFile, JSON.stringify(buildPostIndexFile(index), null, 2) + '\n', 'utf-8')
  return index.length
}
