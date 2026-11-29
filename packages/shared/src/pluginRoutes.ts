/**
 * Chronicle Shared — Plugin route claims
 *
 * Plugin pages are served by the core shells `/<lang>/<route>/` (and
 * `/<lang>/<route>/<slug>/` for nested pages). Two plugins must never claim the
 * same route, and a plugin must never shadow a core route — the registry calls
 * `claimPluginRoute()` while registering and fails the build instead of
 * silently letting the last registration win.
 */

/** Core routes a plugin route must not shadow. */
export const RESERVED_PLUGIN_ROUTES: ReadonlySet<string> = new Set([
  'about',
  'blogs',
  'legal',
  'post',
  '404',
  'rss.xml',
  'sitemap.xml',
  'robots.txt',
])

const ROUTE_RE = /^[a-z0-9][a-z0-9-]*$/

/**
 * Validate a route segment and reserve it for `pluginId`.
 *
 * @param route single URL segment (`collection`, `search`, …)
 * @param pluginId plugin that owns the page
 * @param claimed map of already claimed routes → plugin ids (mutated on success)
 * @throws when the route is invalid, reserved, or already claimed
 */
export function claimPluginRoute(
  route: string,
  pluginId: string,
  claimed: Map<string, string>,
): void {
  const segment = String(route ?? '').trim()
  if (RESERVED_PLUGIN_ROUTES.has(segment)) {
    throw new Error(
      `[plugins] ${pluginId} declares the page route "${segment}", which is a core route. ` +
      'Core routes cannot be overridden by plugins.',
    )
  }
  if (!ROUTE_RE.test(segment)) {
    throw new Error(
      `[plugins] ${pluginId} declares an invalid page route "${route}" — ` +
      'routes are a single lowercase segment (letters, digits, dashes).',
    )
  }
  const owner = claimed.get(segment)
  if (owner) {
    throw new Error(
      `[plugins] duplicate page route "${segment}": ${owner} and ${pluginId} both declare it. ` +
      'A route belongs to exactly one plugin.',
    )
  }
  claimed.set(segment, pluginId)
}
