// Article-tail plugin (id kept as reading-experience for configuration compatibility).
// TOC and the floating/right-rail reading chrome now belong to core.
import type { PluginManifest } from '../types';
import EndOfArticle from './EndOfArticle.astro';
import { readingExperienceDataHooks } from './data';

export const readingExperience: PluginManifest = {
  id: 'reading-experience',
  featureFlag: 'enabled',
  name: 'Article End (reading-experience)',
  slots: [
    { slot: 'post-end-of-article', position: 'top', component: EndOfArticle, when: { featureFlag: 'readingExperience' } },
  ],
  dataHooks: readingExperienceDataHooks,
  settingsSchema: ['reading-experience'],
};

export default readingExperience;
