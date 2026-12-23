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
  homeCardTypes: [
    {
      id: 'carousel',
      label: { en: 'Carousel', 'zh-CN': '轮播' },
      icon: 'image',
      tone: '#0ea5e9',
    },
  ],
  contentEditor: true,
  contentFile: 'data/plugins/carousel/content.yml',
  contentKeys: ['slides'],
}
