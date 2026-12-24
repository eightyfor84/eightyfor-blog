/**
 * Source-aware responsive width selection for template SSR/build components.
 *
 * Kept separate from the pure ladder helpers so those can be imported by Node
 * tests and the CMS without pulling in the filesystem dimension reader.
 */

import { getLocalImageSize } from './imageSize.ts'
import {
  isResponsiveRaster,
  responsiveWidthsForIntrinsic,
  type ResponsiveUsage,
} from '../../../../shared/src/responsiveImage.ts'

/** Intrinsic width of a local jpg/jpeg/png source, when it can be resolved. */
export function responsiveIntrinsicWidth(src: string): number | undefined {
  if (/^(?:https?:)?\/\//i.test(src)) return undefined
  return getLocalImageSize(String(src || ''))?.width || undefined
}

/**
 * Widths actually needed by one placement of a local source. Unknown local
 * widths yield no width variants on purpose: referencing a variant the build
 * cannot safely generate (or would have to upscale) is worse than the original.
 */
export function responsiveWidthsForSource(
  src: string,
  usage: ResponsiveUsage = 'default',
  options: { requestedWidth?: number | null } = {},
): number[] {
  if (!isResponsiveRaster(src)) return []
  const intrinsic = responsiveIntrinsicWidth(src)
  if (!intrinsic) return []
  return responsiveWidthsForIntrinsic(usage, intrinsic, options.requestedWidth)
}
