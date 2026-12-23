/**
 * Plugin config/content storage.
 *
 * Each installed plugin owns a directory:
 *
 *   data/plugins/<plugin-id>/config.yml   behavior + enable flag
 *   data/plugins/<plugin-id>/content.yml  plugin-owned content (friends/collections)
 *
 * The rest of the app still consumes the legacy merged site shape
 * (`site.search.enabled`, `site.friends.cards`, …); this module is the
 * compatibility seam between the new files and those consumers.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'

export interface PluginStorageDef {
  /** Key in the legacy site settings object. */
  siteKey: string
  /** If the plugin schema wraps its fields in a root object, its key. */
  root?: string
  /** Content key stored in content.yml and merged into the site section. */
  contentKey?: string
}

export const PLUGIN_STORAGE: Record<string, PluginStorageDef> = {
  search: { siteKey: 'search', root: 'search' },
  comments: { siteKey: 'comments', root: 'comments' },
  'reading-experience': { siteKey: 'reading-experience', root: 'reading-experience' },
  slides: { siteKey: 'slides', root: 'slideshow' },
  magazine: { siteKey: 'magazine' },
  'ai-enhance': { siteKey: 'ai-enhance' },
  friends: { siteKey: 'friends', contentKey: 'cards' },
  collections: { siteKey: 'collections', contentKey: 'collections' },
  // Carousel is a data model, not a reusable library: slides live in each
  // host instance (homepage.coverCarousel / card.carousel), never in content.yml.
  carousel: { siteKey: 'carousel' },
}

export const PLUGIN_KEYS = Object.keys(PLUGIN_STORAGE)

export function pluginDir(dataDir: string, key: string): string {
  return path.join(dataDir, 'plugins', key)
}

export function pluginConfigPath(dataDir: string, key: string): string {
  return path.join(pluginDir(dataDir, key), 'config.yml')
}

export function pluginContentPath(dataDir: string, key: string): string {
  return path.join(pluginDir(dataDir, key), 'content.yml')
}

const yamlFileCache = new Map<string, { mtimeMs: number; ctimeMs: number; size: number; value: Record<string, any> | null }>()

function parseYaml(file: string): Record<string, any> | null {
  try {
    const stat = fs.statSync(file)
    const hit = yamlFileCache.get(file)
    if (hit && hit.mtimeMs === stat.mtimeMs && hit.ctimeMs === stat.ctimeMs && hit.size === stat.size) return hit.value
    const parsed = YAML.parse(fs.readFileSync(file, 'utf-8'))
    const value = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
    yamlFileCache.set(file, { mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, size: stat.size, value })
    return value
  } catch {
    yamlFileCache.delete(file)
    return null
  }
}

/** Raw config file plus content file for one plugin. */
export function readPluginStorage(dataDir: string, key: string): {
  config: Record<string, any> | null
  content: Record<string, any> | null
} {
  const def = PLUGIN_STORAGE[key]
  const config = parseYaml(pluginConfigPath(dataDir, key))
  let content = def?.contentKey ? parseYaml(pluginContentPath(dataDir, key)) : null
  // Legacy root content file fallback (demo/old sites before migration).
  if (def?.contentKey && !content) content = parseYaml(path.join(dataDir, `${key}.yml`))
  return { config, content }
}

/**
 * Merge plugin config/content files over site.yml.
 *
 * Missing plugin files fall back to the legacy site.yml section, so a half
 * migrated or older data directory keeps building.
 */
export function loadMergedSiteConfig(dataDir: string): Record<string, any> {
  const siteFile = path.join(dataDir, 'site.yml')
  // parseYaml returns the cached source graph; clone the root before merging sections.
  const site = { ...(parseYaml(siteFile) ?? {}) }

  for (const key of PLUGIN_KEYS) {
    const def = PLUGIN_STORAGE[key]
    const { config, content } = readPluginStorage(dataDir, key)
    if (!config && !content) continue

    let section: Record<string, any> = { ...(site[def.siteKey] ?? {}) }
    if (config) {
      if (def.root) {
        const rootValue = config[def.root]
        if (rootValue && typeof rootValue === 'object' && !Array.isArray(rootValue)) {
          section = { ...section, ...rootValue }
        }
      } else {
        section = { ...section, ...config }
      }
    }
    if (content) {
      if (!config) {
        // Legacy root content file also carried config keys (globalStyle /
        // collection navigation); merge everything before the content key.
        Object.assign(section, content)
      }
      const value = content[def.contentKey ?? '']
      if (def.contentKey) section[def.contentKey] = Array.isArray(value) ? value : []
    }
    if (config?.enabled !== undefined) section.enabled = config.enabled
    site[def.siteKey] = section
  }
  return site
}

/** Read the enable flag from the plugin config file, falling back to site.yml. */
export function pluginEnabled(dataDir: string, key: string): boolean {
  const def = PLUGIN_STORAGE[key]
  const { config } = readPluginStorage(dataDir, key)
  if (config?.enabled !== undefined) return config.enabled !== false
  const site = parseYaml(path.join(dataDir, 'site.yml')) ?? {}
  const section = site[def?.siteKey ?? key]
  return section?.enabled !== false
}
