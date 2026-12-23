/** Serializable metadata for the reading-experience plugin. */
export const readingExperienceMeta = {
  id: 'reading-experience',
  key: 'reading-experience',
  name: 'Article End',
  description: 'Article-end blocks (related posts, prev/next, share, author card)',
  featureFlag: 'enabled',
  schemaId: 'chronicle:reading-experience',
  filePath: 'data/plugins/reading-experience/config.yml',
  format: 'yaml' as const,
  storage: 'file' as const,
  builtin: true,
  entries: [{ target: 'chronicle:post-page' }],
};
