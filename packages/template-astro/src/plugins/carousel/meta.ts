/** Serializable metadata for the built-in carousel plugin. */
export const carouselMeta = {
  id: 'carousel',
  key: 'carousel',
  name: 'Carousel 轮播',
  description: 'Homepage cover deck and card-flow carousel — 首页封面轮播与卡片流轮播',
  featureFlag: 'enabled',
  schemaId: 'chronicle:carousel',
  filePath: 'data/plugins/carousel/config.yml',
  format: 'yaml' as const,
  storage: 'file' as const,
  builtin: true,
  coverDeck: true,
  /** Host-owned cover instance field and the generic schema editor used for it. */
  coverDeckSettingsKey: 'coverCarousel',
  coverDeckSettingsEditor: 'carousel-instance',
  /** Show this plugin's management link beneath Site settings. */
  entries: [{ target: 'chronicle:homepage' }],
  homeCardTypes: [
    {
      id: 'carousel',
      label: { en: 'Carousel', 'zh-CN': '轮播' },
      icon: 'image',
      tone: 'var(--accent, #10b981)',
      /** Host-owned generic instance field validated by this plugin's schema. */
      settingsKey: 'config',
      /** Manager-side instance editor key. */
      settingsEditor: 'carousel-instance',
      /** Plugin config keys that may seed a new instance; content is excluded. */
      defaultsKeys: ['source', 'autoplay', 'interval', 'loop', 'pauseOnHover', 'transition', 'parallax', 'showArrows', 'showDots', 'showProgress', 'imageFit'],
    },
  ],
}
