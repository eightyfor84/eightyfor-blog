import { activeLocalePacks, defaultLocale, languageMode } from './runtimeLanguage';
import { type LocaleCode } from '../../locales/packs';
import { pluginLocales } from '../../plugins/generated-locales';

export type Locale = LocaleCode;
type LocaleDict = Record<string, any>;

/**
 * Deep-merge plugin locale bundles over the core dictionary. Plugins only
 * contribute the namespaces they own (e.g. `comment.*`), so a plugin can be
 * disabled (and removed from the generated import list) without leaving its
 * translations in the core files.
 */
function deepMerge(base: LocaleDict, extra: unknown): LocaleDict {
  if (!extra || typeof extra !== 'object') return base;
  for (const [key, value] of Object.entries(extra as LocaleDict)) {
    const current = base[key];
    const bothObjects =
      value && typeof value === 'object' && !Array.isArray(value) &&
      current && typeof current === 'object' && !Array.isArray(current);
    base[key] = bothObjects ? deepMerge({ ...current }, value) : value;
  }
  return base;
}

// A language pack is a plain `<code>.json` bundle in src/locales. Packs listed
// in src/locales/packs.ts are available; the CMS-managed language block in
// data/site.yml chooses the enabled/active packs and their default order.
const coreLocaleModules = import.meta.glob('../../locales/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, LocaleDict>;
const coreByCode: Record<string, LocaleDict> = {};
for (const [file, dictionary] of Object.entries(coreLocaleModules)) {
  const code = file.split('/').pop()?.replace(/\.json$/, '') ?? '';
  if (code) coreByCode[code] = dictionary;
}

const activeLocales = activeLocalePacks;
const fallbackCore = coreByCode[defaultLocale] ?? coreByCode.en ?? {};

const translations: Record<string, LocaleDict> = {};
for (const pack of activeLocales) {
  const base = deepMerge({ ...fallbackCore }, coreByCode[pack.code]);
  const withDefaultPlugins = pluginLocales.reduce(
    (acc, bundle) => deepMerge(acc, (bundle as Record<string, unknown>)[defaultLocale]),
    base,
  );
  translations[pack.code] = pluginLocales.reduce(
    (acc, bundle) => deepMerge(acc, (bundle as Record<string, unknown>)[pack.code]),
    withDefaultPlugins,
  );
}

function lookup(locale: string, key: string): string | undefined {
  const keys = key.split('.');
  let value: any = translations[locale];
  for (const part of keys) {
    if (value && typeof value === 'object') value = value[part];
    else return undefined;
  }
  return typeof value === 'string' ? value : undefined;
}

/**
 * Get translation for a given key using dot notation.
 * Missing keys fall back to the source default locale, then English, then the key.
 */
export function getTranslation(locale: Locale, key: string): string {
  return lookup(locale, key)
    ?? lookup(defaultLocale, key)
    ?? lookup('en', key)
    ?? key;
}

function findPack(raw: string): Locale | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  const lower = value.toLowerCase();
  const exact = activeLocalePacks.find(
    (entry) => entry.code.toLowerCase() === lower || entry.segment.toLowerCase() === lower,
  );
  if (exact) return exact.code as Locale;
  const prefix = activeLocalePacks.find(
    (entry) => entry.code.toLowerCase().startsWith(`${lower}-`) || lower.startsWith(`${entry.segment.toLowerCase()}-`),
  );
  return prefix?.code as Locale | undefined;
}

/**
 * Get locale from Astro context locals (set by middleware), a route segment or
 * a locale code. Unknown values fall back to the source default locale.
 */
export function getLocale(locals: { locale?: unknown } | string): Locale {
  if (languageMode === 'single') return defaultLocale as Locale;
  const raw = typeof locals === 'string' ? locals : locals?.locale;
  if (typeof raw === 'string') return findPack(raw) ?? (defaultLocale as Locale);
  return defaultLocale as Locale;
}

/**
 * Detect a UI language for client-side use. In single-language mode the source
 * default is authoritative; in multi mode localStorage wins, then the browser.
 */
export function getClientLocale(): Locale {
  if (languageMode === 'single') return defaultLocale as Locale;

  try {
    const stored = localStorage.getItem('locale');
    if (stored && stored !== 'follow') {
      const match = findPack(stored);
      if (match) return match;
    }
    const browser = findPack(navigator.language || 'en');
    if (browser) return browser;
  } catch (e) {
    // Browser APIs are unavailable during SSR.
  }
  return defaultLocale as Locale;
}

/** Create a translation helper bound to a specific locale. */
export function createT(locale: Locale): (key: string) => string {
  return (key: string) => getTranslation(locale, key);
}
