// ── 插件注册表（构建期静态收集）────────────────────────────
// 主板路由壳经 getPluginPage / getPluginSlots 查表渲染。
// 注册发生在 src/plugins/index.ts（静态 import 各插件 manifest）。
import type { PluginManifest, PluginSlotContribution, PluginChangeInterpreter, ChangedFile, ActivityItem, ChangeInterpreterCtx, PluginPostTypeContribution, PluginPostAction, PluginPostContext, PluginTocContext, PluginPageContribution } from './types';
export type { PluginManifest, ActivityItem, ChangedFile, ChangeInterpreterCtx, PluginPostTypeContribution } from './types';
import type { DataSource } from '../data/types';
import { registerDataHooks } from '../data/pluginHooks';
import { claimPluginRoute } from '@chronicle/shared/src/pluginRoutes';

/** 槽位门控评估上下文（主板页面传入；不传 = 不过滤，全量返回） */
export interface SlotGateCtx {
  /** 站点 featureFlags（site.yml featureFlags 段，opt-out 语义） */
  featureFlags?: Record<string, boolean>;
  /** 当前 DataSource 适配器（capability 探测：方法存在性） */
  dataSource?: DataSource;
}

/** 侧栏按页面实点收拢：附加该页内容上下文，供 sidebar.isAvailable 使用。 */
export interface RailGateCtx extends SlotGateCtx {
  post?: any;
  postId?: string;
  settings?: Record<string, any>;
  toc?: any[];
}

function sidebarAvailable(meta: any, ctx?: RailGateCtx): boolean {
  if (!meta || typeof meta.isAvailable !== 'function') return true;
  return meta.isAvailable({
    post: ctx?.post,
    postId: ctx?.postId,
    dataSource: ctx?.dataSource,
    settings: ctx?.settings,
    toc: ctx?.toc,
  });
}

/** 评估单个槽位的 when 条件；无 when 恒通过 */
/** 已注册插件声明提供的能力集合（禁用/删除 → 不注册 → 能力消失） */
const providedCapabilities = new Set<string>();

/** 槽位唯一性索引：slot + position → 已注册插件 id
 *  唯一语义：置底（bottom）必须唯一——同一 slot 的 bottom 只允许一个组件；
 *  置顶（top）允许多组件（append 排列，不校验）。容器本身（slot 存在与否）由主板决定 */
const uniqueSlots = new Map<string, string>();

/** 页面路由唯一性：route → 插件 id（重复/保留路由 → 构建期报错） */
const claimedPageRoutes = new Map<string, string>();

export function registerPlugin(manifest: PluginManifest): void {
  if (registry.has(manifest.id)) {
    // HMR / 重复 import 时 generated-registry 会再次执行；注册表是模块级
    // 单例，同一 manifest 的重复注册应幂等跳过，而不是中断 dev server。
    // 真正的配置冲突（不同插件抢同一个 bottom 槽位）仍在下面报错。
    return;
  }
  // 置底唯一校验：同一 slot 的 position:'bottom' 只允许一个组件（如 post-end-of-article
  // 置底——重复注册即构建期报错，不静默取首个）；置顶不校验（可多组件）
  for (const s of manifest.slots ?? []) {
    if ((s.position ?? 'top') !== 'bottom') continue;
    const key = `${s.slot}:bottom`;
    const existing = uniqueSlots.get(key);
    if (existing) {
      throw new Error(
        `[plugins] 槽位 ${s.slot} (bottom) 置底唯一冲突：${existing} 与 ${manifest.id} 都注册了——` +
        `置底只允许一个组件`,
      );
    }
    uniqueSlots.set(key, manifest.id);
  }
  // 页面路由断言：一个路由只属于一个插件，且不得覆盖核心路由
  for (const contribution of Object.values(manifest.pages ?? {})) {
    claimPluginRoute(contribution.route, manifest.id, claimedPageRoutes);
    if (contribution.nested && !contribution.nested.component) {
      throw new Error(
        `[plugins] ${manifest.id} declares nested pages for route "${contribution.route}" without a component`,
      );
    }
  }
  registry.set(manifest.id, manifest);
  for (const cap of manifest.provides ?? []) providedCapabilities.add(cap);
  registerDataHooks(manifest.id, manifest.dataHooks);
  indexPostTypes(manifest);
}

function passesWhen(when: PluginSlotContribution['when'], ctx?: SlotGateCtx): boolean {
  if (!when) return true;
  if (when.featureFlag && ctx?.featureFlags?.[when.featureFlag] === false) return false;
  // capability：方法存在 && 有插件提供该能力（数据方声明 provides）——
  // 提供方禁用/删除 → 能力消失 → 消费方自动收敛（无需预知提供方键名/开关）
  if (when.capability &&
      (typeof ctx?.dataSource?.[when.capability] !== 'function' || !providedCapabilities.has(when.capability))) return false;
  return true;
}

