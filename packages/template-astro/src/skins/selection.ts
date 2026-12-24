/**
 * Build-time skin selection shared by the Astro/Vite alias resolver and
 * Layout. A third-party skin is an installed `skins/<name>/manifest.*`
 * package; its directory wins over Aurora. When several extra skins are
 * present the first one alphabetically wins, matching Layout's historical
 * discovery behaviour.
 */
export const DEFAULT_SKIN = 'aurora'

export function pickSkinName(names: string[]): string {
  const extra = [...new Set(names)]
    .filter((name) => !!name && name !== DEFAULT_SKIN)
    .sort()
  return extra[0] || DEFAULT_SKIN
}
