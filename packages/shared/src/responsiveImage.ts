/**
 * Chronicle responsive image plan (pure, shared by the Astro template and the CMS).
 *
 * Widths are chosen from the fixed four-tier ladder and are always tied to a
 * placement role. `sizes` only tells the browser which existing candidate to
 * download; it never decides what gets encoded.
 *
 * - avatar / thumbnail / card / inline / carousel / default: exactly one tier
 * - cover / hero / fullscreen: exactly one of 720w or 1440w, chosen by the
 *   source's intrinsic width (>=1440 → 1440w, >=720 → 720w, below → none)
 * - nothing ever exceeds the intrinsic width (no upscaling)
 */

export const RESPONSIVE_WIDTHS = [160, 360, 720, 1440] as const
export type ResponsiveWidth = (typeof RESPONSIVE_WIDTHS)[number]
export type ResponsiveFormat = 'avif' | 'webp'
export type ResponsiveUsage =
  | 'default'
  | 'inline'
  | 'avatar'
  | 'thumbnail'
  | 'card'
  | 'carousel'
  | 'cover'
  | 'hero'
  | 'fullscreen'

/**
 * Requested tiers per role. Fullscreen roles list their two legal choices;
 * `responsiveWidthsForIntrinsic` narrows them to exactly one using the source
 * width, never to both.
 */
export const RESPONSIVE_USAGE_WIDTHS: Record<ResponsiveUsage, readonly number[]> = {
  default: [720],
  inline: [720],
  avatar: [160],
  thumbnail: [360],
  card: [360],
  carousel: [720],
  cover: [720, 1440],
  hero: [720, 1440],
  fullscreen: [720, 1440],
}

export function isFullscreenUsage(usage: ResponsiveUsage | undefined): boolean {
  return usage === 'cover' || usage === 'hero' || usage === 'fullscreen'
}

export function responsiveUsageTiers(usage: ResponsiveUsage | undefined): readonly number[] {
  return RESPONSIVE_USAGE_WIDTHS[usage || 'default'] || RESPONSIVE_USAGE_WIDTHS.default
}

/** Smallest ladder tier at or above the requested display width (capped at the ladder top). */
export function tierForRequestedWidth(width: number): number | undefined {
  if (!Number.isFinite(width) || width <= 0) return undefined
  return RESPONSIVE_WIDTHS.find((candidate) => candidate >= width) || RESPONSIVE_WIDTHS[RESPONSIVE_WIDTHS.length - 1]
}

function largestTierAtOrBelow(width: number): number | undefined {
  for (let i = RESPONSIVE_WIDTHS.length - 1; i >= 0; i -= 1) {
    if (RESPONSIVE_WIDTHS[i] <= width) return RESPONSIVE_WIDTHS[i]
  }
  return undefined
}

/**
 * The widths a source actually needs for one placement.
 *
 * @param usage placement role (default: `inline` 720w)
 * @param intrinsicWidth source width in px; when unknown no responsive variant is safe
 * @param requestedWidth explicit pixel display width (Markdown `=W` / `=xH` hints);
 *                       percentage hints must not be passed here
 */
export function responsiveWidthsForIntrinsic(
  usage: ResponsiveUsage | undefined,
  intrinsicWidth: number | null | undefined,
  requestedWidth?: number | null,
): number[] {
  const sourceWidth = Number(intrinsicWidth)
  if (!Number.isFinite(sourceWidth) || sourceWidth <= 0) return []

  if (requestedWidth != null && Number.isFinite(Number(requestedWidth)) && Number(requestedWidth) > 0) {
    const requestedTier = tierForRequestedWidth(Number(requestedWidth))
    if (requestedTier && requestedTier <= sourceWidth) return [requestedTier]
    // The requested tier would upscale this source: use the largest legal tier
    // below it instead, or no variant at all when the source is below 160px.
    const fallback = largestTierAtOrBelow(sourceWidth)
    return fallback ? [fallback] : []
  }

  if (isFullscreenUsage(usage)) {
    if (sourceWidth >= 1440) return [1440]
    if (sourceWidth >= 720) return [720]
    return []
  }

  const tier = responsiveUsageTiers(usage)[0]
  return tier && tier <= sourceWidth ? [tier] : []
}

const RASTER_RE = /\.(jpe?g|png)(\?.*)?$/i

/** True when width variants exist for this URL (jpg/jpeg/png, not GIF/SVG). */
export function isResponsiveRaster(src: unknown): boolean {
  return RASTER_RE.test(String(src ?? ''))
}

/** URL of a width variant, preserving any query string. */
export function responsiveVariant(
  src: string,
  width: number,
  format: ResponsiveFormat,
): string {
  return src.replace(RASTER_RE, (_match, _ext, query) => `-${width}w.${format}${query ?? ''}`)
}

/** `srcset` value for one format. Only the given (already requested) widths are listed. */
export function responsiveSrcset(
  src: string,
  format: ResponsiveFormat,
  widths: readonly number[] = RESPONSIVE_USAGE_WIDTHS.default,
): string {
  if (!isResponsiveRaster(src)) return ''
  return [...new Set(widths)]
    .filter((width) => (RESPONSIVE_WIDTHS as readonly number[]).includes(width))
    .sort((a, b) => a - b)
    .map((width) => `${responsiveVariant(src, width, format)} ${width}w`)
    .join(', ')
}

/** Sensible default `sizes` for article images / sized components. */
export function defaultSizes(width?: unknown): string {
  const numeric = Number(width)
  if (Number.isFinite(numeric) && numeric > 0) return `${numeric}px`
  return '(max-width: 720px) 100vw, 720px'
}

/** CSS `image-set()` value advertising the compressed candidates in preference order. */
export function responsiveImageSet(src: string, widths: readonly number[]): string {
  if (!isResponsiveRaster(src) || widths.length === 0) return ''
  const width = widths[widths.length - 1]
  return `image-set(url("${responsiveVariant(src, width, 'avif')}") type("image/avif"), url("${responsiveVariant(src, width, 'webp')}") type("image/webp"))`
}
