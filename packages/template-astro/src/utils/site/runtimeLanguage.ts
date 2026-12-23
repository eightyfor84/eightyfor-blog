/**
 * Active language packs for the current build.
 *
 * Astro config injects the CMS language selection from `data/site.yml` as
 * build constants; the template-provided pack catalog is only a fallback for
 * unbundled imports.
 */
import { languagePacks, type LanguagePack } from '../../locales/packs.ts'

declare const __CHRONICLE_ACTIVE_LOCALES__: LanguagePack[] | undefined
declare const __CHRONICLE_DEFAULT_LOCALE__: string | undefined
declare const __CHRONICLE_LANGUAGE_MODE__: 'single' | 'multi' | '' | undefined

const fallbackPacks = languagePacks.map((pack) => ({ ...pack }))
const injectedPacks = typeof __CHRONICLE_ACTIVE_LOCALES__ !== 'undefined' && Array.isArray(__CHRONICLE_ACTIVE_LOCALES__)
  ? __CHRONICLE_ACTIVE_LOCALES__
  : fallbackPacks

export const activeLocalePacks: readonly LanguagePack[] = injectedPacks.length > 0
  ? injectedPacks
  : fallbackPacks

const injectedDefault = typeof __CHRONICLE_DEFAULT_LOCALE__ === 'string' ? __CHRONICLE_DEFAULT_LOCALE__ : ''
export const defaultLocale = activeLocalePacks.some((pack) => pack.code === injectedDefault)
  ? injectedDefault
  : activeLocalePacks[0]?.code || ''

export const languageMode: 'single' | 'multi' = typeof __CHRONICLE_LANGUAGE_MODE__ === 'string'
  && (__CHRONICLE_LANGUAGE_MODE__ === 'single' || __CHRONICLE_LANGUAGE_MODE__ === 'multi')
  ? __CHRONICLE_LANGUAGE_MODE__
  : 'single'
