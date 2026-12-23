/**
 * CMS-managed language settings.
 *
 * `data/site.yml` stores the ordered `enabled` pack list. One enabled pack means
 * single-language mode (no locale routes); two or more enable multi-language
 * routes. The first entry in `enabled` is the default language. The legacy
 * boolean `singleLang` is still understood while reading old site data: when it
 * was true, only the first enabled pack was being built, so that behaviour is
 * preserved and the extra entries are ignored. New writes no longer store it.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { languagePacks, type LanguagePack } from '../../locales/packs.ts'

export interface LanguageSettings {
  mode: 'single' | 'multi'
  defaultLocale: string
  defaultPack: LanguagePack
  enabledCodes: string[]
  enabledPacks: LanguagePack[]
  activePacks: LanguagePack[]
  availablePacks: readonly LanguagePack[]
}

function normalize(raw: unknown): string[] {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const available = new Map<string, LanguagePack>(languagePacks.map((pack) => [pack.code, pack]))
  const requested = Array.isArray(value.enabled) ? value.enabled.map((code) => String(code)) : []
  const enabled: string[] = []
  for (const code of requested) {
    if (available.has(code) && !enabled.includes(code)) enabled.push(code)
  }
  if (enabled.length === 0) {
    const fallback = languagePacks[0]
    if (fallback) enabled.push(fallback.code)
  }
  if (value.singleLang === true && enabled.length > 1) {
    enabled.splice(1)
  }
  return enabled
}

export function resolveLanguageSettings(rawLanguage: unknown): LanguageSettings {
  const enabledCodes = normalize(rawLanguage)
  const byCode = new Map<string, LanguagePack>(languagePacks.map((pack) => [pack.code, pack]))
  const enabledPacks = enabledCodes.flatMap((code) => {
    const pack = byCode.get(code)
    return pack ? [pack] : []
  })
  const defaultPack = enabledPacks[0] ?? languagePacks[0]
  const mode = enabledPacks.length === 1 ? 'single' : 'multi'
  return {
    mode,
    defaultLocale: defaultPack.code,
    defaultPack,
    enabledCodes,
    enabledPacks,
    activePacks: mode === 'single' ? [defaultPack] : enabledPacks,
    availablePacks: languagePacks,
  }
}

export function readLanguageSettings(dataDir = process.env.CHRONICLE_DATA_DIR): LanguageSettings {
  let site: Record<string, unknown> = {}
  if (dataDir) {
    try {
      const file = path.join(dataDir, 'site.yml')
      if (fs.existsSync(file)) {
        const parsed = YAML.parse(fs.readFileSync(file, 'utf-8'))
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) site = parsed
      }
    } catch { /* fall back to defaults */ }
  }
  return resolveLanguageSettings(site.language)
}
