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

function readFriends(): { cards: unknown[]; globalStyle: string | null } {
  const dir = getDataContext().dataDir || path.resolve(process.cwd(), 'data');
  const group = loadMergedSiteConfig(dir).friends;
  const raw = group && typeof group === 'object' ? group : {};
  const profiles = loadProfiles(dir);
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
      avatar: resolveAssetUrl(String(resolved?.avatar || '')),
    };
  });
  return { cards, globalStyle: raw.friendsGlobalStyle ?? null };
}

function enrichSettings(settings: Record<string, any>): void {
  const { cards, globalStyle } = readFriends();
  settings.friendsCards = cards;
  settings.friendsGlobalStyle = globalStyle || '';
}

export const friendsDataHooks: PluginDataHooks = { enrichSettings };
