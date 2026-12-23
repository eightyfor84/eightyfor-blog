/**
 * Responsive image helpers.
 *
 * The build writes width variants next to the compressed format siblings:
 *
 *   photo.jpg            original
 *   photo.webp           full-size WebP
 *   photo.avif           full-size AVIF
 *   photo-360w.webp      width variant (also .avif)
 *   photo-480w.webp
 *   photo-960w.webp
 *   photo-1440w.webp
 *
 * Variants are produced for jpg/jpeg/png sources (not GIF: animation, not SVG:
 * vector). Widths are always emitted, so markup can list them without knowing
 * the file's intrinsic width.
 */

export const RESPONSIVE_WIDTHS = [360, 480, 960, 1440] as const
export type ResponsiveFormat = 'avif' | 'webp'

const RASTER_RE = /\.(jpe?g|png)(\?.*)?$/i

/** True when width variants exist for this URL. */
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

/** `srcset` value for one format (`<url> 360w, 480w, 960w, 1440w`). */
export function responsiveSrcset(src: string, format: ResponsiveFormat): string {
  if (!isResponsiveRaster(src)) return ''
  return RESPONSIVE_WIDTHS.map((width) => `${responsiveVariant(src, width, format)} ${width}w`).join(', ')
}

/** Sensible default `sizes` for article images / sized components. */
export function defaultSizes(width?: unknown): string {
  const numeric = Number(width)
  if (Number.isFinite(numeric) && numeric > 0) return `${numeric}px`
  return '(max-width: 720px) 100vw, 720px'
}
