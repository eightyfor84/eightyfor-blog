/**
 * Chronicle Shared — Collection slugs
 *
 * A collection's page lives at `/<locale>/collection/<slug>/`. The slug comes
 * from `slug` in collections.yml when set, otherwise from the name; duplicates
 * get `-2`, `-3`, … in file order. The index page, the nested route
 * getStaticPaths and the in-page links all use this helper so they cannot
 * disagree about a collection's URL.
 */

export interface CollectionSlug {
  name: string
  slug: string
  collection: Record<string, unknown>
}

/** Lowercase ASCII/CJK slug; punctuation collapses to dashes. */
export function slugifyCollectionName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Accept `{ collections: [...] }` or a bare array. */
function collectionList(raw: unknown): Record<string, unknown>[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).collections)
      ? ((raw as Record<string, unknown>).collections as unknown[])
      : []
  return list.filter(
    (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object',
  )
}

/** Assign a unique page slug to every collection, preserving file order. */
export function assignCollectionSlugs(raw: unknown): CollectionSlug[] {
  const used = new Set<string>()
  return collectionList(raw).map((collection, index) => {
    const name = String(collection.name ?? '').trim() || `Collection ${index + 1}`
    const explicit = String(collection.slug ?? '').trim()
    const base = explicit || slugifyCollectionName(name) || `collection-${index + 1}`
    let slug = base
    let suffix = 2
    while (used.has(slug)) slug = `${base}-${suffix++}`
    used.add(slug)
    return { name, slug, collection }
  })
}
