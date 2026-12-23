/** GitHub-style alert labels and icons, shared by the SSG and CMS renderers. */
export type AlertType = 'note' | 'tip' | 'important' | 'warning' | 'caution'

const LABELS: Record<string, Record<AlertType, string>> = {
  en: { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' },
  'zh-CN': { note: '注意', tip: '提示', important: '重要', warning: '警告', caution: '谨慎' },
}

/** Localized title for an alert type; unknown locales fall back to English. */
export function alertLabel(type: AlertType, locale?: string): string {
  const key = /^zh/i.test(String(locale || '')) ? 'zh-CN' : 'en'
  return LABELS[key][type] || type
}

const ICONS: Record<AlertType, string> = {
  note: '<circle cx="12" cy="12" r="9"></circle><line x1="12" y1="11" x2="12" y2="16"></line><line x1="12" y1="7.5" x2="12" y2="7.7"></line>',
  tip: '<path d="M9 18h6"></path><path d="M10 21h4"></path><path d="M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z"></path>',
  important: '<circle cx="12" cy="12" r="9"></circle><line x1="12" y1="7.5" x2="12" y2="13"></line><line x1="12" y1="16.5" x2="12" y2="16.7"></line>',
  warning: '<path d="M12 3.5 21.5 20h-19z"></path><line x1="12" y1="9.5" x2="12" y2="14.5"></line><line x1="12" y1="17.5" x2="12" y2="17.7"></line>',
  caution: '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"></path><line x1="12" y1="8.5" x2="12" y2="13.5"></line><line x1="12" y1="16.5" x2="12" y2="16.7"></line>',
}

/** Inline SVG for an alert type (inherits the title colour). */
export function alertIcon(type: AlertType): string {
  return '<svg class="md-alert-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[type] || '') + '</svg>'
}
