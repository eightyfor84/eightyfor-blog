import { dataSource } from '../../data'
import { buildLocalizedPath } from '../../utils/routing/routeLocale'
import { buildRecentActivityItems } from '../../utils/site/recentActivity'
import { getRecentUpdates } from '../../utils/site/recentUpdates'
import { carouselFallbackImage, isCarouselRecentActivity, normalizeCarousel, pickCarouselDefaults, resolveCarouselImage, type CarouselOptions, type CarouselSlide } from './data'

function sanitizeDays(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback
}

function dateValue(value: unknown): number {
  const date = new Date(String(value || '')).getTime()
  return Number.isNaN(date) ? 0 : date
}

/** Text-only carousel shown when neither manual slides nor activity has anything to display. */
function placeholderSlide(settings: Record<string, any>, locale: string, t: (key: string) => string): CarouselSlide {
  const siteName = String(settings?.siteName ?? settings?.homepage?.siteName ?? '').trim() || 'Chronicle'
  const siteDescription = String(settings?.siteDescription ?? settings?.homepage?.siteDescription ?? '').trim() || 'A personal blog'
  return {
    image: '',
    alt: '',
    title: siteName,
    description: siteDescription,
    link: buildLocalizedPath(locale, '/blogs/'),
    cta: String(t('home.viewPosts')),
    openInNewTab: false,
    placeholder: true,
  }
}

/**
 * Resolve manual slides, or in recent mode reuse the exact activity-card
 * builder. Omitted images receive built-in artwork; an explicit no-image
 * value stays text-only. With nothing to show, emit one text placeholder.
 */
export async function resolveCarouselOptions(
  settings: Record<string, any>,
  locale: string,
  t: (key: string) => string,
  instanceConfig: unknown = settings?.carousel,
): Promise<CarouselOptions> {
  const defaults = pickCarouselDefaults(settings?.carousel)
  const instance = instanceConfig && typeof instanceConfig === 'object' && !Array.isArray(instanceConfig)
    ? instanceConfig
    : {}
  // config.yml owns only global defaults; each placement supplies the slides
  // and any overrides. Explicit instance values (including false/empty) win.
  const options = normalizeCarousel({ ...defaults, ...instance }, locale)
  if (options.source !== 'recent') {
    return options.slides.length ? options : { ...options, slides: [placeholderSlide(settings, locale, t)] }
  }

  try {
    const posts = (dataSource.getPublishedPosts(locale) as any[]).map((post) => ({
      ...post,
      content: undefined,
      compiledHtml: undefined,
    }))
    const recentPosts = [...posts]
      .sort((a, b) => dateValue(b?.date) - dateValue(a?.date))
      .slice(0, 5)
    const recentUpdates = await getRecentUpdates({
      posts,
      aggregateDays: sanitizeDays(settings?.recentUpdates?.aggregateDays, 7),
    })
    const activity = await buildRecentActivityItems({
      recentUpdates,
      recentPosts,
      posts,
      t,
      locale,
      dataSource,
      appChangelogUrl: 'https://github.com/vanvanhasnophi/chronicle/commits/main/',
      postUrl: (id) => buildLocalizedPath(locale, `/post/${encodeURIComponent(id)}`),
    })
    let fallbackIndex = 0
    const slides = activity.filter(isCarouselRecentActivity).map((item) => {
      const image = resolveCarouselImage(item.image)
      const fallbackImage = !image && item.image !== null
      return {
        image: image || (fallbackImage ? carouselFallbackImage(fallbackIndex++) : ''),
        alt: item.title,
        title: item.title,
        description: item.label || '',
        link: item.href || '',
        cta: item.href ? t('carousel.viewUpdate') : '',
        openInNewTab: item.external === true,
        ...(fallbackImage ? { fallbackImage: true } : {}),
      }
    })
    return { ...options, slides: slides.length ? slides : [placeholderSlide(settings, locale, t)] }
  } catch {
    return { ...options, slides: [placeholderSlide(settings, locale, t)] }
  }
}
