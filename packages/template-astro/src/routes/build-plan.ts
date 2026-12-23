import { siteConfig } from '../site.config.ts';
import { readLanguageSettings } from '../utils/site/languageSettings.ts';
import { multiPreset } from './preset-multi.ts';
import { singlePreset } from './preset-single.ts';

export interface LocaleBuild {
  code: string;
  segment: string;
  /** URL prefix inside the output, empty for single-language mode. */
  prefix: string;
}

export interface RouteBuildPlan {
  mode: 'single' | 'multi';
  preset: typeof singlePreset | typeof multiPreset;
  locales: LocaleBuild[];
  defaultLocale: string;
  nonLocalizedRoutes: readonly string[];
}

/**
 * Build plan consumed by gen and the Astro build. Language settings come from
 * the CMS-managed `data/site.yml` (`language.singleLang` and ordered
 * `language.enabled`); gen passes its data directory through CHRONICLE_DATA_DIR
 * or the optional argument.
 */
export function getRouteBuildPlan(dataDir = process.env.CHRONICLE_DATA_DIR): RouteBuildPlan {
  const language = readLanguageSettings(dataDir);
  if (language.mode === 'single') {
    return {
      mode: 'single',
      preset: singlePreset,
      locales: [{ code: language.defaultLocale, segment: '', prefix: '' }],
      defaultLocale: language.defaultLocale,
      nonLocalizedRoutes: siteConfig.nonLocalizedRoutes,
    };
  }

  return {
    mode: 'multi',
    preset: multiPreset,
    locales: language.enabledPacks.map((entry) => ({
      code: entry.code,
      segment: entry.segment,
      prefix: `/${entry.segment}/`,
    })),
    defaultLocale: language.defaultLocale,
    nonLocalizedRoutes: siteConfig.nonLocalizedRoutes,
  };
}
