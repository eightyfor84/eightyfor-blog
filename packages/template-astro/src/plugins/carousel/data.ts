export interface CarouselSlide {
  image: string
  alt: string
  title: string
  description: string
  link: string
  cta: string
  openInNewTab: boolean
  /** A built-in cover composition was supplied because `image` was omitted. */
  fallbackImage?: boolean
  /** No content existed, so this is the site-title/subtitle placeholder. */
  placeholder?: boolean
}

export interface CarouselOptions {
  source: 'slides' | 'recent'
  autoplay: boolean
  interval: number
  loop: boolean
  pauseOnHover: boolean
  transition: 'slide' | 'fade' | 'instant'
  parallax: number
  showArrows: boolean
  showDots: boolean
  showProgress: boolean
  imageFit: 'cover' | 'contain'
  slides: CarouselSlide[]
}

/** Behavior fields a plugin-wide config may default. Content never belongs here. */
export const CAROUSEL_DEFAULT_KEYS = [
  'source',
  'autoplay',
  'interval',
  'loop',
  'pauseOnHover',
  'transition',
  'parallax',
  'showArrows',
  'showDots',
  'showProgress',
  'imageFit',
] as const

/** Read only behavior defaults; strip enabled/slides and any unknown config. */
export function pickCarouselDefaults(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const source = raw as Record<string, unknown>
  return Object.fromEntries(
    CAROUSEL_DEFAULT_KEYS
      .filter((key) => source[key] !== undefined)
      .map((key) => [key, source[key]]),
  )
}

/** Built-in artwork for slides/activity entries that omit their image. */
export const CAROUSEL_FALLBACK_IMAGES = [
  '/carousel/aurora-night.webp',
  '/carousel/ember-dawn.webp',
  '/carousel/violet-tide.webp',
] as const

export function carouselFallbackImage(index: number): string {
  return CAROUSEL_FALLBACK_IMAGES[Math.abs(index) % CAROUSEL_FALLBACK_IMAGES.length]
}

/** App-version notices belong to the Activity card, not the carousel feed. */
export function isCarouselRecentActivity(item: { tone?: unknown }): boolean {
  return item.tone !== 'app'
}

/** Resolve shared-asset and root-relative image references for the carousel. */
export function resolveCarouselImage(value: unknown): string {
  const src = TEXT(value)
  if (!src) return ''
  if (/^(?:https?:)?\/\//i.test(src) || /^data:/i.test(src)) return src
  if (src.startsWith('asset://')) return '/assets/' + encodeURI(src.slice(8))
  if (src.startsWith('/data/assets/')) return '/assets/' + encodeURI(src.slice('/data/assets/'.length))
  if (src.startsWith('/')) return src
  return '/assets/' + encodeURI(src)
}

const TEXT = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** Locale-specific slide text. Empty/missing fields fall back to the base slide. */
function localizedSlideText(slide: Record<string, any>, field: string, locale?: string): string {
  const base = TEXT(slide[field])
  const map = slide.i18n
  if (!locale || !map || typeof map !== 'object' || Array.isArray(map)) return base
  const wanted = String(locale).trim().replace(/_/g, '-').toLowerCase()
  if (!wanted) return base
  const entries = Object.entries(map).filter(([, value]) => value && typeof value === 'object' && !Array.isArray(value))
  const exact = entries.find(([key]) => String(key).trim().replace(/_/g, '-').toLowerCase() === wanted)
  const primary = wanted.split('-')[0]
  const matched = exact || entries.find(([key]) => String(key).trim().replace(/_/g, '-').toLowerCase() === primary)
  return TEXT((matched?.[1] as Record<string, any>)?.[field]) || base
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Normalize the merged carousel plugin config + content into a render model. */
export function normalizeCarousel(raw: unknown, locale?: string): CarouselOptions {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw as Record<string, any>
    : {}
  const rawSlides = Array.isArray(source.slides) ? source.slides : []
  const slides: CarouselSlide[] = []
  let fallbackIndex = 0
  for (const item of rawSlides) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const slide = item as Record<string, any>
    // An omitted image gets preset artwork. A present-but-empty image is an
    // explicit opt-out: keep the slide image-less instead of filling it in.
    const hasImageField = Object.prototype.hasOwnProperty.call(slide, 'image')
    const rawImage = slide.image
    const explicitNoImage = hasImageField && (rawImage === null || rawImage === false || (typeof rawImage === 'string' && rawImage.trim() === ''))
    const providedImage = explicitNoImage ? '' : TEXT(rawImage)
    const fallbackImage = !explicitNoImage && !providedImage
    const image = explicitNoImage ? '' : providedImage || carouselFallbackImage(fallbackIndex++)
    const title = localizedSlideText(slide, 'title', locale)
    const description = localizedSlideText(slide, 'description', locale)
    const link = TEXT(slide.link)
    const cta = localizedSlideText(slide, 'cta', locale)
    if (!image && !title && !description && !link && !cta) continue
    slides.push({
      image,
      alt: localizedSlideText(slide, 'alt', locale),
      title,
      description,
      link: /^\s*(?:javascript|data|vbscript):/i.test(link) ? '' : link,
      cta,
      openInNewTab: slide.openInNewTab === true,
      ...(fallbackImage ? { fallbackImage: true } : {}),
    })
  }
  const interval = Number(source.interval)
  const parallax = Number(source.parallax)
  return {
    source: source.source === 'recent' ? 'recent' : 'slides',
    autoplay: bool(source.autoplay, true),
    interval: Number.isFinite(interval) ? Math.max(2000, Math.min(30000, Math.round(interval))) : 5000,
    loop: bool(source.loop, true),
    pauseOnHover: bool(source.pauseOnHover, true),
    transition: source.transition === 'fade' || source.transition === 'instant' ? source.transition : 'slide',
    parallax: Number.isFinite(parallax) ? Math.max(0, Math.min(200, Math.round(parallax))) : 0,
    showArrows: bool(source.showArrows, true),
    showDots: bool(source.showDots, true),
    showProgress: bool(source.showProgress, true),
    imageFit: source.imageFit === 'contain' ? 'contain' : 'cover',
    slides,
  }
}
