/**
 * Chronicle Shared — Post Index File
 *
 * `data/posts/index.json` is a derived artifact: rebuilt by every build and by
 * the CMS reindex, never edited by hand.
 *
 * indexVersion 2 (4.0) — array-shaped, versioned:
 *
 *     { "indexVersion": 2, "posts": [ { "id": "hello", "title": "…" }, … ] }
 *
 * indexVersion 1 (3.x) — object keyed by id, no version field.
 *
 * Readers accept both shapes through `normalizePostIndex()`; writers always
 * write version 2. A post may belong to several collections (many-to-many), so
 * `extensions.collections` is an array of memberships, one of which may be
 * marked `primary`.
 */

export const POST_INDEX_VERSION = 2

/** One collection a post belongs to. */
export interface CollectionMembership {
  /** Collection name (display). */
  name: string
  /** Collection slug (its page URL segment). */
  slug?: string
  /** Human path including groups, e.g. "Guide / Part 1". */
  path: string
  /** True for the collection marked primary in collections.yml. */
  primary?: boolean
}

export interface PostIndexEntry {
  /** Post id = URL slug and index key (was the object key in indexVersion 1). */
  id: string
  title?: string
  date?: string
  updatedAt?: string
  tags?: string[]
  status?: string
  summary?: string
  image?: string
  /** Editorial cover image (frontmatter `cover`): URL or site-relative path. */
  cover?: string
  font?: string
  author?: string | null
  authors?: string[]
  aiGenerated?: boolean
  type?: string
  /** Source language of the post, when declared. */
  lang?: string
  /** Content locales that have a real translation file. */
  translations?: string[]
  /** Translation locales whose `sourceHash` no longer matches the source body. */
  staleTranslations?: string[]
  /** Translated display titles keyed by content locale (real translation files). */
  translationTitles?: Record<string, string>
  /** Translated summaries keyed by content locale. */
  translationSummaries?: Record<string, string>
  /** Translated tags keyed by content locale. */
  translationTags?: Record<string, string[]>
  extensions?: {
    collections?: CollectionMembership[]
    [key: string]: unknown
  }
  [key: string]: unknown
}

export interface PostIndexFile {
  indexVersion: number
  posts: PostIndexEntry[]
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Normalise any known index shape to a list of entries.
 *
 * Accepts the versioned wrapper, a bare array (future-proofing), and the
 * legacy object keyed by id.
 */
export function normalizePostIndex(raw: unknown): PostIndexEntry[] {
  if (Array.isArray(raw)) {
    return raw
      .filter(isPlainObject)
      .map((entry) => ({ ...entry, id: String(entry.id ?? '') }))
      .filter((entry) => entry.id)
  }
  if (!isPlainObject(raw)) return []

  const record = raw as Record<string, unknown>
  if (Array.isArray(record.posts)) return normalizePostIndex(record.posts)

  const entries: PostIndexEntry[] = []
  for (const [id, value] of Object.entries(record)) {
    if (id === 'indexVersion' || id === 'posts') continue
    if (!isPlainObject(value)) continue
    entries.push({ ...(value as Record<string, unknown>), id })
  }
  return entries
}

/** Wrap entries in the versioned, array-shaped file format. */
export function buildPostIndexFile(entries: PostIndexEntry[]): PostIndexFile {
  return { indexVersion: POST_INDEX_VERSION, posts: entries }
}

/** Key entries by id (for slug lookups and legacy-style consumers). */
export function postIndexById(entries: PostIndexEntry[]): Record<string, PostIndexEntry> {
  const out: Record<string, PostIndexEntry> = {}
  for (const entry of entries) {
    if (entry?.id) out[entry.id] = entry
  }
  return out
}

/** Coerce a collections extension (array in v2, single object in v1) to memberships. */export function collectionMemberships(value: unknown): CollectionMembership[] {
  if (Array.isArray(value)) {
    return value.filter(isPlainObject) as unknown as CollectionMembership[]
  }
  return isPlainObject(value) ? [value as unknown as CollectionMembership] : []
}

/**
 * The collection a post should be presented under when only one fits:
 * the primary membership when there is one, otherwise the first.
 */
export function primaryCollection(
  entry: Pick<PostIndexEntry, 'extensions'> | null | undefined,
): CollectionMembership | undefined {
  const memberships = collectionMemberships(entry?.extensions?.collections)
  return memberships.find((membership) => membership.primary) ?? memberships[0]
}

/** Display fields a translation overrides in list/card/search contexts. */
export interface LocalizedPostFields {
  title?: string
  summary?: string
  tags?: string[]
}

/** Title/summary/tags for `locale` when a real translation provides them. */
export function localizedPostFields(
  entry: Pick<PostIndexEntry, 'translationTitles' | 'translationSummaries' | 'translationTags'> | null | undefined,
  locale: string | null | undefined,
): LocalizedPostFields {
  const key = String(locale ?? '').trim()
  if (!entry || !key) return {}
  const out: LocalizedPostFields = {}
  const title = entry.translationTitles?.[key]
  if (title) out.title = title
  const summary = entry.translationSummaries?.[key]
  if (summary) out.summary = summary
  const tags = entry.translationTags?.[key]
  if (Array.isArray(tags) && tags.length) out.tags = tags
  return out
}

/** Copy of an index entry with translated display fields applied. */
export function localizePostIndexEntry(entry: PostIndexEntry, locale: string | null | undefined): PostIndexEntry {
  const fields = localizedPostFields(entry, locale)
  if (Object.keys(fields).length === 0) return entry
  return { ...entry, ...fields }
}
