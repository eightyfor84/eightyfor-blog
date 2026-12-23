export const RECENT_SETTINGS_STORAGE_KEY = 'chronicle_recent_settings'
export const RECENT_SETTINGS_LIMIT = 6

export interface RecentSetting {
  path: string
  titleKey?: string
  title?: string
  visitedAt: number
}

export function readRecentSettings(): RecentSetting[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENT_SETTINGS_STORAGE_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((item: unknown): item is RecentSetting => {
        if (!item || typeof item !== 'object') return false
        const entry = item as Partial<RecentSetting>
        return typeof entry.path === 'string' && entry.path.startsWith('/settings/')
      })
      .sort((a, b) => Number(b.visitedAt || 0) - Number(a.visitedAt || 0))
      .slice(0, RECENT_SETTINGS_LIMIT)
  } catch {
    return []
  }
}

export function rememberRecentSetting(entry: RecentSetting): void {
  if (typeof window === 'undefined') return
  if (!entry.path.startsWith('/settings/') || entry.path === '/settings/') return
  const next = [
    { ...entry, visitedAt: entry.visitedAt || Date.now() },
    ...readRecentSettings().filter((item) => item.path !== entry.path),
  ].slice(0, RECENT_SETTINGS_LIMIT)
  try {
    window.localStorage.setItem(RECENT_SETTINGS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* A private window can block localStorage; the page still works without history. */
  }
}
