/**
 * Deploy base path helpers.
 *
 * Astro's `base` option (set from the `BASE_PATH` env var in astro.config.mjs)
 * prefixes assets automatically, but not the absolute links this template
 * renders by hand (`/zh/...`, `/posts/index.json`, `/fonts/...`). Everything
 * that emits an absolute site path must go through `withBase`.
 *
 * Keep this file dependency-free: it is imported by both server-rendered
 * components and client bundles.
 */

/** '/' at the domain root, '/repo/' for a GitHub Pages project site. */
// Optional lookup keeps this pure module importable by Node unit tests, where
// Vite's `import.meta.env` is not present.
const viteBaseUrl: string | undefined = (import.meta as any).env?.BASE_URL
export const BASE_PATH: string = viteBaseUrl || '/'

/** Prefix an absolute site path with the deploy base. Relative/external paths are untouched. */
export function withBase(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path
  const base = BASE_PATH.replace(/\/+$/, '')
  if (!base) return path
  // Callers may pass a route already produced by buildLocalizedPath(), which
  // includes the base in localized builds. Keep prefixing idempotent.
  if (path === base || path.startsWith(`${base}/`)) return path
  return `${base}${path}`
}

/** Remove the deploy base from a pathname produced by the browser. */
export function stripBase(pathname: string): string {
  const base = BASE_PATH.replace(/\/+$/, '')
  if (!base) return pathname
  if (pathname === base) return '/'
  if (pathname.startsWith(`${base}/`)) return pathname.slice(base.length)
  return pathname
}
