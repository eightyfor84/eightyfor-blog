import type { PluginManifest } from '../../plugins/types';
import FloatingToc from './FloatingToc.astro';
import TocMenu from './TocMenu.astro';
import { provideToc } from '../../utils/content/tocProvider';

/**
 * Core TOC contribution. TOC is core-owned, but it uses the same rail-slot and
 * corner-action registration contract as plugin contributions. It is registered
 * unconditionally by src/plugins/index.ts and never appears in the plugin list.
 */
export const coreToc: PluginManifest = {
  id: 'core-toc',
  name: 'Core TOC',
  slots: [
    {
      slot: 'post-toc',
      component: FloatingToc,
      order: 10,
      sidebar: {
        side: 'right',
        width: 240,
        collapsible: true,
        collapseBelow: 960,
        mobile: { show: false },
        isAvailable: ({ toc, settings }) =>
          Array.isArray(toc) && toc.length > 0 &&
          settings?.post?.postTocEnabled !== false &&
          settings?.post?.postToc?.tocFloat !== false,
      },
    },
  ],
  postActions: [
    {
      id: 'toc',
      order: 20,
      labelKey: 'inblog.toc-title',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/></svg>',
      component: TocMenu,
      isAvailable: ({ toc, settings }) =>
        Array.isArray(toc) && toc.length > 0 &&
        settings?.post?.postTocEnabled !== false &&
        settings?.post?.postToc?.mobileTocControl !== false,
      props: ({ toc }) => ({ toc: toc || [] }),
    },
  ],
  tocProvider: provideToc,
};

export default coreToc;
