/**
 * Build-time ui-runtime selection shared by the Astro/Vite alias resolver and
 * Layout. A third-party ui-runtime is an installed `ui-runtime/<name>/manifest.*`
 * package; its directory wins over Aurora. When several extra ui-runtimes are
 * present the first one alphabetically wins, matching Layout's historical
 * discovery behaviour.
 */
export const DEFAULT_UI_RUNTIME = 'aurora'

export function pickUiRuntimeName(names: string[]): string {
  const extra = [...new Set(names)]
    .filter((name) => !!name && name !== DEFAULT_UI_RUNTIME)
    .sort()
  return extra[0] || DEFAULT_UI_RUNTIME
}
