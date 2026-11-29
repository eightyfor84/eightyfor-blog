// ── collections 插件（合集数据层）──────────────────────────
// 只负责数据：解析 collections.yml、把文章归入合集（多对多）、提供 DataSource
// 能力与设置 schema。页面、导航、样式等 UI 在 magazine 插件（可单独禁用）。
//
// 数据：getCollections / getCollectionPostIds（实现于 DataSource/localFs，
//   能力声明随插件注册——禁用/删除 → 能力消失 → 消费方自动收敛）
// 设置：合集树 + 文章页合集导航配置（settingsSchema: collections）
import type { PluginManifest } from '../types';
import { collectionDataHooks } from './data';

export const collections: PluginManifest = {
  id: 'collections',
  featureFlag: 'enabled',
  name: 'Collections 合集（数据）',
  provides: ['getCollections', 'getCollectionPostIds'],
  dataHooks: collectionDataHooks,
  settingsSchema: ['collections'],
};

// 注册式约定：manifest 默认导出（plugins/index.ts glob 收集）
export default collections;
