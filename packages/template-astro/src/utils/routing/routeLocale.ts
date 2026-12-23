import type { Locale } from '../site/i18n';
import { BASE_PATH, withBase } from './basePath';
import { activeLocalePacks, defaultLocale, languageMode } from '../site/runtimeLanguage';

export { activeLocalePacks, defaultLocale, languageMode };

export type RouteLocale = (typeof activeLocalePacks)[number]['segment'];

const DEFAULT_ENTRY =
  activeLocalePacks.find((entry) => entry.code === defaultLocale) ?? activeLocalePacks[0];

const localeByCode = new Map(activeLocalePacks.map((entry) => [entry.code, entry]));
const localeBySegment = new Map(activeLocalePacks.map((entry) => [entry.segment, entry]));

function normalizedBase(base: string): string {
  const core = String(base || '/').replace(/^\/+|\/+$/g, '');
  return core ? `/${core}/` : '/';
}

function currentSegmentFromBase(): RouteLocale | undefined {
  if (languageMode !== 'multi') return undefined;
  const clean = BASE_PATH.replace(/\/+$/g, '');
  const last = clean.split('/').filter(Boolean).pop();
  if (last && localeBySegment.has(last as RouteLocale)) return last as RouteLocale;
  return undefined;
}

/** The deployment base without the current locale segment. */
export function getSiteBasePath(): string {
  const base = normalizedBase(BASE_PATH);
  if (languageMode !== 'multi') return base;
  const segment = currentSegmentFromBase();
  if (!segment) return base;
  const suffix = `/${segment}/`;
  if (base.endsWith(suffix)) return `${base.slice(0, -suffix.length)}/`.replace(/\/+$/, '/') || '/';
  return base;
}

export function getCurrentRouteLocale(): RouteLocale {
  return currentSegmentFromBase() ?? (DEFAULT_ENTRY.segment as RouteLocale);
}

export function getCurrentLocale(): Locale {
  const entry = localeBySegment.get(getCurrentRouteLocale());
  return (entry?.code ?? defaultLocale) as Locale;
}

export function toRouteLocale(locale: string | undefined): RouteLocale {
  if (locale) {
    if (localeByCode.has(locale as Locale)) return localeByCode.get(locale as Locale)!.segment as RouteLocale;
    if (localeBySegment.has(locale as RouteLocale)) return locale as RouteLocale;
  }
  return DEFAULT_ENTRY.segment as RouteLocale;
}

export function toContentLocale(routeLocale: string | undefined): Locale {
  if (routeLocale) {
    if (localeBySegment.has(routeLocale as RouteLocale)) {
      return localeBySegment.get(routeLocale as RouteLocale)!.code as Locale;
    }
    if (localeByCode.has(routeLocale as Locale)) return routeLocale as Locale;
  }
  return defaultLocale as Locale;
}

function removeSiteBase(pathname: string): string {
  const siteBase = getSiteBasePath();
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (siteBase === '/') return path;
  const baseWithoutSlash = siteBase.replace(/\/+$/, '');
  if (path === baseWithoutSlash) return '/';
  if (path.startsWith(siteBase)) return `/${path.slice(siteBase.length)}`;
  return path;
}

export function getRouteLocaleFromPath(pathname: string): RouteLocale | undefined {
  if (languageMode !== 'multi') return undefined;
  const bare = removeSiteBase(pathname);
  const first = bare.split('/').filter(Boolean)[0];
  return first && localeBySegment.has(first as RouteLocale) ? (first as RouteLocale) : undefined;
}

export function stripRouteLocale(pathname: string): string {
  const bare = removeSiteBase(pathname);
  const segments = bare.split('/').filter(Boolean);
  if (segments[0] && localeBySegment.has(segments[0] as RouteLocale)) {
    return `/${segments.slice(1).join('/')}` || '/';
  }
  return bare || '/';
}

export function buildLocalizedPath(locale: string | undefined, path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (languageMode === 'single') return withBase(normalizedPath);

  const segment = toRouteLocale(locale);
  const siteBase = getSiteBasePath();
  if (normalizedPath === '/') return `${siteBase}${segment}/`;
  return `${siteBase}${segment}${normalizedPath}`;
}


