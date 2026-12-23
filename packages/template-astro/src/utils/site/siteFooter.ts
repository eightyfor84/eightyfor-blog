import { buildLocalizedPath } from '../routing/routeLocale';
import { withBase } from '../routing/basePath';

export interface FooterLink {
  label: string;
  href: string;
  attrs: Record<string, string>;
}

export type FooterLinkTarget = 'external' | 'page' | 'post';

export interface FooterLinkConfig {
  label: string;
  /** Optional localized labels keyed by content locale (en, zh-CN, ...). */
  labels?: Record<string, string>;
  target: FooterLinkTarget;
  /** External URL, page id or post id, depending on `target`. */
  value: string;
  /** Only meaningful for external links; internal links stay in the tab. */
  newTab?: boolean;
}

export interface FooterLinkSource {
  /** New 4.x footer config from data/footer.yml. */
  footerLinks?: FooterLinkConfig[];
  profile?: {
    links?: Array<{ label: string; url: string }>;
  } | null;
  pages?: Array<{ id: string; title?: string }>;
  posts?: Array<{ id: string; title?: string }>;
  settings?: { siteName?: string } | null;
  featureFlags?: Record<string, boolean>;
  locale: string;
  t: (key: string) => string;
}

/**
 * Site links shared by the home card footer and the compact site-wide footer.
 * Separators are rendered only *between* items, so disabling any item never
 * leaves a dangling "·".
 */
export function buildSiteFooterLinks({
  footerLinks,
  profile,
  pages = [],
  posts = [],
  featureFlags = {},
  locale,
  t,
}: FooterLinkSource): FooterLink[] {
  // RSS is enabled independently of custom footer links and always leads the
  // bottom bar.
  const rssLink: FooterLink | null = featureFlags?.rss !== false
    ? {
        label: t('home.rssSubscribe'),
        href: withBase('/rss.xml'),
        attrs: {
          rel: 'alternate nofollow',
          type: 'application/rss+xml',
          target: '_blank',
          title: t('home.rssSubscribe'),
        },
      }
    : null;

  // 4.x: footer links are fully user-defined. Invalid targets are skipped
  // rather than emitting a dead link.
  if (footerLinks) {
    const pagesById = new Map(pages.map((page) => [page.id, page]));
    const postIds = new Set(posts.map((post) => post.id));
    const links: FooterLink[] = [];
    if (rssLink) links.push(rssLink);
    for (const link of footerLinks) {
      const localized = link.labels && typeof link.labels === 'object'
        ? link.labels[locale] || link.labels[locale === 'zh-CN' ? 'zh' : locale]
        : '';
      const label = String(localized || link.label || '').trim();
      const value = String(link.value || '').trim();
      if (!label || !value) continue;
      if (link.target === 'external') {
        if (!/^(https?:\/\/|mailto:)/i.test(value)) continue;
        if (rssLink && value === rssLink.href) continue;
        links.push({
          label,
          href: value,
          attrs: link.newTab === false
            ? {}
            : { target: '_blank', rel: 'noopener noreferrer' },
        });
        continue;
      }
      if (link.target === 'page') {
        const page = pagesById.get(value);
        if (!page) continue;
        const route = `/p/${value}`;
        links.push({ label, href: buildLocalizedPath(locale, route), attrs: {} });
        continue;
      }
      if (link.target === 'post') {
        if (!postIds.has(value)) continue;
        links.push({ label, href: buildLocalizedPath(locale, `/post/${value}`), attrs: {} });
      }
    }
    return links;
  }

  const aboutPage = pages.find((page) => page.id === 'about');
  const privacyPage = pages.find((page) => page.id === 'privacy');
  return [
    ...(rssLink ? [rssLink] : []),
    ...(aboutPage
      ? [{ label: t('nav.about'), href: buildLocalizedPath(locale, '/p/about'), attrs: {} }]
      : []),
    ...(privacyPage
      ? [{ label: privacyPage.title || 'Privacy', href: buildLocalizedPath(locale, '/p/privacy'), attrs: {} }]
      : []),
  ];
}
