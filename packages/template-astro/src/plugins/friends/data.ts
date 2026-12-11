/** Friends plugin data/settings provider. */
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { getDataContext, type PluginDataHooks } from '../../data/pluginHooks';
import { loadMergedSiteConfig } from '../../utils/pluginConfigs';

function loadProfiles(dir: string): Record<string, any> {
  try {
    const raw = YAML.parse(fs.readFileSync(path.join(dir, 'profile.yml'), 'utf-8')) || {};
    const profiles = raw.profiles && typeof raw.profiles === 'object' && !Array.isArray(raw.profiles)
      ? raw.profiles
      : raw.name ? { site: { ...raw, kind: raw.kind || 'person', id: 'site' } } : {};
    const avatarDir = path.join(dir, 'avatar');
    const exts = /\.(jpg|jpeg|png|gif|webp|avif|svg)$/i;
    for (const [id, profile] of Object.entries(profiles as Record<string, any>)) {
      if (!profile || typeof profile !== 'object' || profile.avatar) continue;
      try {
        const files = fs.readdirSync(avatarDir);
        const direct = files.find((file) => exts.test(file) && path.parse(file).name === id);
        if (direct) profile.avatar = `/data/avatar/${direct}`;
      } catch { /* no avatar directory */ }
    }
    return profiles;
  } catch { return {}; }
}

function resolveAssetUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('asset://')) return '/assets/' + url.slice(8);
  if (url.startsWith('post://')) return '/posts/' + url.slice(7);
  return url;
}

function readFriends(dir?: string): { cards: unknown[]; globalStyle: string | null } {
  const baseDir = dir || getDataContext().dataDir || path.resolve(process.cwd(), 'data');
  const group = loadMergedSiteConfig(baseDir).friends;
  const raw = group && typeof group === 'object' ? group : {};
  const profiles = loadProfiles(baseDir);
  const cards = (Array.isArray(raw.cards) ? raw.cards : []).map((card: any) => {
    const profile = card?.profile ? profiles[String(card.profile)] : null;
    const resolved = profile ? {
      ...profile,
      ...card,
      name: card.name || profile.name,
      avatar: card.avatar || profile.avatar,
      link: card.link || profile.link,
      intro: card.intro || profile.bio,
    } : card;
    return {
      ...resolved,
      link: String(resolved?.link || resolved?.homeUrl || ''),
      avatar: resolveAssetUrl(String(resolved?.avatar || '')),
    };
  });
  return { cards, globalStyle: raw.globalStyle ?? raw.friendsGlobalStyle ?? null };
}

function enrichSettings(settings: Record<string, any>): void {
  const { cards, globalStyle } = readFriends();
  settings.friendsCards = cards;
  settings.friendsGlobalStyle = globalStyle || '';
}

/**
 * A friend's story is an ordinary post — it is already in the search index.
 * What is missing is the edge from the card to that post: the friend's name
 * lives in profile.yml, not in the article. This exposes name (and any
 * `aliases`) as extra search terms for the referenced post id.
 *
 * Exported with an explicit data dir so the build can fold these terms into
 * `full_index.json` instead of inlining them into every page.
 */
export function readFriendStoryTerms(dir?: string): Record<string, string[]> {
  const { cards } = readFriends(dir);
  const out: Record<string, string[]> = {};
  for (const card of cards as any[]) {
    const postId = String(card?.storyPostId || '').trim();
    if (!postId) continue;
    const terms = [
      card?.name,
      ...(Array.isArray(card?.aliases) ? card.aliases : []),
    ]
      .map((term) => String(term || '').trim())
      .filter(Boolean);
    if (!terms.length) continue;
    out[postId] = [...new Set([...(out[postId] || []), ...terms])];
  }
  return out;
}

function getPostSearchTerms(): Record<string, string[]> {
  return readFriendStoryTerms();
}

export const friendsDataHooks: PluginDataHooks = { enrichSettings, getPostSearchTerms };
