/** Serializable metadata for the friends plugin (Manager + settings). */
export const friendsMeta = {
  id: 'friends',
  key: 'friends',
  name: 'Friends 友链',
  description: 'Friend cards & global style — 好友卡片与全局样式',
  featureFlag: 'enabled',
  schemaId: 'chronicle:friends',
  filePath: 'data/plugins/friends/config.yml',
  format: 'yaml' as const,
  storage: 'file' as const,
  builtin: true,
  contentEditor: true,
  contentFile: 'data/plugins/friends/content.yml',
  contentKeys: ['cards'],
  dataFiles: ['data/plugins/friends/content.yml'],
  contentType: {
    dir: 'data/plugins/friends',
    idFrom: 'filename' as const,
    file: 'content.yml',
    format: 'yaml' as const,
  },
};
