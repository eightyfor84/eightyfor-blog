export type CoverDeckSource = 'theme' | 'custom' | 'plugin'

export interface CoverDeckChoice {
  source: CoverDeckSource
  providerId?: string
}

/**
 * Resolve the single homepage cover provider.
 *
 * `auto` (and an unavailable selected provider) keeps the old fallback chain:
 * data/homepage-cover.html when present, otherwise the theme default.
 * Providers are only used when explicitly selected and available.
 */
export function resolveCoverDeckSource(
  requested: unknown,
  options: {
    hasCustomHtml: boolean
    providerIds?: readonly string[]
    pluginHasContent?: (id: string) => boolean
  },
): CoverDeckChoice {
  const fallback = (): CoverDeckChoice => options.hasCustomHtml ? { source: 'custom' } : { source: 'theme' }
  const value = typeof requested === 'string' ? requested.trim() : 'auto'
  if (value === 'theme') return { source: 'theme' }
  if (value === 'custom-html') return options.hasCustomHtml ? { source: 'custom' } : { source: 'theme' }
  if (value.startsWith('plugin:')) {
    const providerId = value.slice('plugin:'.length)
    const available = Boolean(providerId) && (options.providerIds ?? []).includes(providerId)
      && (!options.pluginHasContent || options.pluginHasContent(providerId))
    if (available) return { source: 'plugin', providerId }
  }
  return fallback()
}
