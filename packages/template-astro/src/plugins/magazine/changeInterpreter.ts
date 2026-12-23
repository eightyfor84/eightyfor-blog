/**
 * magazine 插件 — 文件变化解释器（合集活动）
 *
 * 把 data/collections.yml 的变化理解为主页 activity 条目（与原生 app/post/delete
 * 并列，不单独成块）。合集 UI 属于 magazine 层：magazine 禁用 → 解释器不注册 →
 * 活动项与页面一起消失。
 *
 * 内容级 diff（消费 adapter 的 YAML-as-DataSource 通道）：
 * collections.yml 是整文件变化（单文件），M 不代表合集一定变了——可能是改导航
 * 配置/调整顺序/加注释。解释器用 ctx.yamlFileChanges 对比，只有真正新增或修改的
 * 合集才进入 activity：
 *   - 新增（旧版无此合集）   → "新增合集 <name>"（New collection）
 *   - 修改（内容变化）       → "更新合集 <name>"（Updated collection）
 *   - 未变/删除/仅配置或顺序变化 → 不报
 * 无旧版可对比时保守回退：A（文件整体新增）→ 当前合集全当新增；M → 不报。
 */
import type { PluginChangeInterpreter, ChangedFile, ActivityItem, ChangeInterpreterCtx } from '../types';
import { buildLocalizedPath } from '../../utils/routing/routeLocale';
import { assignCollectionSlugs, slugifyCollectionName } from '@chronicle/shared/src/collections';
import { normalizePostLocale } from '@chronicle/shared/src/translations';

const DISPLAY_LIMIT = 2;

/** 合集唯一键：name（视为唯一） */
function collectionKey(col: any): string {
  return String(col?.name || '').trim();
}

/** 归一化合集列表：yaml 结构可能是裸数组或 { collections: [...] } 对象 */
function asCollectionList(value: unknown): any[] | null {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value && typeof value === 'object' && Array.isArray((value as any).collections)) {
    return (value as any).collections.filter(Boolean);
  }
  return null;
}

/** 回退读取 dataSource 当前合集（git 不可读/adapter 未提供时） */
function currentFromDataSource(dataSource: ChangeInterpreterCtx['dataSource']): any[] {
  try {
    return asCollectionList((dataSource.getCollections?.() as any) || []) ?? [];
  } catch {
    return [];
  }
}

export const collectionsChangeInterpreter: PluginChangeInterpreter = {
  match: 'data/plugins/collections/content.yml',

  interpret(changes: ChangedFile[], ctx: ChangeInterpreterCtx): ActivityItem[] {
    const { dataSource, t = (k: string) => k, locale = 'zh-CN', yamlFileChanges = [] } = ctx;
    const touched = changes.filter((c) => c.status === 'A' || c.status === 'M');
    if (!touched.length) return [];

    const change = yamlFileChanges.find((c) => c.path === 'data/plugins/collections/content.yml');
    const current = asCollectionList(change?.current) ?? currentFromDataSource(dataSource);
    const previous = asCollectionList(change?.previous);
    if (!current.length) return [];

    // Activity links go to the nested collection page, matching the magazine UI.
    const collectionPath = buildLocalizedPath(locale, '/collection');
    const slugByName = new Map(
      assignCollectionSlugs({ collections: current }).map((entry) => [entry.name, entry.slug]),
    );
    const makeItem = (col: any, isNew: boolean): ActivityItem | null => {
      const name = collectionKey(col);
      if (!name) return null;
      const slug = slugByName.get(name) || slugifyCollectionName(name);
      const localeKey = normalizePostLocale(locale);
      const localizedName = (localeKey && col?.i18n?.[localeKey]?.name) || name;
      return {
        tone: 'collection',
        label: isNew ? t('home.newCollection') : t('home.updatedCollection'),
        title: localizedName,
        href: `${collectionPath}/${encodeURIComponent(slug)}`,
        image: typeof col?.cover === 'string' && col.cover.trim() ? col.cover.trim() : undefined,
      };
    };

    // 有旧版可对比：新增/修改才进 activity（未变/删除/仅配置变化不报）
    if (previous !== null) {
      const prevByName = new Map(previous.map((c) => [collectionKey(c), c]));
      const items: ActivityItem[] = [];
      for (const col of current) {
        const name = collectionKey(col);
        if (!name) continue;
        const prev = prevByName.get(name);
        let item: ActivityItem | null = null;
        if (!prev) item = makeItem(col, true);
        else if (JSON.stringify(prev) !== JSON.stringify(col)) item = makeItem(col, false);
        if (item) items.push(item);
      }
      return items.slice(0, DISPLAY_LIMIT);
    }

    // 无旧版：文件整体新增（A）→ 当前合集全当新增；M → 不报
    if (!touched.some((c) => c.status === 'A')) return [];
    return current
      .map((col) => makeItem(col, true))
      .filter((item): item is ActivityItem => Boolean(item))
      .slice(0, DISPLAY_LIMIT);
  },
};
