/**
 * Collections plugin data provider.
 * Owns collections.yml parsing, post memberships and post ordering. Core only
 * sees the generic DataSource hooks registered through the manifest.
 *
 * Membership is many-to-many: a post can appear in several collections, and
 * each membership keeps its group path. `primary: true` on a collection marks
 * the one consumers use when they need a single collection context.
 */
import fs from 'node:fs';
import path from 'node:path';
import { getDataContext, type PluginDataHooks } from '../../data/pluginHooks';
import { pruneGhostNodes } from '../../data/postSource';
import { loadMergedSiteConfig } from '../../utils/site/pluginConfigs';
import type { PostMeta } from '../../data/types';
import type { CollectionMembership } from '@chronicle/shared/src/postIndex';
import { normalizePostLocale } from '@chronicle/shared/src/translations';
import { withBase } from '../../utils/routing/basePath';

interface CollectionLocalization {
  name?: string;
  description?: string;
}

interface CollectionEntry {
  name: string;
  description?: string;
  slug?: string;
  cover?: string;
  /** Localized name/description keyed by content locale (`en`, `zh-CN`). */
  i18n?: Record<string, CollectionLocalization>;
  /** Resolved display name for the requested locale (or the canonical name). */
  displayName?: string;
  /** Resolved display description for the requested locale. */
  displayDescription?: string;
  /** The default collection when a post belongs to several. */
  primary?: boolean;
  /** The series is finished (shown as a badge). */
  completed?: boolean;
  /** CMS insertion side for new posts: 'end' (default) or 'start'. */
  appendMode?: 'end' | 'start';
  nodes?: any[];
}

interface CollectionData {
  collections: CollectionEntry[];
  byPost: Map<string, CollectionMembership[]>;
}

let cache: CollectionData | null = null;
let cacheMtime = 0;

function dataDir(): string {
  return getDataContext().dataDir || path.resolve(process.cwd(), 'data');
}

function resolveAssetUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('asset://')) return withBase('/assets/' + encodeURI(url.slice(8)));
  if (url.startsWith('post://')) return '/posts/' + url.slice(7);
  return url;
}

function walk(
  nodes: any[] | undefined,
  collection: CollectionEntry,
  parents: string[],
  byPost: Map<string, CollectionMembership[]>,
) {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!node) continue;
    if (node.type === 'post' && node.id) {
      const id = String(node.id);
      const membership: CollectionMembership = {
        name: collection.name,
        path: parents.length
          ? `${collection.name} / ${parents.join(' / ')}`
          : collection.name,
      };
      if (collection.slug) membership.slug = collection.slug;
      if (collection.primary) membership.primary = true;
      const existing = byPost.get(id);
      if (existing) existing.push(membership);
      else byPost.set(id, [membership]);
    }
    if (node.type === 'group' && Array.isArray(node.children)) {
      walk(node.children, collection, [...parents, node.title || 'Untitled'], byPost);
    }
  }
}

function load(): CollectionData {
  const dir = dataDir();
  const file = path.join(dir, 'plugins', 'collections', 'content.yml');
  const legacy = path.join(dir, 'collections.yml');
  const source = fs.existsSync(file) ? file : legacy;
  let mtime = 0;
  try {
    mtime = fs.statSync(source).mtimeMs;
    if (cache && cacheMtime === mtime) return cache;
  } catch {
    cache = { collections: [], byPost: new Map() };
    cacheMtime = 0;
    return cache;
  }

  let collections: CollectionEntry[] = [];
  try {
    const group = loadMergedSiteConfig(dir).collections;
    const list = group && typeof group === 'object' ? group.collections : [];
    if (Array.isArray(list)) {
      collections = list.filter(Boolean).map((c: any) => {
        const appendMode = c.appendMode === 'start' ? 'start' : 'end';
        const i18n: Record<string, CollectionLocalization> = {};
        if (c.i18n && typeof c.i18n === 'object' && !Array.isArray(c.i18n)) {
          for (const [locale, value] of Object.entries(c.i18n)) {
            const key = normalizePostLocale(locale);
            if (!key || !value || typeof value !== 'object') continue;
            const loc = value as Record<string, unknown>;
            i18n[key] = {
              ...(loc.name ? { name: String(loc.name) } : {}),
              ...(loc.description ? { description: String(loc.description) } : {}),
            };
          }
        }
        return {
          ...c,
          name: String(c.name || ''),
          description: String(c.description || ''),
          slug: String(c.slug || ''),
          cover: resolveAssetUrl(String(c.cover || '')),
          nodes: Array.isArray(c.nodes) ? c.nodes : [],
          ...(Object.keys(i18n).length ? { i18n } : {}),
          ...(c.primary === true ? { primary: true } : {}),
          ...(c.completed === true ? { completed: true } : {}),
          appendMode,
        };
      });
    }
  } catch {
    collections = [];
  }

  const byPost = new Map<string, CollectionMembership[]>();
  for (const collection of collections) {
    if (collection.name) walk(collection.nodes, collection, [], byPost);
  }

  cache = { collections, byPost };
  cacheMtime = mtime;
  return cache;
}

function getCollections(locale?: string): Record<string, unknown> {
  const contentLocale = normalizePostLocale(locale);
  const collections = load().collections.map((collection) => {
    const localized = contentLocale ? collection.i18n?.[contentLocale] : undefined;
    return {
      ...collection,
      // A post node whose file is gone cannot be opened; drop it (and groups
      // it emptied) so the tree never links to a 404. The collection itself
      // stays listed.
      nodes: pruneGhostNodes(collection.nodes, dataDir()),
      displayName: localized?.name || collection.name,
      displayDescription: localized?.description || collection.description || '',
    };
  });
  return { collections };
}

function getCollectionPostIds(collectionName: string): string[] {
  const collection = load().collections.find(
    (item) => String(item.name || item.slug || '') === collectionName,
  );
  if (!collection) return [];
  const ids: string[] = [];
  const visit = (nodes: any[]) => {
    for (const node of nodes || []) {
      if (node?.type === 'post' && node.id) ids.push(String(node.id));
      if (node?.type === 'group') visit(node.children);
    }
  };
  visit(collection.nodes || []);
  return ids;
}

function enrichPost(post: PostMeta): Partial<PostMeta> {
  const memberships = load().byPost.get(String(post.id));
  const extensions = { ...(post.extensions || {}) };
  if (!memberships || memberships.length === 0) {
    delete extensions.collections;
    return { extensions };
  }
  // Many-to-many: keep every membership, collections.yml order preserved.
  extensions.collections = memberships;
  return { extensions };
}

function enrichSettings(settings: Record<string, any>): void {
  const group = loadMergedSiteConfig(dataDir()).collections;
  const nav = group?.post?.collectionNav && typeof group.post.collectionNav === 'object'
    ? group.post.collectionNav
    : {};
  settings.post = settings.post || {};
  settings.post.postCollectionNav = {
    alwaysCollapsed: false,
    ...(settings.post.postCollectionNav || {}),
    ...nav,
  };
  settings.post.postCollectionNavEnabled = nav.enabled !== false;
}

export const collectionDataHooks: PluginDataHooks = {
  getCollections,
  getCollectionPostIds,
  enrichPost,
  enrichSettings,
};
