// ── 数据契约（主板）────────────────────────────────────────
// DataSource 接口 = 渲染层与内容源之间的唯一契约（主题视角：最小方法集）。
// 现状实现：LocalFsAdapter（data/ 文件系统）。
// 第三方适配器：实现本接口即可让任意内容源跑这套 UI（见 architecture-positioning.md）。
//
// 能力边界：接口方法均为必选（消费者无空值负担）；第三方适配器对不支持的能力
// 返回空集/空对象即可——消费者按 featureFlags 门控渲染（如评论关闭时不渲染 CommentSection）。
import type { TagMeta } from '@chronicle/shared/src/tags';
import type { FooterLinkConfig } from '../utils/site/siteFooter';

export interface DataSource {
  // ── 标准内容能力（主题所需最小集）──
  /** 已发布文章元数据列表 */
  getPublishedPosts(locale?: string): PostMeta[]
  /** 单篇文章（含正文与编译 HTML） */
  getPostById(id: string, locale?: string): LocalPost | null
  /** 作者资料（头像自动发现） */
  getProfile(): Record<string, unknown>
  /** All profiles keyed by id (site/alice/…), when the adapter supports them. */
  getProfiles?(): Record<string, Record<string, unknown>>
  /** 站点设置（site.yml 归一化） */
  getPublicSettings(): LocalSettings
  /** 文章评论（数据/comments/{id}.json 快照层） */
  getComments(postId: string): ChronicleComment[]
  /** 合集定义（collections.yml）；可按 locale 返回本地化显示名/描述 */
  getCollections(locale?: string): Record<string, unknown>
  /** 合集中按人工顺序展平的帖子 id 列表 */
  getCollectionPostIds(collectionName: string): string[]
  /** 页面元数据（about / legal），不含正文 */
  getPages(locale?: string): PageMeta[]
  /** 单个页面（含正文与编译 HTML）；about 会回退到 data/__about__ */
  getPage(id: string, locale?: string): LocalPage | null
  /** 页脚链接配置（data/footer.yml）；无文件时返回 null（使用兼容回退） */
  getFooterLinks(): FooterLinkConfig[] | null
  /** 标签元数据（data/tags.yml：别名、描述），无文件时为空数组 */
  getTags(): TagMeta[]
  /**
   * Optional: extra search terms per post id (e.g. a friend's name pointing at
   * the story post their card links to). Supplied by a plugin data hook, so it
   * is absent when that plugin is disabled.
   */
  getPostSearchTerms?(): Record<string, string[]>
}

// ── 共享类型 ──────────────────────────────────────────────

export interface PostMeta {
    id: string;
    title: string;
    date: string;
    updatedAt?: string;
    filename: string;
    summary: string;
    /** Social-preview image (frontmatter `image`): absolute URL or /root path. */
    image?: string;
    /** Editorial cover image (frontmatter `cover`): absolute URL, /root path, asset://, or post-relative. */
    cover?: string;
    tags: string[];
    status: string;
    font?: string;
    /** Generic plugin-owned post extensions (e.g. { collections: [{ name, slug, path, primary? }] }) */
    extensions?: Record<string, unknown>;
    /** Featured flag (`featured: true`; the legacy featured/精选 tag is folded in at build time). */
    featured?: boolean;
    /** Content locale of the rendered file (source language or translation). */
    lang?: string;
    /** Source language declared by the post's source file. */
    sourceLang?: string;
    /** Locales with a real translation file (sibling `index.<lang>.md`). */
    translations?: string[];
    /** Rendered from the requested locale's translation file. */
    translated?: boolean;
    /** Fallback to the source language because the translation is missing. */
    untranslated?: boolean;
    /** The translation lags behind the source body (sourceHash mismatch). */
    staleTranslation?: boolean;
    /** The rendered translation file declares `aiTranslated: true`. */
    aiTranslated?: boolean;
    /** Translated display titles keyed by content locale (index metadata). */
    translationTitles?: Record<string, string>;
    /** Translated summaries keyed by content locale. */
    translationSummaries?: Record<string, string>;
    /** Translated tags keyed by content locale. */
    translationTags?: Record<string, string[]>;
    author?: string;
    authors?: string[];
    aiGenerated?: boolean;
    dir: string;
    toc: { id: string; text: string; level: number }[];
    hasHtml?: boolean;
    type?: string;
    slideshow?: any;
}

export interface LocalPost extends PostMeta {
    content: string;
    compiledHtml: string;
}

// ── Pages（about / custom pages）────────────────────────────

export type { PageType, PageVisibility, PageKind } from '@chronicle/shared/src/pages'
import type { PageType, PageVisibility, PageKind } from '@chronicle/shared/src/pages'

export interface PageMeta {
  /** URL id: `about` or `/p/<id>/`. */
  id: string
  title: string
  /** Route family: about singleton, legal page, or generic /p/ page. */
  kind?: PageKind
  type: PageType
  visibility: PageVisibility
  /** Show this page as a top-level header link. */
  nav?: boolean
  /** Header order; lower numbers come first. */
  navOrder?: number
  /** Icon id from the shared nav icon catalog. */
  navIcon?: string
  updatedAt?: string
  summary?: string
  /** Content locale of the rendered/source page. */
  lang?: string
  /** Content locales that have a real translation file. */
  translations?: string[]
}

