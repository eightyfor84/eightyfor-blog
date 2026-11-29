export interface LanguageOption {
  code: string
  label: string
}

/**
 * App-wide language catalog. Codes are BCP 47. This is intentionally data,
 * not UI: editors, pickers and future settings all consume the same API.
 * Custom codes outside this list are still valid when they match BCP 47.
 */
const CATALOG: Array<[string, string]> = [
  ['af', 'Afrikaans'], ['ar', 'العربية'], ['az', 'Azərbaycanca'], ['be', 'Беларуская'],
  ['bg', 'Български'], ['bn', 'বাংলা'], ['bs', 'Bosanski'], ['ca', 'Català'],
  ['cs', 'Čeština'], ['cy', 'Cymraeg'], ['da', 'Dansk'], ['de', 'Deutsch'],
  ['el', 'Ελληνικά'], ['en', 'English'], ['eo', 'Esperanto'], ['es', 'Español'],
  ['et', 'Eesti'], ['eu', 'Euskara'], ['fa', 'فارسی'], ['fi', 'Suomi'],
  ['fil', 'Filipino'], ['fr', 'Français'], ['ga', 'Gaeilge'], ['gl', 'Galego'],
  ['gu', 'ગુજરાતી'], ['he', 'עברית'], ['hi', 'हिन्दी'], ['hr', 'Hrvatski'],
  ['hu', 'Magyar'], ['hy', 'Հայերեն'], ['id', 'Bahasa Indonesia'], ['is', 'Íslenska'],
  ['it', 'Italiano'], ['ja', '日本語'], ['ka', 'ქართული'], ['kk', 'Қазақша'],
  ['km', 'ខ្មែរ'], ['kn', 'ಕನ್ನಡ'], ['ko', '한국어'], ['lt', 'Lietuvių'],
  ['lv', 'Latviešu'], ['mk', 'Македонски'], ['ml', 'മലയാളം'], ['mn', 'Монгол'],
  ['mr', 'मराठी'], ['ms', 'Bahasa Melayu'], ['mt', 'Malti'], ['my', 'မြန်မာ'],
  ['nb', 'Norsk bokmål'], ['ne', 'नेपाली'], ['nl', 'Nederlands'], ['nn', 'Norsk nynorsk'],
  ['no', 'Norsk'], ['pa', 'ਪੰਜਾਬੀ'], ['pl', 'Polski'], ['pt', 'Português'],
  ['pt-BR', 'Português (Brasil)'], ['pt-PT', 'Português (Portugal)'], ['ro', 'Română'],
  ['ru', 'Русский'], ['si', 'සිංහල'], ['sk', 'Slovenčina'], ['sl', 'Slovenščina'],
  ['sq', 'Shqip'], ['sr', 'Српски'], ['sv', 'Svenska'], ['sw', 'Kiswahili'],
  ['ta', 'தமிழ்'], ['te', 'తెలుగు'], ['th', 'ไทย'], ['tr', 'Türkçe'],
  ['uk', 'Українська'], ['ur', 'اردو'], ['uz', 'Oʻzbekcha'], ['vi', 'Tiếng Việt'],
  ['zh', '中文'], ['zh-CN', '中文（简体）'], ['zh-TW', '中文（繁體）'], ['zh-HK', '中文（香港）'],
  ['zh-Hant', '中文（繁體）'],
]

const CODE_RE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/

export function isValidLanguageCode(input: string): boolean {
  return CODE_RE.test(input.trim())
}

/** Canonical BCP 47 casing: en, zh-CN, zh-Hant, es-419. */
export function normalizeLanguageCode(input: string): string {
  const value = input.trim().replace(/_/g, '-')
  if (!value) return ''
  return value.split('-').map((part, index) => {
    if (index === 0) return part.toLowerCase()
    if (/^[A-Za-z]{4}$/.test(part)) return part[0].toUpperCase() + part.slice(1).toLowerCase()
    if (/^[A-Za-z]{2}$/.test(part)) return part.toUpperCase()
    return part.toLowerCase()
  }).join('-')
}

export function getLanguageLabel(code: string, uiLocale = 'en'): string {
  if (!code) return ''
  const known = CATALOG.find(([item]) => item.toLowerCase() === code.toLowerCase())
  if (known) return known[1]
  try {
    const name = new Intl.DisplayNames([uiLocale], { type: 'language' }).of(code)
    if (name && name !== code) return name
  } catch { /* unsupported runtime */ }
  return code
}

export function getLanguageOptions(uiLocale = 'en'): LanguageOption[] {
  return CATALOG.map(([code, fallback]) => ({
    code,
    label: getLanguageLabel(code, uiLocale) || fallback,
  }))
}

export function findLanguage(code: string, uiLocale = 'en'): LanguageOption | null {
  if (!isValidLanguageCode(code)) return null
  return { code: normalizeLanguageCode(code), label: getLanguageLabel(code, uiLocale) }
}

export const LANGUAGE_CATALOG = getLanguageOptions()
