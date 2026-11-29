/**
 * Chronicle Shared — Post Translations
 *
 * A post can be translated into the site's other content locales with sibling
 * files (no separate directories):
 *
 *   posts/<id>/index.md          source (folder shape)
 *   posts/<id>/index.en.md       English translation
 *   posts/<id>/index.zh-CN.md    Chinese translation
 *
 *   posts/<id>.md                source (flat shape)
 *   posts/<id>.en.md             English translation
 *   posts/<id>.zh-CN.md          Chinese translation
 *
 * The source file declares `lang:` when it should be identified; missing
 * translations fall back to the source file and are marked as untranslated by
 * the renderer. `sourceHash` on a translation records the hash of the source
 * body it was produced from — a mismatch means the translation is stale.
 */

/** Content locales a post can be translated into. */
export const POST_LOCALES = ['en', 'zh-CN'] as const
export type PostLocale = (typeof POST_LOCALES)[number]

/** Map a locale-ish value (`en`, `en-US`, `zh`, `zh-CN`, `zh-Hans`) to a post locale. */
export function normalizePostLocale(value: unknown): PostLocale | null {
  const raw = String(value ?? '').trim().toLowerCase()
  if (!raw) return null
  if (raw === 'en' || raw.startsWith('en-') || raw.startsWith('en_')) return 'en'
  if (raw === 'zh' || raw.startsWith('zh-') || raw.startsWith('zh_')) return 'zh-CN'
  return null
}

/** File name of `id`'s translation in `locale`, for the post's shape. */
export function translationFilename(
  shape: 'folder' | 'flat',
  id: string,
  locale: PostLocale,
): string {
  return shape === 'folder' ? `index.${locale}.md` : `${id}.${locale}.md`
}

/** Parse a candidate file name as a translation of `id`; null when it is not one. */
export function parseTranslationFilename(
  filename: string,
  shape: 'folder' | 'flat',
  id: string,
): PostLocale | null {
  const prefix = shape === 'folder' ? 'index.' : `${id}.`
  if (!filename.startsWith(prefix) || !filename.endsWith('.md')) return null
  return normalizePostLocale(filename.slice(prefix.length, -3))
}

/** Strip a leading BOM and a `---` frontmatter block. */
export function stripPostFrontmatter(raw: string): string {
  const text = raw.startsWith('\uFEFF') ? raw.slice(1) : raw
  const match = text.match(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/)
  return match ? text.slice(match[0].length) : text
}

/**
 * Stable fingerprint of a post body for stale-translation detection.
 *
 * FNV-1a (32 bit, hex): deterministic across Node and the browser, no
 * dependency. Frontmatter is ignored and line endings are normalised, so
 * reformatting the metadata does not mark translations stale.
 */
export function hashTranslationSource(raw: string): string {
  const body = stripPostFrontmatter(raw).replace(/\r\n/g, '\n').trim()
  let hash = 0x811c9dc5
  for (let i = 0; i < body.length; i += 1) {
    hash ^= body.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}