const registry = new Map<string, PluginManifest>();


export function getPlugin(id: string): PluginManifest | undefined {
  return registry.get(id);
}

/** 取某插件注册的页面体组件（主板路由壳用）；未注册返回 undefined → 壳渲染空/预设 */
export function getPluginPage(clusterId: string, pageKey: string): any {
  return getPlugin(clusterId)?.pages?.[pageKey]?.component;
}

/** 全部插件注册的页面（动态壳 getStaticPaths 用）：route → 页面体 + 门控 */
export function getAllPluginPages(): { route: string; clusterId: string; pageKey: string; component: any; when?: PluginPageContribution['when'] }[] {
  const out: { route: string; clusterId: string; pageKey: string; component: any; when?: PluginPageContribution['when'] }[] = [];
  for (const plugin of registry.values()) {
    for (const [pageKey, contrib] of Object.entries(plugin.pages ?? {})) {
      out.push({
        route: contrib.route,
        clusterId: plugin.id,
        pageKey,
        component: contrib.component,
        when: contrib.when,
      });
    }
  }
  return out;
}

/** 全部插件的嵌套页（/<lang>/<route>/<slug>/）——主板嵌套壳 getStaticPaths 用 */
export interface PluginNestedPage {
  route: string;
  slug: string;
  clusterId: string;
  pageKey: string;
  component: any;
  when?: PluginPageContribution['when'];
}

export function getAllPluginNestedPages(): PluginNestedPage[] {
  const out: PluginNestedPage[] = [];
  for (const plugin of registry.values()) {
    for (const [pageKey, contribution] of Object.entries(plugin.pages ?? {})) {
      if (!contribution.nested) continue;
      const seen = new Set<string>();
      for (const entry of contribution.nested.subroutes()) {
        const slug = String(entry?.slug ?? '').trim();
        if (!slug) continue;
        if (seen.has(slug)) {
          throw new Error(
            `[plugins] ${plugin.id} declares nested slug "${slug}" twice for route "${contribution.route}"`,
          );
        }
        seen.add(slug);
        out.push({
          route: contribution.route,
          slug,
          clusterId: plugin.id,
          pageKey,
          component: contribution.nested.component,
          when: contribution.when,
        });
      }
    }
  }
  return out;
}

/** 嵌套页查找（主板嵌套壳渲染用） */
export function getPluginNestedPageByRoute(route: string, slug: string): PluginNestedPage | undefined {
  return getAllPluginNestedPages().find((page) => page.route === route && page.slug === slug);
}

/** 页面级门控（featureFlag / capability）——壳的 getStaticPaths 与页面渲染共用 */
export function passesPluginGate(when: PluginPageContribution['when'], ctx?: SlotGateCtx): boolean {
  return passesWhen(when, ctx);
}

/** 按路由段取页面体（动态壳渲染用） */
export function getPluginPageByRoute(route: string): { component: any; when?: { featureFlag?: string } } | undefined {
  for (const plugin of registry.values()) {
    for (const contrib of Object.values(plugin.pages ?? {})) {
      if (contrib.route === route) return { component: contrib.component, when: contrib.when };
    }
  }
  return undefined;
}

/** 取某槽位的贡献组件列表（主板页面槽渲染用）；经 when 门控过滤。
 *  position：可选按位置过滤（'top' | 'bottom'）——top 允许多组件（append 排列），
 *  bottom 唯一（见 getPluginSlot） */
export function getPluginSlots(slot: string, ctx?: SlotGateCtx, position?: 'top' | 'bottom'): any[] {
  const out: { component: any; order: number; index: number }[] = [];
  for (const plugin of registry.values()) {
    for (const s of plugin.slots ?? []) {
      if (s.slot === slot &&
          (position === undefined || (s.position ?? 'top') === position) &&
          passesWhen(s.when, ctx)) {
        out.push({ component: s.component, order: s.order ?? 50, index: out.length });
      }
    }
  }
  // Stable: explicit order first, registration order as the tie-breaker.
  out.sort((a, b) => a.order - b.order || a.index - b.index);
  return out.map((entry) => entry.component);
}

/** 取某槽位的唯一贡献组件（主板槽渲染用；未注册或门控不过 → undefined）。
 *  position 缺省取置顶（兼容旧槽位语义）——bottom 唯一槽位（如 post-end-of-article
 *  置底）注册时已强制唯一（重复注册构建期报错），这里直接返回该组件 */
