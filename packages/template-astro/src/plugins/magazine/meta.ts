/**
 * Serializable metadata for the magazine plugin.
 * Kept component-free so the Manager can consume it without importing Astro.
 */
export const magazineMeta = {
  id: 'magazine',
  key: 'magazine',
  name: 'Magazine 合集页面',
  description: 'Collection pages and navigation — 合集页面与导航（依赖 collections 数据插件）',
  featureFlag: 'enabled',
  schemaId: 'chronicle:magazine',
  filePath: 'data/plugins/magazine/config.yml',
  format: 'yaml' as const,
  storage: 'file' as const,
  builtin: true,
};
