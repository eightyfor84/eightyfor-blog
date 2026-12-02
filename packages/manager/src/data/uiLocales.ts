/**
 * UI locales the CMS ships bundles for.
 *
 * Kept in its own module so the shell (quick menu, settings) can import the list
 * without pulling in `main.ts` (which would be a circular import). Adding a
 * locale means adding one entry here and one bundle file.
 */
import en from '../locales/en.json'
import zh from '../locales/zh-CN.json'

export const UI_MESSAGES = {
  en,
  'zh-CN': zh,
} as const

export const UI_LOCALES = Object.keys(UI_MESSAGES)
