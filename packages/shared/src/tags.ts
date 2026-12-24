/**
 * Chronicle Shared — Tag Metadata (`data/tags.yml`)
 *
 * Tags stay free-form on posts; `tags.yml` adds optional metadata and alias
 * mapping:
 *
 *     tags:
 *       - name: Astro
 *         description: Static site framework
 *         aliases: [astrojs, astro.js]
 *
 * A resolver maps every tag (canonical name or alias, case-insensitive) to one
 * canonical name, so `astrojs` and `Astro` merge in search, filters and
 * related-posts scoring. Tags have no pages and never enter the sitemap.
 */

export interface TagMeta {
  /** Canonical display name. */
  name: string
  /** Optional URL-ish id (reserved for future tag views; no page today). */
  slug?: string
  description?: string
  /** Alternative spellings that resolve to this tag. */
  aliases?: string[]
  /**
   * Localized display names, derived from locale-qualified aliases:
   *
   *     aliases:
   *       - astrojs
   *       - locale: zh-CN
   *         name: Astro 框架
   */
  localizedNames?: Record<string, string>
  /** Locale-specific aliases that also resolve to this canonical tag. */
  localizedAliases?: Record<string, string[]>
}

/** Normalise a tag locale (`zh`, `zh-CN`, `en`) to the content-locale form. */
function tagLocale(value: unknown): string {
  const raw = String(value ?? '').trim().toLowerCase()
  if (!raw) return ''
  if (raw === 'en' || raw.startsWith('en-')) return 'en'
  if (raw === 'zh' || raw.startsWith('zh-')) return 'zh-CN'
  return String(value ?? '').trim()
}

/** Localized display name for a tag, when the metadata provides one. */
export function localizedTagName(meta: TagMeta | undefined, locale: string | null | undefined): string {
  if (!meta) return ''
  const key = tagLocale(locale)
  if (!key) return meta.name
  // `kind: display` aliases are explicit display names; a localized alias
  // without a dedicated display name is also the best human-readable label
  // for that locale (it stays searchable as an alias either way).
  return meta.localizedNames?.[key] || meta.localizedAliases?.[key]?.[0] || meta.name
}

/** The legacy magic tag that used to mean "featured". */
const LEGACY_FEATURED_TAGS = new Set(['featured', '精选'])

/** True for the pre-4.0 magic tag (`featured` / `精选`). */
export function isLegacyFeaturedTag(tag: unknown): boolean {
  return LEGACY_FEATURED_TAGS.has(String(tag ?? '').trim().toLowerCase())
}

/** Remove the legacy featured magic tag, keeping every other tag. */
export function stripLegacyFeaturedTag(tags: unknown): string[] {
  if (!Array.isArray(tags)) return []
  return tags.map((tag) => String(tag).trim()).filter((tag) => tag && !isLegacyFeaturedTag(tag))
}

function plain(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Parse `tags.yml` (either `{ tags: [...] }` or a bare array). */
export function normalizeTagMetadata(raw: unknown): TagMeta[] {
  const list = Array.isArray(raw)
    ? raw
    : plain(raw) && Array.isArray(raw.tags)
      ? raw.tags
      : []
  const metas: TagMeta[] = []
  for (const entry of list) {
    if (!plain(entry)) continue
    const name = String(entry.name ?? '').trim()
    if (!name) continue
    const aliases: string[] = []
    const localizedNames: Record<string, string> = {}
    const localizedAliases: Record<string, string[]> = {}
    if (entry.localizedAliases && plain(entry.localizedAliases)) {
      for (const [locale, values] of Object.entries(entry.localizedAliases)) {
        if (!Array.isArray(values)) continue
        const key = tagLocale(locale)
        const list = values.map(value => String(value).trim()).filter(Boolean)
        if (key && list.length) localizedAliases[key] = list
      }
    }
    if (Array.isArray(entry.aliases)) {
      for (const alias of entry.aliases) {
        if (typeof alias === 'string') {
          const text = alias.trim()
          if (text) aliases.push(text)
          continue
        }
        if (plain(alias)) {
          const text = String(alias.name ?? alias.text ?? '').trim()
          if (!text) continue
          aliases.push(text)
          const locale = tagLocale(alias.locale)
          if (!locale) continue
          if (alias.kind !== 'alias') {
            if (!localizedNames[locale]) localizedNames[locale] = text
          } else {
            if (!localizedAliases[locale]) localizedAliases[locale] = []
            if (!localizedAliases[locale].includes(text)) localizedAliases[locale].push(text)
          }
        }
      }
    }
    metas.push({
      name,
      ...(entry.slug ? { slug: String(entry.slug) } : {}),
      ...(entry.description ? { description: String(entry.description) } : {}),
      ...(aliases.length > 0 ? { aliases } : {}),
      ...(Object.keys(localizedNames).length > 0 ? { localizedNames } : {}),
      ...(Object.keys(localizedAliases).length > 0 ? { localizedAliases } : {}),
    })
  }
  return metas
}

export interface TagResolver {
  /** Metadata in file order. */
  tags: TagMeta[]
  /** Canonical display name for a tag or alias (falls back to the input). */
  canonical(name: unknown): string
  /** Metadata for a tag or alias. */
  meta(name: unknown): TagMeta | undefined
  /** Display name for the active locale (falls back to the canonical name/input). */
  displayName(name: unknown, locale?: string | null): string
  /** Canonicalise a tag list: aliases merged, empty entries dropped. */
  canonicalize(tags: unknown): string[]
}

/**
 * Build a case-insensitive resolver over the metadata. The first definition of
 * a name or alias wins; later duplicates are ignored.
 */
export function createTagResolver(metas: TagMeta[]): TagResolver {
  const lookup = new Map<string, TagMeta>()
  const tags: TagMeta[] = []
  for (const meta of metas) {
    const key = meta.name.toLowerCase()
    if (lookup.has(key)) continue
    lookup.set(key, meta)
    tags.push(meta)
    for (const alias of meta.aliases ?? []) {
      const aliasKey = alias.toLowerCase()
      if (!lookup.has(aliasKey)) lookup.set(aliasKey, meta)
    }
    for (const aliases of Object.values(meta.localizedAliases ?? {})) {
      for (const alias of aliases) {
        const aliasKey = alias.toLowerCase()
        if (!lookup.has(aliasKey)) lookup.set(aliasKey, meta)
      }
    }
  }

  const meta = (name: unknown): TagMeta | undefined => {
    const key = String(name ?? '').trim().toLowerCase()
    return key ? lookup.get(key) : undefined
  }

  const canonical = (name: unknown): string => {
    const trimmed = String(name ?? '').trim()
    if (!trimmed) return ''
    return meta(trimmed)?.name ?? trimmed
  }

  const canonicalize = (values: unknown): string[] => {
    if (!Array.isArray(values)) return []
    const seen = new Set<string>()
    const out: string[] = []
    for (const value of values) {
      const name = canonical(value)
      if (!name) continue
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(name)
    }
    return out
  }

  const displayName = (name: unknown, locale?: string | null): string => {
    const trimmed = String(name ?? '').trim()
    if (!trimmed) return ''
    const found = meta(trimmed)
    return found ? localizedTagName(found, locale || '') : trimmed
  }

  return { tags, canonical, meta, displayName, canonicalize }
}
