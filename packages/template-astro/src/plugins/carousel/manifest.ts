import type { PluginManifest } from '../types';
import DeckProvider from './DeckProvider.astro';
import Card from './Card.astro';
import carouselCritical from './styles.css?raw';
import { resolveCarouselOptions } from './runtime';
import { resolveCarouselImage } from './data';
import { isResponsiveRaster, responsiveSrcset } from '../../utils/content/responsiveImage';
import { responsiveWidthsForSource } from '../../utils/content/responsiveImageSource';
import { withBase } from '../../utils/routing/basePath';

export const carousel: PluginManifest = {
  id: 'carousel',
  featureFlag: 'enabled',
  name: 'Carousel',
  slots: [
    // Selected by homepage.coverDeck = 'plugin:carousel'.
    { slot: 'home-cover-deck', component: DeckProvider, order: 40 },
    // Card-flow card type. CardStyleHomeDeck maps it by plugin id, so it is
    // rendered only when the page settings actually contain { type: 'carousel' }.
    { slot: 'home-card-type', component: Card, order: 40 },
  ],
  settingsSchema: ['carousel'],
  coverDeck: true,
  // First-paint geometry for the plugin-owned deck/carousel cards. The same
  // stylesheet is also emitted by the component; inlining it here prevents
  // the hero/card stages from reflowing when deferred component CSS lands.
  critical: { home: carouselCritical },
  async headPreloads({ page, settings, locale = 'en' }) {
    if (page !== 'home' || settings?.coverDeck !== 'plugin:carousel') return [];
    const mode = settings?.homepageMode || 'cover';
    if (mode === 'cards') return [];
    const options = await resolveCarouselOptions(
      settings,
      locale,
      (key: string) => key,
      settings?.coverCarousel,
    );
    const first = options.slides[0];
    if (!first) return [];
    const src = resolveCarouselImage(first.image);
    if (!src || /^https?:/i.test(src)) return [];
    const absolute = withBase(src);
    if (isResponsiveRaster(src)) {
      const widths = responsiveWidthsForSource(src, 'hero');
      if (widths.length) {
        return [{
          as: 'image' as const,
          type: 'image/avif',
          imagesrcset: responsiveSrcset(absolute, 'avif', widths),
          imagesizes: '(max-width: 768px) 100vw, 1200px',
          fetchpriority: 'high' as const,
        }];
      }
    }
    return [{ as: 'image' as const, href: absolute, fetchpriority: 'high' as const }];
  },
};

export default carousel;
