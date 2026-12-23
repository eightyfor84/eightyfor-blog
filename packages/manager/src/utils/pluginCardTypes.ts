import type { CardFlowType } from '../components/schema/fields/card-flow/useCardFlowEditor'
import { listInstalledPlugins, readYaml } from '../data/dataAccess'
import { TEMPLATE_MANIFEST } from '../data/schemaRegistry'

/**
 * Homepage card types contributed by plugins that are currently enabled.
 * Disabled plugins disappear from the Add Card menu; already configured card
 * ids remain in the saved model so re-enabling restores them.
 */
export async function loadEnabledPluginCardTypes(): Promise<CardFlowType[]> {
  const rows: Array<Record<string, any>> = Object.values(TEMPLATE_MANIFEST.plugins)
    .filter((plugin) => Array.isArray(plugin.homeCardTypes) && plugin.homeCardTypes.length > 0)
    .map((plugin) => ({ ...plugin }))
  try {
    for (const plugin of (await listInstalledPlugins()) as Array<Record<string, any>>) {
      if (Array.isArray(plugin.homeCardTypes) && plugin.homeCardTypes.length > 0) {
        rows.push({ ...plugin, external: true })
      }
    }
  } catch { /* external plugin discovery is optional */ }

  const types: CardFlowType[] = []
  for (const plugin of rows) {
    let enabled = true
    let pluginConfig: Record<string, any> = {}
    try {
      pluginConfig = (await readYaml<Record<string, any>>(plugin.filePath)) || {}
      enabled = !plugin.featureFlag || pluginConfig[plugin.featureFlag] !== false
    } catch { /* default to enabled when config cannot be read */ }
    if (!enabled) continue
    for (const type of plugin.homeCardTypes ?? []) {
      if (type && typeof type.id === 'string' && type.id) {
        const defaults = Array.isArray(type.defaultsKeys)
          ? Object.fromEntries(
              type.defaultsKeys
                .filter((key: unknown) => typeof key === 'string' && pluginConfig[key] !== undefined)
                .map((key: string) => [key, pluginConfig[key]]),
            )
          : undefined
        types.push({ ...type, ...(defaults && Object.keys(defaults).length ? { instanceDefaults: defaults } : {}) } as CardFlowType)
      }
    }
  }
  return types
}
