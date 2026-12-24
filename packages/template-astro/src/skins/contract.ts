/**
 * Public intake contract for third-party Chronicle skins.
 *
 * Engine-owned inputs (seed variables + root data attributes) are written by
 * Layout and the preference runtime. A skin consumes them to produce its own
 * semantic colours and material recipes. Skins must not redefine the seeds,
 * and engine code must never import `skins/aurora` directly for component
 * styles: it imports `@chronicle-skin/...`, which the Vite alias resolves to
 * the active skin directory.
 */
export const SKIN_CONTRACT_VERSION = 1

/** Engine-owned colour seeds written inline on <html> by Layout. */
export const SKIN_SEED_VARS = [
  '--chr-seed-accent',
  '--chr-seed-tint',
  '--chr-seed-tint-strength-light',
  '--chr-seed-tint-strength-dark',
] as const

/** Optional engine-owned surface seeds; present only when configured. */
export const SKIN_OPTIONAL_SEED_VARS = [
  '--chr-seed-surface-light',
  '--chr-seed-surface-dark',
] as const

/** Engine-owned root attributes (scheme, feature, preference). */
export const SKIN_INPUT_ATTRS = [
  'data-theme',
  'data-color-scheme',
  'data-featured-alt',
  'data-perf',
  'data-reduced-motion',
  'data-reduced-data',
  'data-reduced-transparency',
] as const

/**
 * Files the core imports through `@chronicle-skin/...`. A third-party skin
 * that wants to fully restyle the core must provide these paths. The optional
 * component entries fall back to Aurora when a skin omits them.
 */
export const SKIN_REQUIRED_STYLE_ENTRIES = [
  'styles/global.css',
  'styles/utilities.css',
  'styles/critical/critical-base.css',
  'styles/components/blog-post-card.css',
  'styles/components/card-style-home-deck.css',
  'styles/components/corner-actions.css',
  'styles/components/corner-button.css',
  'styles/components/home-cover-deck.css',
  'styles/components/nav-header.css',
  'styles/pages/404.css',
  'styles/pages/blogs.css',
  'styles/pages/index.css',
  'styles/pages/post.css',
  'styles/critical/critical-post.css',
] as const

export const SKIN_OPTIONAL_COMPONENT_ENTRIES = [
  'components/SkinInit.astro',
  'components/SkinVars.astro',
  'components/SkinRuntime.astro',
] as const

export const SKIN_REQUIRED_MEDIA_ENTRIES = ['default-cover.html'] as const
