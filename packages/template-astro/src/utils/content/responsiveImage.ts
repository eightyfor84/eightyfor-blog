/**
 * Responsive image helpers for the Astro template.
 *
 * The pure ladder/mapping logic lives in `@chronicle/shared/src/responsiveImage`
 * so template components, the build pipeline and the CMS preview use one
 * source of truth. This module re-exports it for template callers/tests.
 *
 * The build writes only the width variants the finished HTML/CSS requests:
 *
 *   photo.jpg            original
 *   photo.webp           full-size WebP (legacy fallback only)
 *   photo.avif           full-size AVIF (legacy fallback only)
 *   photo-160w.webp      avatar tier
 *   photo-360w.webp      thumbnail / card tier
 *   photo-720w.webp      inline / carousel / smaller fullscreen tier
 *   photo-1440w.webp     large fullscreen tier
 *
 * Only jpg/jpeg/png sources get width variants (GIF keeps its animation, SVG is
 * vector), and no tier ever exceeds the source's intrinsic width.
 */

export {
  RESPONSIVE_WIDTHS,
  RESPONSIVE_USAGE_WIDTHS,
  defaultSizes,
  isFullscreenUsage,
  isResponsiveRaster,
  responsiveImageSet,
  responsiveSrcset,
  responsiveUsageTiers,
  responsiveVariant,
  responsiveWidthsForIntrinsic,
  tierForRequestedWidth,
  type ResponsiveFormat,
  type ResponsiveUsage,
} from '../../../../shared/src/responsiveImage.ts'
