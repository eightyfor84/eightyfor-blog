/**
 * Source-level site configuration.
 *
 * This file only holds route-level metadata that is not editable in the CMS.
 * Language mode, the default language and enabled packs live in
 * `data/site.yml` under `language` and are managed from the Appearance page.
 */
export interface SiteConfig {
  /** Routes that are emitted once at the deployment root, never per locale. */
  nonLocalizedRoutes: readonly string[];
}

export const siteConfig: SiteConfig = {
  nonLocalizedRoutes: ['/404', '/robots.txt', '/rss.xml', '/sitemap.xml', '/site.webmanifest'],
};
