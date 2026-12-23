import type { APIRoute } from 'astro';
import { dataSource } from '../data';
import { getAllPluginPages, getAllPluginNestedPages, passesPluginGate } from '../plugins';
import { activeLocalePacks, getSiteBasePath, languageMode } from '../utils/routing/routeLocale';

export const prerender = true;

/**
 * sitemap.xml — SSG-generated. Base URL comes from the deploy-time astro `site`
 * config; without a configured origin the urlset is empty.
 * Plugin routes are added dynamically; disabled/deleted plugins are not listed.
 */
export const GET: APIRoute = async ({ site }) => {
  const siteBase = getSiteBasePath().replace(/\/+$/, '');
  const base = site ? site.origin + siteBase : '';
  const posts = dataSource.getPublishedPosts() as any[];

  const escapeXml = (s: unknown) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

  const urls: string[] = [];
  if (base) {
    const aboutVisible = (dataSource.getPages() as any[])
      .some((page) => page.id === 'about' && page.visibility === 'visible');
    const corePages = ['', '/blogs', ...(aboutVisible ? ['/p/about'] : [])];
    const pluginRoutes = getAllPluginPages().map((p) => '/' + p.route);
    const nestedPluginRoutes = getAllPluginNestedPages()
      .filter((page) => passesPluginGate(page.when, { dataSource }))
      .map((page) => '/' + page.route + '/' + encodeURIComponent(page.slug));
    const pages = [...corePages, ...pluginRoutes, ...nestedPluginRoutes];

    const addForPrefix = (prefix: string, path: string, lastmod?: string) => {
      const normalized = path === '' ? '/' : path;
      const loc = escapeXml(base + prefix + normalized);
      urls.push('  <url><loc>' + loc + '</loc>' + (lastmod ? '<lastmod>' + lastmod + '</lastmod>' : '') + '</url>');
    };

    const prefixes = languageMode === 'multi'
      ? activeLocalePacks.map((locale) => `/${locale.segment}`)
      : [''];

    for (const prefix of prefixes) {
      for (const p of pages) addForPrefix(prefix, p);
      for (const post of posts) {
        const lastmod = String(post.updatedAt || post.date || '').slice(0, 10);
        addForPrefix(prefix, '/post/' + encodeURIComponent(post.id), lastmod);
      }
      const customPages = (dataSource.getPages() as any[])
        .filter((page) => page.id !== 'about' && page.visibility === 'visible' && page.kind !== 'legal');
      for (const page of customPages) {
        const lastmod = String(page.updatedAt || '').slice(0, 10);
        addForPrefix(prefix, '/p/' + encodeURIComponent(page.id), lastmod);
      }
      const legalPages = (dataSource.getPages() as any[])
        .filter((page) => page.kind === 'legal' && page.visibility === 'visible');
      for (const page of legalPages) {
        const lastmod = String(page.updatedAt || '').slice(0, 10);
        addForPrefix(prefix, '/legal/' + encodeURIComponent(page.id), lastmod);
      }
    }
  }

  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.join('\n') + '\n'
    + '</urlset>\n';

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml' },
  });
};
