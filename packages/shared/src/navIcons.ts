/**
 * Shared navigation icon catalog.
 *
 * Both the Manager icon picker and the Astro nav header import from here, so
 * a page can store a stable icon id in frontmatter (`navIcon`) and the two
 * surfaces always render the same SVG.
 */
export interface NavIconOption {
  id: string
  label: { en: string; 'zh-CN': string }
  svg: string
}

const svg = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const NAV_ICONS: NavIconOption[] = [
  {
    id: 'file',
    label: { en: 'File', 'zh-CN': '文件' },
    svg: svg('<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>'),
  },
  {
    id: 'book',
    label: { en: 'Book', 'zh-CN': '书' },
    svg: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'),
  },
  {
    id: 'folder',
    label: { en: 'Folder', 'zh-CN': '文件夹' },
    svg: svg('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'),
  },
  {
    id: 'compass',
    label: { en: 'Compass', 'zh-CN': '指南针' },
    svg: svg('<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>'),
  },
  {
    id: 'link',
    label: { en: 'Link', 'zh-CN': '链接' },
    svg: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  },
  {
    id: 'globe',
    label: { en: 'Globe', 'zh-CN': '地球' },
    svg: svg('<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 0 20 15.3 15.3 0 0 1 0-20z"/>'),
  },
  {
    id: 'user',
    label: { en: 'User', 'zh-CN': '用户' },
    svg: svg('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
  },
  {
    id: 'users',
    label: { en: 'Users', 'zh-CN': '用户组' },
    svg: svg('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
  },
  {
    id: 'tag',
    label: { en: 'Tag', 'zh-CN': '标签' },
    svg: svg('<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.2"/>'),
  },
  {
    id: 'search',
    label: { en: 'Search', 'zh-CN': '搜索' },
    svg: svg('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
  },
  {
    id: 'code',
    label: { en: 'Code', 'zh-CN': '代码' },
    svg: svg('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>'),
  },
  {
    id: 'star',
    label: { en: 'Star', 'zh-CN': '星标' },
    svg: svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'),
  },
  {
    id: 'heart',
    label: { en: 'Heart', 'zh-CN': '收藏' },
    svg: svg('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/>'),
  },
  {
    id: 'info',
    label: { en: 'Info', 'zh-CN': '信息' },
    svg: svg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'),
  },
  {
    id: 'mail',
    label: { en: 'Mail', 'zh-CN': '邮件' },
    svg: svg('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>'),
  },
  {
    id: 'rss',
    label: { en: 'RSS', 'zh-CN': 'RSS' },
    svg: svg('<path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>'),
  },
  {
    id: 'archive',
    label: { en: 'Archive', 'zh-CN': '归档' },
    svg: svg('<polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>'),
  },
  {
    id: 'home',
    label: { en: 'Home', 'zh-CN': '首页' },
    svg: svg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10.5V20h14v-9.5"/><path d="M9 20v-6h6v6"/>'),
  },
]

export const DEFAULT_NAV_ICON = 'file'

export function getNavIcon(id?: string | null): NavIconOption {
  return NAV_ICONS.find((icon) => icon.id === id) || NAV_ICONS[0]
}

export function navIconSvg(id?: string | null): string {
  return getNavIcon(id).svg
}

export function navIconLabel(id: string | null | undefined, locale = 'en'): string {
  return getNavIcon(id).label[locale === 'zh-CN' ? 'zh-CN' : 'en']
}
