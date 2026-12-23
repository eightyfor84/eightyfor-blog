/** Comments plugin data provider. */
import fs from 'node:fs';
import path from 'node:path';
import { getDataContext, type PluginDataHooks } from '../../data/pluginHooks';
import { loadMergedSiteConfig } from '../../utils/site/pluginConfigs';
import type { ChronicleComment } from '../../data/types';

function getComments(postId: string): ChronicleComment[] {
  const dir = getDataContext().dataDir || path.resolve(process.cwd(), 'data');
  const file = path.join(dir, 'comments', `${postId}.json`);
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const COMMENT_DEFAULTS = {
  backend: '',
  walineServerUrl: '',
  attitude: true,
  showGeoAddress: true,
  imageUploadEnabled: false,
  imageUploadEndpoint: '',
  imageUploadToken: '',
};

function enrichSettings(settings: Record<string, any>): void {
  const dir = getDataContext().dataDir || path.resolve(process.cwd(), 'data');
  const raw = loadMergedSiteConfig(dir);
  const group = raw.comments && typeof raw.comments === 'object' ? raw.comments : {};
  const legacy = raw.post && typeof raw.post === 'object' ? raw.post.comments : undefined;
  settings.post = settings.post || {};
  settings.post.postComments = {
    ...COMMENT_DEFAULTS,
    ...(legacy && typeof legacy === 'object' ? legacy : {}),
    ...group,
  };
}

export const commentsDataHooks: PluginDataHooks = { getComments, enrichSettings };
