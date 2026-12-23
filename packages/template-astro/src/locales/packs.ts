/**
 * Language pack catalog.
 *
 * Built-in packs live in `registry/builtin.json`; packs installed from npm are
 * recorded in `registry/installed.json` by the package installer. Each pack's
 * UI dictionary is auto-discovered as `src/locales/<code>.json`. The route
 * layer, UI language menu and plugin locale generator read this merged list;
 * the CMS-managed `language` block in `data/site.yml` chooses which packs are
 * enabled and in which order (the first enabled pack is the default).
 */
import builtinPacks from './registry/builtin.json' with { type: 'json' };
import installedPacks from './registry/installed.json' with { type: 'json' };

export interface LanguagePack {
  /** BCP 47 content/UI locale code. */
  code: string;
  /** URL segment used in multi-language mode. */
  segment: string;
  /** Native display label used by the language menu. */
  label: string;
  /** True for packs shipped with the template. */
  builtin?: boolean;
  /** npm package this pack was installed from, when applicable. */
  packageName?: string;
  /** Installed package version, when available. */
  version?: string;
}

export const languagePacks: LanguagePack[] = [
  ...(builtinPacks as LanguagePack[]),
  ...(installedPacks as LanguagePack[]),
];

export type LocaleCode = string;