export function getPluginSlot(slot: string, ctx?: SlotGateCtx, position: 'top' | 'bottom' = 'top'): any {
  const matches: { component: any; order: number; index: number }[] = [];
  for (const plugin of registry.values()) {
    for (const s of plugin.slots ?? []) {
      if (s.slot === slot && (s.position ?? 'top') === position && passesWhen(s.when, ctx)) {
        matches.push({ component: s.component, order: s.order ?? 50, index: matches.length });
      }
    }
  }
  matches.sort((a, b) => a.order - b.order || a.index - b.index);
  return matches[0]?.component;
}

/**
 * 取某槽位按插件 id 索引的组件。
 * 适用于由配置显式选择某个贡献方的场景（首页封面来源、插件卡片类型）；
 * 普通槽位继续用 getPluginSlots/getPluginSlot 自动枚举或取首个。
 */
export function getPluginSlotMap(slot: string, ctx?: SlotGateCtx): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [pluginId, plugin] of registry) {
    for (const contribution of plugin.slots ?? []) {
      if (contribution.slot === slot && passesWhen(contribution.when, ctx)) {
        out[pluginId] = contribution.component;
        break;
      }
    }
  }
  return out;
}

/**
 * 文件变化解释：把 git 扫描到的 data/ 变化分发给各插件 changeInterpreter，
 * 汇总为 activity 条目（与原生 app/post/delete 并列，不单独成块）。
 * 插件禁用/删除 → 解释器不注册 → 其数据文件变化不再产生 activity 条目。
 */
export function interpretChanges(changes: ChangedFile[], ctx: ChangeInterpreterCtx): ActivityItem[] {
  const out: ActivityItem[] = [];
  for (const plugin of registry.values()) {
    for (const interpreter of plugin.changeInterpreters ?? []) {
      const matched = changes.filter((c) =>
        typeof interpreter.match === 'string'
          ? c.path === interpreter.match || c.path.startsWith(interpreter.match + '/')
          : interpreter.match(c.path),
      );
      if (matched.length) out.push(...interpreter.interpret(matched, ctx));
    }
  }
  return out;
}

/**
 * 收集某页面类型的插件 critical CSS（如 post 页的合集导航布局偏移规则）。
 * 插件禁用/删除 → 不注册 → 对应 critical 不注入（core 零插件样式）。
 */
export function hasCapability(capability: string): boolean {
  return providedCapabilities.has(capability);
}

/** 文章页左下角动作：过滤 when / isAvailable 后交给 core 统一渲染 */
export function getPluginPostActions(ctx?: PluginPostContext): PluginPostAction[] {
  const gate = {
    featureFlags: ctx?.settings?.featureFlags as Record<string, boolean> | undefined,
    dataSource: ctx?.dataSource,
  };
  const out: PluginPostAction[] = [];
  for (const plugin of registry.values()) {
    for (const action of plugin.postActions ?? []) {
      if (!passesWhen(action.when, gate)) continue;
      if (action.isAvailable && !action.isAvailable(ctx ?? {})) continue;
      out.push(action);
    }
  }
  return out.sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
}

/** Optional TOC provider from the first plugin that declares one; core provides the default. */
export function getPluginTocProvider(): ((ctx: PluginTocContext) => any[]) | undefined {
  for (const plugin of registry.values()) {
    if (plugin.tocProvider) return plugin.tocProvider;
  }
  return undefined;
}

/** 文章页 body class：合并所有插件注册的钩子（去重） */
export function getPluginPostBodyClass(ctx?: PluginPostContext): string {
  const classes = new Set<string>();
  for (const plugin of registry.values()) {
    if (!plugin.postBodyClass) continue;
    const value = plugin.postBodyClass(ctx ?? {});
    if (!value) continue;
    for (const cls of String(value).split(/\s+/)) {
      if (cls) classes.add(cls);
    }
  }
  return [...classes].join(' ');
}

export function getPluginCritical(pageType: string, ctx?: SlotGateCtx): string {
  let out = '';
  for (const plugin of registry.values()) {
    const css = plugin.critical?.[pageType];
    // Capability/feature gated critical: a plugin may ship CSS that only makes
    // sense when its data source is available (e.g. magazine collection nav).
    if (css && passesWhen(plugin.criticalWhen, ctx)) out += css + '\n';
  }
  return out;
}

/** Collect optional head resource hints from enabled plugins for one page. */
export async function getPluginHeadPreloads(
  pageType: string,
  ctx: { settings?: Record<string, any>; locale?: string } = {},
): Promise<import('./types').PluginHeadPreload[]> {
  const out: import('./types').PluginHeadPreload[] = []
  for (const plugin of registry.values()) {
    if (!plugin.headPreloads) continue
    if (!passesWhen(plugin.criticalWhen, { featureFlags: ctx.settings?.featureFlags as Record<string, boolean> | undefined })) continue
    try {
      const hints = await plugin.headPreloads({ page: pageType, ...ctx })
      if (Array.isArray(hints)) out.push(...hints)
    } catch {
      // A hint is an optimization; a broken hint must never fail a page build.
    }
  }
  return out
}

