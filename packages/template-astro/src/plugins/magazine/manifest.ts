// ── magazine 插件（合集的杂志式 UI）────────────────────────
// 独立、可禁用：在 collections 数据插件之上提供合集页面与导航。
//   /<lang>/collection/            合集索引（CollectionPage）
//   /<lang>/collection/<slug>/     单个合集（CollectionDetail，嵌套路由）
//
// 门控：所有页面/槽位/动作都声明 when.capability = getCollections——
// collections 数据插件禁用时，即使 magazine 开着也不会生成页面或注入 UI。
// 数据：经 DataSource（getCollections/getCollectionPostIds）读取，自含渲染。
// 变化解释：collections.yml 变化 → 首页 activity 条目（UI 属于杂志层，
//   随 magazine 一起消失；数据插件不再产生可见活动）。
import type { PluginManifest } from '../types';
import CollectionPage from './CollectionPage.astro';
import CollectionDetail from './CollectionDetail.astro';
import CollectionNav from './CollectionNav.astro';
import TaxonomyCollectionBlock from './TaxonomyCollectionBlock.astro';
import NavCollectionLink from './NavCollectionLink.astro';
import collectionNavCritical from './styles/critical/collection-nav.css?raw';
import { collectionsChangeInterpreter } from './changeInterpreter';
import { dataSource } from '../../data';
import { assignCollectionSlugs } from '@chronicle/shared/src/collections';
import { collectionMemberships } from '@chronicle/shared/src/postIndex';

/** Collection navigation is on when enabled and the post is in a collection. */
function collectionNavAvailable(post: any, settings: any): boolean {
  const nav = settings?.post?.postCollectionNav;
  return collectionMemberships((post?.extensions as any)?.collections).length > 0 && nav?.enabled !== false;
}

export const magazine: PluginManifest = {
  id: 'magazine',
  featureFlag: 'enabled',
  name: 'Magazine 合集页面',
  pages: {
    collection: {
      route: 'collection',
      component: CollectionPage,
      // Nested pages under the route; slugs come from collections.yml via the
      // shared slug helper so links and getStaticPaths agree.
      nested: {
        component: CollectionDetail,
        subroutes: () =>
          assignCollectionSlugs((dataSource.getCollections?.() as any) || []).map(({ slug }: any) => ({ slug })),
      },
      when: { capability: 'getCollections' },
    },
  },
  slots: [
    // 首页 taxonomy 卡片合集列表块（主板模板骨架渲染）
    { slot: 'home-card-taxonomy', component: TaxonomyCollectionBlock, when: { capability: 'getCollections' } },
    // 导航链接（NavHeader nav-link 槽位）——插件禁用/删除 → 链接消失
    { slot: 'nav-link', component: NavCollectionLink, order: 10, when: { capability: 'getCollections' } },
    // 文章页侧栏
    { slot: 'post-sidebar', component: CollectionNav, when: { capability: 'getCollections' },
      // 左栏：窄于 1200px 时折叠（由全局布局管理器执行，插件只声明需求）
      sidebar: { side: 'left', width: 280, collapsible: true, collapseBelow: 1280, isAvailable: ({ post, settings }) => collectionNavAvailable(post, settings) } },
  ],
  postActions: [
    {
      id: 'collection',
      order: 10,
      labelKey: 'nav.navigation',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5"/></svg>',
      component: CollectionNav,
      when: { capability: 'getCollections' },
      isAvailable: ({ post, settings }) => collectionNavAvailable(post, settings),
    },
  ],
  // 文章页布局让位：core 合并插件 body class
  postBodyClass: ({ post, settings }) => {
    const nav = settings?.post?.postCollectionNav;
    return collectionNavAvailable(post, settings) && nav?.alwaysCollapsed !== true
      ? 'has-collection-nav'
      : undefined;
  },
  critical: {
    post: collectionNavCritical,
  },
  // The sidebar CSS only applies when collections data is available.
  criticalWhen: { capability: 'getCollections' },
  changeInterpreters: [collectionsChangeInterpreter],
  settingsSchema: ['magazine'],
};

export default magazine;
