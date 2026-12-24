/**
 * Build-time theme selection shared by the Astro/Vite alias resolver and
 * Layout. A third-party theme is an installed `themes/<name>/manifest.*`
 * package; its directory wins over Aurora. When several extra themes are
 * present the first one alphabetically wins, matching Layout's historical
 * discovery behaviour.
 */
export const DEFAULT_THEME = 'aurora'

export function pickThemeName(names: string[]): string {
  const extra = [...new Set(names)]
    .filter((name) => !!name && name !== DEFAULT_THEME)
    .sort()
  return extra[0] || DEFAULT_THEME
}
