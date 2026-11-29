import fs from 'node:fs';
import path from 'node:path';
import { getDataContext, type PluginDataHooks } from '../../data/pluginHooks';
import type { PostMeta } from '../../data/types';

type SummaryEntry = {
  summary?: string;
  model?: string;
  locale?: string;
  updatedAt?: string;
  sourceHash?: string;
};

type LocaleSummaries = Record<string, SummaryEntry>;

let cache: { dataDir: string; mtimeMs: number; entries: Record<string, SummaryEntry> } | null = null;

function readSummaries(): Record<string, SummaryEntry> {
  const dataDir = getDataContext().dataDir || path.resolve(process.cwd(), 'data');
  const file = path.join(dataDir, 'ai-enhance', 'summaries.json');
  try {
    const stat = fs.statSync(file);
    if (cache && cache.dataDir === dataDir && cache.mtimeMs === stat.mtimeMs) return cache.entries;
    const entries = JSON.parse(fs.readFileSync(file, 'utf-8')) || {};
    cache = { dataDir, mtimeMs: stat.mtimeMs, entries };
    return entries;
  } catch {
    return {};
  }
}

/**
 * AI-owned post metadata: cached summaries plus translation status.
 *
 * Translation files declare `lang`, `aiTranslated` and `sourceHash`; the index
 * folds them into `lang` / `translations` / `staleTranslations` on the post.
 * Both are exposed here (instead of in core) because they only matter to the AI
 * workflow and the badge it renders.
 */
function enrichPost(post: PostMeta): Partial<PostMeta> | void {
  const entry = readSummaries()[post.id] as SummaryEntry | LocaleSummaries | undefined;
  const summaries: LocaleSummaries = entry && typeof entry === 'object'
    ? ('summary' in entry ? { en: entry as SummaryEntry } : (entry as LocaleSummaries))
    : {};
  const hasSummaries = Object.values(summaries).some((item) => item?.summary);

  const translations = Array.isArray(post.translations) ? post.translations : [];
  const stale = Array.isArray((post as any).staleTranslations)
    ? (post as any).staleTranslations as string[]
    : (post.staleTranslation ? [String(post.lang || '')].filter(Boolean) : []);
  const translation = {
    lang: post.lang || null,
    translations,
    stale,
  };

  if (!hasSummaries && translations.length === 0 && !post.lang) return;
  const extensions = { ...(post.extensions || {}) };
  extensions.ai = {
    ...(extensions.ai as Record<string, unknown> || {}),
    ...(hasSummaries ? { summaries } : {}),
    translation,
  };
  return { extensions };
}

export const aiEnhanceDataHooks: PluginDataHooks = { enrichPost };
