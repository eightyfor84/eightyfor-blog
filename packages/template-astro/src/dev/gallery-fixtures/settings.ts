/**
 * Chrome defaults for the development gallery. The gallery overlays the real
 * site settings at render time; these defaults only keep the preview chrome
 * independent from plugin UI (no search/comments/analytics).
 */
export const gallerySettings = {
  siteName: 'Chronicle Gallery',
  siteDescription: 'Static development gallery fixture',
  colorScheme: 'follow',
  lockColorScheme: false,
  accent: '#10b981',
  colorTint: 'off',
  colorTintStrength: 20,
  font: 'sans',
  fontSources: {},
  defaultPerformanceMode: 'auto',
  background: '',
  backgroundMeta: '',
  baseColorLight: '',
  baseColorDark: '',
  analytics: { enabled: false },
  // Keep the gallery chrome minimal and independent from plugin data.
  featureFlags: {
    comments: false,
    globalSearch: false,
    searchSuggestions: false,
    fullTextSearch: false,
    rss: false,
    readingExperience: false,
    friendsPage: false,
    slides: false,
  },
};
