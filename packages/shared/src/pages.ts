/**
 * Chronicle Shared — Pages (about / custom pages)
 *
 * `data/pages/` holds standalone pages. A page is either:
 *
 *   data/pages/<id>/index.md    article (Markdown)
 *   data/pages/<id>.md          article (Markdown, flat)
 *   data/pages/<id>/index.html  custom HTML
 *   data/pages/<id>.html        custom HTML (flat)
 *
 * `about` is the singleton page (`/about/`). Every other page is a custom page
 * (`/p/<id>/`). About/legal are route identities, not page types.
 *
 * Pages can be translated with sibling files (same convention as posts):
 *   data/pages/<id>/index.<locale>.md     folder shape
 *   data/pages/<id>.<locale>.md           flat shape
 * Missing translations fall back to the source page and are marked untranslated.
 */

export type PageType = 'article' | 'html'
export type PageVisibility = 'visible' | 'hidden'
export type PageKind = 'about' | 'legal' | 'page'

import { normalizePostLocale } from './translations.ts'

export interface PageMeta {
  id: string
  title: string
  /** Route family: about singleton, legal page, or generic /p/ page. */
  kind?: PageKind
  /** Rendering pipeline: article (Markdown) or a self-contained HTML page. */
  type: PageType
  /** Whether the page gets a route and appears in page pickers. */
  visibility: PageVisibility
  /** Show this page as a top-level header link. */
  nav?: boolean
  /** Header order; lower numbers come first. */
  navOrder?: number
  /** Icon id from the shared nav icon catalog (see src/navIcons.ts). */
  navIcon?: string
  updatedAt?: string
  summary?: string
  /** Content locale of the source file (when declared). */
  lang?: string
  /** Content locales that have a real translation file. */
  translations?: string[]
}

/** Ids are URL segments: lowercase, digits and dashes. */
export const PAGE_ID_RE = /^[a-z0-9][a-z0-9-]*$/

/** Why a page id is unusable, or null when it is fine. */
export function validatePageId(id: string): string | null {
  if (!id) return 'page id is empty'
  if (id.length > 80) return `page id "${id}" is longer than 80 characters`
  if (!PAGE_ID_RE.test(id)) {
    return `page id "${id}" must use lowercase letters, digits and dashes`
  }
  return null
}

/** About pages are visible by default; other pages start hidden. */
export function defaultPageVisibility(id: string): PageVisibility {
  return id === 'about' ? 'visible' : 'hidden'
}

/** Normalise a YAML date or ISO string to `YYYY-MM-DD`. */
export function normalizePageDate(value: unknown): string | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString().slice(0, 10)
  }
  const text = String(value ?? '').trim()
  if (!text) return undefined
  const date = new Date(text)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10)
}

function pageDate(
  id: string,
  field: string,
  value: unknown,
): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const normalized = normalizePageDate(value)
  if (!normalized) {
    throw new Error(`[chronicle] data/pages/${id}: ${field} is not a valid date`)
  }
  return normalized
}

/**
 * Build the normalised metadata of a page from its frontmatter.
 *
 * `sourceType` comes from the file extension (`.md` → article, `.html` → html).
 * Legacy page frontmatter (`status: published/draft`) is migrated on read.
 */
export function buildPageMeta(
  id: string,
  data: Record<string, unknown> = {},
  sourceType: PageType = 'article',
): PageMeta {
  const idError = validatePageId(id)
  if (idError) throw new Error(`[chronicle] data/pages: ${idError}`)

  const declaredType = data.type
  if (
    declaredType !== undefined &&
    declaredType !== null &&
    declaredType !== '' &&
    declaredType !== 'article' &&
    declaredType !== 'html'
  ) {
    throw new Error(`[chronicle] data/pages/${id}: type must be "article" or "html"`)
  }
  const type: PageType = sourceType === 'html' || declaredType === 'html' ? 'html' : 'article'

  const declaredVisibility = data.visibility
  if (
    declaredVisibility !== undefined &&
    declaredVisibility !== null &&
    declaredVisibility !== '' &&
    declaredVisibility !== 'visible' &&
    declaredVisibility !== 'hidden'
  ) {
    throw new Error(`[chronicle] data/pages/${id}: visibility must be "visible" or "hidden"`)
  }
  // Legacy `status: published/draft` is accepted during migration.
  const legacyStatus = data.status
  const visibility: PageVisibility =
    declaredVisibility === 'visible' || declaredVisibility === 'hidden'
      ? declaredVisibility
      : legacyStatus === 'published'
        ? 'visible'
        : legacyStatus === 'draft'
          ? 'hidden'
          : defaultPageVisibility(id)

  const updatedAt = pageDate(id, 'updatedAt', data.updatedAt ?? data.lastModified)
  const summary = data.summary ? String(data.summary) : undefined
  const nav = data.nav === true || data.nav === 'true'
  const navOrderRaw = Number(data.navOrder)
  const navOrder = Number.isFinite(navOrderRaw) ? navOrderRaw : undefined
  const navIcon = data.navIcon ? String(data.navIcon).trim() || undefined : undefined
  const lang = normalizePostLocale(data.lang) || undefined
  const declaredKind = data.kind
  const kind: PageKind | undefined =
    declaredKind === 'about' || declaredKind === 'legal' || declaredKind === 'page'
      ? declaredKind
      : undefined

  return {
    id,
    ...(kind ? { kind } : {}),
    type,
    visibility,
    ...(nav ? { nav: true } : {}),
    ...(navOrder !== undefined ? { navOrder } : {}),
    ...(navIcon ? { navIcon } : {}),
    title: String(data.title ?? '').trim() || (id === 'about' ? 'About' : id),
    ...(summary ? { summary } : {}),
    ...(updatedAt ? { updatedAt } : {}),
    ...(lang ? { lang } : {}),
  }
}