/** 文章类型索引：type → 贡献（构建期收集——插件禁用/删除 → 不在索引 → 类型无匹配） */
const postTypeIndex = new Map<string, PluginPostTypeContribution>();

/** 收集文章类型贡献（registerPlugin 内调用） */
function indexPostTypes(manifest: PluginManifest): void {
  for (const t of manifest.postTypes ?? []) {
    if (!postTypeIndex.has(t.type)) postTypeIndex.set(t.type, t);
  }
}

/** 文章类型是否被某插件匹配（有注册贡献 = 可渲染） */
export function isPostTypeRegistered(type: string): boolean {
  return postTypeIndex.has(type);
}

/** 文章类型的渲染槽位（插件注册的视图槽位名；无匹配 → undefined） */
export function getPostTypeSlot(type: string): string | undefined {
  return postTypeIndex.get(type)?.slot;
}

/** 文章类型的降级目标（插件禁用时降级为；缺省 'article'；无匹配也回 'article'） */
export function getPostTypeFallback(type: string): string {
  const t = postTypeIndex.get(type);
  if (!t) return 'article';
  const fb = t.fallbackType || 'article';
  // 降级类型也无匹配 → 继续降级到 article
  return fb === 'article' || postTypeIndex.has(fb) ? fb : 'article';
}

/** 文章类型的徽章（label + icon；无注册/无徽章 → undefined = 不挂徽章） */
export function getPostTypeBadge(type: string): { label: string; icon?: string } | undefined {
  return postTypeIndex.get(type)?.badge;
}

/** 所有已注册的文章类型徽章（type → badge）：消费者按 type 取图标/文案 */
export function getPostTypeBadges(): Record<string, { label: string; icon?: string }> {
  const out: Record<string, { label: string; icon?: string }> = {};
  for (const [type, contribution] of postTypeIndex) {
    if (contribution.badge) out[type] = contribution.badge;
  }
  return out;
}

/** 文章类型是否忽略 prev/next 导航队列（插件声明 queueIgnored；
 *  无注册/未声明 → false = 参与导航） */
export function isPostTypeQueueIgnored(type: string): boolean {
  return postTypeIndex.get(type)?.queueIgnored === true;
}

/** 全局布局管理器用：按侧汇总插件的栏位声明（宽度取最大，折叠/悬浮取并集）。 */
export interface SidebarDeclaration {
  side: 'left' | 'right';
  width: number;
  collapsible: boolean;
  /** 视口窄于该值时折叠（取各贡献者的最大值）。 */
  collapseBelow: number;
}

export function getSidebarDeclarations(ctx?: RailGateCtx): SidebarDeclaration[] {
  const acc = new Map<'left' | 'right', SidebarDeclaration>();
  for (const plugin of registry.values()) {
    for (const s of plugin.slots ?? []) {
      const meta = (s as any).sidebar;
      if (!meta || (meta.side !== 'left' && meta.side !== 'right')) continue;
      if (!passesWhen(s.when, ctx)) continue;
      if (!sidebarAvailable(meta, ctx)) continue;
      const cur = acc.get(meta.side);
      if (!cur) {
        acc.set(meta.side, {
          side: meta.side,
          width: Number(meta.width) || 0,
          collapsible: meta.collapsible === true,
          collapseBelow: Number(meta.collapseBelow) || 0,
        });
      } else {
        cur.width = Math.max(cur.width, Number(meta.width) || 0);
        cur.collapsible = cur.collapsible && meta.collapsible !== false;
        cur.collapseBelow = Math.max(cur.collapseBelow, Number(meta.collapseBelow) || 0);
      }
    }
  }
  return [...acc.values()];
}

/** 侧栏槽位列表（全局布局管理器/页面渲染用）：按 order 排序，供栏容器逐个渲染。 */
export function getRailSlots(side: 'left' | 'right', ctx?: RailGateCtx): { component: any; order: number; slot: string; mobile?: { show?: boolean; style?: 'card' | 'plain' } }[] {
  const out: { component: any; order: number; slot: string; index: number; mobile?: { show?: boolean; style?: 'card' | 'plain' } }[] = [];
  for (const plugin of registry.values()) {
    for (const s of plugin.slots ?? []) {
      const meta = (s as any).sidebar;
      if (!meta || meta.side !== side) continue;
      if (!passesWhen(s.when, ctx)) continue;
      if (!sidebarAvailable(meta, ctx)) continue;
      out.push({ component: s.component, order: s.order ?? 50, slot: s.slot, index: out.length, mobile: meta.mobile });
    }
  }
  out.sort((a, b) => a.order - b.order || a.index - b.index);
  return out.map(({ component, order, slot, mobile }) => ({ component, order, slot, mobile }));
}
