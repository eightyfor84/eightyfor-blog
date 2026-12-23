import { buildLocalizedPath } from '../routing/routeLocale';
import { SUMMARY_MAX_LEN } from '@chronicle/shared/src/utils/summary';

/** Strip HTML/entities from a post summary for the recent-posts card. */
export function toPlainText(input: unknown): string {
  return String(input || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickSummary(post: any, t: (key: string) => string): string {
  const raw = post?.summary || post?.excerpt || post?.description || post?.content || post?.html || '';
  const text = toPlainText(raw);
  if (!text) return t('home.noSummary');
  // The card clamps to two lines visually; keep the data near the first
  // paragraph's character budget.
  return text.slice(0, SUMMARY_MAX_LEN) + (text.length > SUMMARY_MAX_LEN ? '…' : '');
}

export function normalizeTag(tag: unknown): string {
  return String(tag || '')
    .trim()
    .replace(/^#+/, '')
    .toLowerCase();
}

export function isFeaturedTag(tag: unknown): boolean {
  const normalized = normalizeTag(tag);
  return normalized === 'featured' || normalized === '精选';
}

/**
 * Featured flag for a post.
 *
 * `featured: true` is the source of truth (the index and local-fs adapter fold
 * the legacy featured/精选 tag into it); the tag check stays for legacy data
 * that has not been reindexed yet.
 */
export function isFeaturedPost(post: any): boolean {
  if (post?.featured === true) return true;
  return Array.isArray(post?.tags) && post.tags.some(isFeaturedTag);
}

export function canonicalTag(tag: unknown): string {
  return isFeaturedTag(tag) ? 'featured' : normalizeTag(tag);
}

export function safeDateValue(value: unknown): Date {
  const date = new Date(String(value || ''));
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

export function formatHomeDate(
  date: Date,
  locale: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  });
}

export function postUrl(locale: string, postId: string): string {
  return buildLocalizedPath(locale, `/post/${encodeURIComponent(postId)}`);
}