export interface LocalPage extends PageMeta {
  content: string
  compiledHtml: string
  /** Absolute path of the markdown file. */
  sourcePath: string
  /** The requested locale's translation file was used. */
  translated?: boolean
  /** A different-language file is shown because the translation is missing. */
  untranslated?: boolean
  /** Source language declared by the page, when known. */
  sourceLang?: string
}

export interface CommentConfig {
  backend: '' | 'waline';
  walineServerUrl?: string;
}

/** Post page config (3.1.x) — flat top-level groups from site.yml */
export interface PostPageConfig {
  postMeta?: { metaUpdated?: boolean; metaStats?: boolean; metaAiBadge?: boolean; showTags?: boolean };
  postTocEnabled?: boolean;
  postToc?: { inlineToc?: boolean; tocFloat?: boolean; mobileTocControl?: boolean };
  postRails?: { leftAlwaysFloat?: boolean; rightAlwaysFloat?: boolean };
  postCover?: { list?: boolean; detail?: boolean; collapsed?: boolean };
  postCollectionNavEnabled?: boolean;
  postCollectionNav?: { alwaysCollapsed?: boolean };
  postEndOfArticle?: { relatedPosts?: boolean; prevNext?: boolean; prevNextMode?: 'both' | 'next-only'; prevNextScope?: 'global' | 'collection'; prevNextOrder?: 'asc' | 'desc'; authorCard?: boolean; share?: boolean; shareChannels?: string[] };
  postComments?: { backend?: string; walineServerUrl?: string; attitude?: boolean; showGeoAddress?: boolean; imageUploadEnabled?: boolean; imageUploadEndpoint?: string; imageUploadToken?: string };
}

export interface LocalSettings {
    siteName?: string;
    siteDescription?: string;
    colorScheme?: string;
    lockColorScheme?: boolean;
    colorTint?: 'off' | 'theme' | 'custom';
    colorTintColor?: string;
    colorTintStrength?: number;
    accent?: string;
    background?: unknown;
    backgroundVideo?: string;
    backgroundPoster?: string;
    /** Compressed variants for the bg image, best first (avif > webp > original). */
    backgroundCandidates?: string[];
    /** Compressed variants for the poster, best first (avif > webp > original). */
    backgroundPosterCandidates?: string[];
    backgroundMeta?: string;
    baseColorLight?: string;
    baseColorDark?: string;
    /** @deprecated 旧名——兼容读取 */
    backgroundColorLight?: string;
    backgroundColorDark?: string;
    font?: string;
    fontSources?: Record<string, { family?: string; url?: string }>;
    featureFlags?: Record<string, boolean>;
    friendsCards?: unknown;
    globalStyle?: unknown;
  friendsGlobalStyle?: unknown;
    homepageMode?: string;
    /** Active homepage cover source: auto | theme | custom-html | plugin:<id>. */
    coverDeck?: string;
    /** Merged built-in carousel plugin config and slides. */
    carousel?: Record<string, any>;
    /** @deprecated 3.1.0 — legacy homepage switch; use `cardColumns`. Removal planned for 4.0. */
    singleColumnHomepage?: boolean;
    /** @deprecated 3.1.0 — legacy card visibility; use `cardColumns`. Removal planned for 4.0. */
    cardVisibility?: { author?: boolean; taxonomy?: boolean; activity?: boolean };
    /**
     * Custom homepage columns (3.2): each entry is one column, with an optional
     * relative width and its own ordered card ids. Cards may repeat; when this
     * is present it replaces cardVisibility + singleColumnHomepage.
     */
    cardColumns?: Array<{
      width?: number;
      fullWidth?: boolean;
      maxWidth?: number;
      cards: Array<{ type: string; [key: string]: unknown }>;
    }>;
    /** Overall max width (px) of the homepage card flow, footer included. */
    cardFlowMaxWidth?: number;
    recentUpdates?: { staleDays?: number; aggregateDays?: number };
    gaMeasurementId?: string;
    /** 3.1.x — analytics backend config (site.yml analytics: block). */
    analytics?: Record<string, any>;
    icpNumber?: string;
    defaultPerformanceMode?: string;
    comment?: CommentConfig;
    /** 3.1.x — nested post-page config (data/site.yml post: block). */
    post?: PostPageConfig;
    // Feature toggles
    friendsPage?: boolean;
    rss?: boolean;
    searchSuggestions?: boolean;
    globalSearch?: boolean;
    fullTextSearch?: boolean;
    comments?: boolean;
}

export interface ChronicleComment {
  id: string;
  author: string;
  email?: string;
  website?: string;
  content: string;
  date: string;
  /** Flat parent reference — null for top-level, commentId for replies (Staticman format). */
  parent?: string | null;
  /** Root comment ID of this thread. Set at creation, never changes. */
  rootId?: string;
  /** Only on approved comments — hide from public display. Default false. */
  hidden?: boolean;
  /** 3.1.x — commenter geo address (country/province), never the raw IP. */
  location?: string;
}

export interface CommentTreeNode extends ChronicleComment {
  replies: CommentTreeNode[];
}
