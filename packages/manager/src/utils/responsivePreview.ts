/**
 * CMS live-preview helpers for responsive media.
 *
 * Background Studio and the settings card preview must request the same
 * compressed candidates the public site will use — not the original upload.
 * Intrinsic dimensions are fetched once from the Vite dev middleware
 * (`/api/image-meta`), then the shared tier planner decides the single legal
 * width. The middleware synthesizes `-<w>w.(avif|webp)` on demand with the same
 * no-upscale guard as the Astro build/dev pipeline.
 */
import { reactive } from 'vue'
import {
  isResponsiveRaster,
  responsiveSrcset,
  responsiveVariant,
  responsiveWidthsForIntrinsic,
  type ResponsiveFormat,
  type ResponsiveUsage,
} from '@chronicle/shared/src/responsiveImage'

type ImageMeta = { width: number; height: number }

export const previewImageMeta = reactive<Record<string, ImageMeta | null>>({})
const pendingMeta = new Map<string, Promise<ImageMeta | null>>()

/** Normalize the protocols/URLs the CMS stores in layer data for browser preview. */
export function normalizePreviewMediaUrl(src: unknown): string {
  const value = String(src ?? '').trim()
  if (!value) return ''
  if (value.startsWith('asset://')) return `/data/assets/${value.slice(8)}`
  if (/^(?:https?:|data:|blob:)/i.test(value) || value.startsWith('/')) return value
  return `/${value}`
}

function isLocalPreviewCandidate(url: string): boolean {
  return Boolean(url) && !/^(?:https?:|data:|blob:)/i.test(url) && isResponsiveRaster(url)
}

/** Fetch intrinsic dimensions for a local responsive-capable preview image once. */
export function primePreviewImageMeta(src: unknown): Promise<ImageMeta | null> | null {
  const url = normalizePreviewMediaUrl(src)
  if (!isLocalPreviewCandidate(url)) return null
  if (Object.prototype.hasOwnProperty.call(previewImageMeta, url)) return Promise.resolve(previewImageMeta[url])
  const existing = pendingMeta.get(url)
  if (existing) return existing
  const pending = fetch(`/api/image-meta?src=${encodeURIComponent(url)}`)
    .then(async (response) => {
      if (!response.ok) return null
      const data = await response.json()
      return data && Number(data.width) > 0 ? { width: Number(data.width), height: Number(data.height) || 0 } : null
    })
    .catch(() => null)
    .then((meta) => {
      previewImageMeta[url] = meta
      pendingMeta.delete(url)
      return meta
    })
  pendingMeta.set(url, pending)
  return pending
}

/** True while the local image's intrinsic width is still being resolved. */
export function previewMediaPending(src: unknown): boolean {
  const url = normalizePreviewMediaUrl(src)
  if (!isLocalPreviewCandidate(url)) return false
  return !Object.prototype.hasOwnProperty.call(previewImageMeta, url)
}

export function previewMediaWidths(src: unknown, usage: ResponsiveUsage = 'hero'): number[] {
  const url = normalizePreviewMediaUrl(src)
  if (!isLocalPreviewCandidate(url)) return []
  const meta = previewImageMeta[url]
  if (!meta) return []
  return responsiveWidthsForIntrinsic(usage, meta.width)
}

export function previewMediaSrcset(src: unknown, format: ResponsiveFormat, usage: ResponsiveUsage = 'hero'): string {
  const url = normalizePreviewMediaUrl(src)
  return responsiveSrcset(url, format, previewMediaWidths(url, usage))
}

/**
 * `image-set()` value for CSS-painted (tile/custom) layers. With no legal tier
 * the original URL is the only choice (the site does the same); otherwise only
 * the selected compressed AVIF/WebP candidates are offered.
 */
export function previewCssImage(src: unknown, usage: ResponsiveUsage = 'hero'): string {
  const url = normalizePreviewMediaUrl(src)
  if (!url) return 'none'
  const widths = previewMediaWidths(url, usage)
  if (!widths.length) return `url("${escapeCssUrl(url)}")`
  const width = widths[0]
  const avif = responsiveVariant(url, width, 'avif')
  const webp = responsiveVariant(url, width, 'webp')
  return `image-set(url("${escapeCssUrl(avif)}") type("image/avif"), url("${escapeCssUrl(webp)}") type("image/webp"))`
}

function escapeCssUrl(value: string): string {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}
