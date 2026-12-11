# Changelog

All notable changes to Chronicle. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
this project aims to follow [Semantic Versioning](https://semver.org/).

Downstream repos: `npm run update` merges `upstream/main` into your branch and keeps `data/` and
`.chronicle/` untouched, so treat this file as the list of framework changes you receive.

## [Unreleased]

## [4.0.4] - 2026-12-11

### Added

- **Build profiling** (`--profile`): per-phase and per-hook timings, printed as a table and written to `.chronicle/build-profile.json`. Off by default; with the flag off the emitted site is byte-identical.
- **No-op builds**: `chronicle-gen build` hashes `data/` plus framework sources and exits in ~40 ms when the target is up to date (`--force` overrides).
- **Critical-CSS gate** (`npm run check:critical`): renders each page type with and without the async bundles and reports every above-the-fold box that moves; the acceptance test for deferred component CSS.
- **Friends cards** redesigned: content-driven heights, clamped intros, 16 px radius, accent ring for featured cards, story link as a text link with an arrow, accent-tinted placeholder for missing avatars, and the friend's domain beside the name (wraps instead of truncating).

### Changed

- **Deferred component CSS** (`DEFER_COMPONENT_CSS`, `CHRONICLE_DEFER_CSS=0` restores blocking): `chr-core` / `chr-page` / `chronicle-markdown` leave the critical path. Demo home FCP 1572 → 464 ms, LCP 1572 → 672 ms (Slow 4G + 4× CPU, n=8); CLS 0.0064 / 0.0089 / 0.0033 and pixel-identical output across 24 page × width × colour-scheme pairs.
- **Asset sync once per build** instead of once per Rollup environment (4.3 s → 0.83 s); shared HTML store for the rewriting hooks; bounded image concurrency.
- **Wide tables** grow to their natural width (capped at 1000 px) inside a scroll container with reserved scrollbar space, instead of squeezing columns; cell font-size stays `0.9em`.
- Friends settings read `globalStyle` first, with `friendsGlobalStyle` as the legacy fallback.

### Fixed

- Critical CSS now mirrors the metric-compatible fallback stack, `h1`/`h2` line-height, inline-code metrics, the mobile `post-meta` gap and the mobile nav rules; the first paint no longer re-flows when the bundles land.
- `storyPostId`/legacy `homeUrl` cards open their site and show the domain chip.
- `site.webmanifest` no longer overwritten by an early asset sync; `prune-orphan-css` no longer deletes every `chr-*` bundle.


### Added

- **Build profiling** — `chronicle-gen build --profile` times every build phase
  (content-model preflight, the Astro spawn, output sync) and every integration
  and Vite lifecycle hook, prints an aligned table with percentages, and writes
  `.chronicle/build-profile.json` for before/after comparison. Each post-process
  hook prints one line as it finishes, so the previously opaque build tail is
  now visible while it runs. Off by default: without the flag every helper is a
  no-op and `withBuildProfile()` returns its input untouched, which keeps the
  emitted site byte-identical.
- **Phase progress** — builds now print `▸ 1/3 content-model preflight`,
  `▸ 2/3 astro build`, `▸ 3/3 sync output` before each stage instead of a single
  "Building in:" line.
- **Deferred component CSS** (`DEFER_COMPONENT_CSS`, on by default;
  `CHRONICLE_DEFER_CSS=0` restores blocking). Component stylesheets
  (`chr-core`, `chr-page`, `chronicle-markdown`) leave the critical path so the
  inlined critical CSS paints first. Demo, Slow 4G + 4× CPU, cache cleared,
  n=8, median: home FCP **1572 → 464 ms**, LCP **1572 → 672 ms**; blogs
  1612 → 540 / 768; post 1748 → 536 / 916. The shift while the bundles land
  stays inside the "good" bucket: CLS **0.0061** (home), 0.0089 (blogs),
  0.0033 (post). Settled rendering is pixel-identical to blocking — 24
  page × width × colour-scheme pairs (390/800/1000/1180/1200/1440, dark and
  light), 0.00%.
- **Heading and inline-code metrics in the critical set**: `h1`/`h2`
  line-height (1.2 / 1.25) and the inline `<code>` padding/font-size now paint
  with their final values instead of inheriting root's 1.5. Without them the
  section titles and every paragraph containing inline code re-flowed when the
  bundles landed (post CLS 0.0080 → **0.0033**, blogs 0.0144 → 0.0089).
- **Critical-CSS gate** — `npm run check:critical` renders each page type
  twice (with and without the `/_astro/*.css` bundles) and fails when any
  above-the-fold element's box changes once the deferred CSS lands. It is the
  acceptance test for enabling `DEFER_COMPONENT_CSS`; it currently fails and is
  intentionally opt-in, not part of `npm test`.
- **No-op short-circuit** — `chronicle-gen build` hashes `data/` and the
  framework sources (path + size + mtime) and skips the build entirely when the
  target is already up to date. Reports `{"skipped":true}` and finishes in
  ~60 ms; `--force` rebuilds regardless. Files the build regenerates itself
  (`posts/index.json`, `plugins/generated-*.ts`) are excluded from the hash.

### Changed

- **Asset sync runs once per build** — `chronicle-asset-pipeline`'s sync moved
  from Vite's `closeBundle` (which fires once per Rollup environment) to a
  dedicated `astro:build:done` integration. Measured before: 5 runs, 4.3 s;
  after: 1 run, ~0.8 s. `CHRONICLE_ASSET_SYNC_EACH=1` restores the old path.
- **Post-processing reads HTML once** — the eight HTML-rewriting integrations
  share an in-memory store and persist it in one flush, instead of each hook
  re-reading all 76 pages. `CHRONICLE_HTML_CACHE=0` restores direct disk I/O.
- **Image encodes run with bounded concurrency** — the sequential sharp loop was
  replaced by a 4-way pool (`CHRONICLE_IMAGE_CONCURRENCY`).
- **base/global CSS consistency check** reads and parses `critical-base.css`
  once per build instead of once per page, and no longer logs a line per page
  (set `CHRONICLE_VERBOSE=1` to get them back).

### Fixed

- **`site.webmanifest` / favicons were overwritten** — the asset sync used to
  run on the first `closeBundle`, before Astro copied `public/` into dist, so the
  later copy replaced the generated manifest (LF → CRLF and stale icons in the
  emitted file). It now runs at `astro:build:done`, after every environment.
- **`chronicle-prune-orphan-css` deleted the `chr-*.css` bundles** once HTML
  rewrites moved into memory: the pruner scanned the stale HTML on disk and
  concluded the bundles were unreferenced. It now reads HTML from the same store.
  Caught by the byte-for-byte output comparison.

## [4.0.3] — 2026-12-08

### Changed

- **Collection cards** — the index cards have a fixed height (240 px on
  desktop, 160 px on mobile) with the cover filling the whole card and the
  title pinned to the bottom. The description is revealed on hover/focus and
  stays visible on narrow screens; the title lifts by the description's real
  line count instead of a hard-coded two-line offset, and the darkening
  gradient is attached to the text block, so it grows and shrinks with it.
  Cards without a cover use an accent wash instead of a reserved empty band.
- **Nav density** — link gaps, horizontal padding and the search/settings
  button sizes moved into `--nav-*` variables with two narrower breakpoints
  (1180 px, 980 px), so the desktop bar tightens before the title and the links
  collide. The collapsed (icon) state reads the same variables, so scrolling
  no longer tightens only half of the bar.
- **Collapse animation** — the label/icon swap is driven by a grid column
  (`1fr` ↔ `0fr`) instead of `max-width: 12rem → 0`, which used to sit still
  for two thirds of the transition and then snap. The collapsed padding became
  a variable as well; on narrow spacing the width no longer dips and bounces
  back.
- **Settings menu** — colour mode and language are single rows now: colour mode
  cycles through system → light → dark on tap, language opens an inline
  submenu. The desktop popup went from seven rows to three; on mobile the panel
  moves into the nav drawer (the top bar keeps search and menu only, with the
  menu button to the right of search).
- **Settings menu, hierarchy** — the panel shares the drawer's left edge and
  row grid with the navigation links, but stays a step smaller and dimmer, with
  a section label above it. The version and copyright lines were removed — the
  site footer already renders both.
- **About page** — no longer a hard-coded entry in the settings menu. It is an
  ordinary page and reaches the navigation through `nav` / `navOrder` like any
  other.
- **Colour mode label** — "Follow System" / 「跟随系统」 is now "System" / 「系统」;
  the row already reads "Colour Mode", so the value is a value, not a sentence.
- **Preview modal** — every mode (image, text, audio/video, PDF, unsupported)
  now shares one shell: the same header with title, download and close, and a
  body that only swaps its content. Image preview used to be a second overlay
  with a floating corner bar, so the two previewers looked unrelated. Text
  preview in the site build had no panel either (the CMS wrapped it in
  `.text-wrapper`, the site rendered a bare `<pre>` over the blurred backdrop);
  it does now. The duplicated `.image-preview-*` rules — one set in the shared
  sheet, one dead set in `MdParser.vue` — are gone.
- **About page card** — the dedicated `about-page` profile card was retired and
  its stylesheet (`about.css`, the `critical-about.css` mirror and the theme
  manifest entry) is gone with it. `/about` is a redirect to `/{lang}/p/about/`,
  which renders as an ordinary page.

### Fixed

- **Profile-card avatar** — the avatar inherits the generic image block, which
  reserves a 2:1 placeholder, prints "Loading…" and blurs the image in until it
  gets `.loaded`. Inside a fixed 72×72 frame that turned the avatar into a squat
  2:1 strip that never filled its box in the CMS preview. The avatar scope now
  cancels the placeholder aspect ratio and the load transition, so both renderers
  fill the frame identically.
- **Mobile collection descriptions** — the reveal was gated on hover capability
  alone, so a desktop browser narrowed below 768 px kept the description
  collapsed. Collapsing now also requires a viewport of at least 769 px.
- **Plugin config vs content** — a `post.collectionNav` block that had once
  leaked into `collections/content.yml` could never be removed: every save and
  reset merged into the existing document, so the key survived forever. Saving,
  resetting and `reset-site` now drop the top-level keys that belong to the
  other file (`collections` from `config.yml`, everything else from
  `content.yml`), which also stops the key from coming back.
- **Markdown parity check** — 4.0.2 began marking the LCP image `loading="eager"`
  plus `fetchpriority="high"` by its position on the page, which the CMS preview
  cannot know. The parity check now compares structure and ignores those two
  attributes (41/44 identical, 3 expected, 0 unexpected).

## [4.0.2] — 2026-12-05

### Changed

- **Stylesheet delivery** — a page's CSS is split into a shared core (`global` +
  `utilities` + `Layout`, one immutable URL on every page) and a page-shape
  bundle, so moving between page types reuses the core from cache instead of
  re-downloading it. A single page now makes two stylesheet requests: the home
  page carries ~0.8 KB gz more, article pages ~7.7 KB gz less (21.3 → 13.6 KB
  gz of render-blocking CSS).
- **On-demand Markdown styles** — the Mermaid and math rules moved out of the
  shared Markdown sheet and are linked only when a page renders a diagram or a
  formula; KaTeX's ~19 KB no longer ships in the page bundle of posts without
  math.
- **Deploy size** — CSS chunks the bundler had already concatenated into the
  `chr-*.css` bundles are pruned after the build (168 KB per demo deploy). A
  file is removed only when no page references it **and** a bundle already
  contains it; anything else is reported and kept.
- **Profile card avatar** — the avatar keeps its own shape now: 14 px radius
  (12 px on mobile) with no border or background on the container, and the
  wrapper's overlay is transparent instead of the shared placeholder tint.
- **Markdown type weights** — inline code, file-card titles and the alert title
  no longer carry a synthetic `font-weight: 500` (the variable font renders both
  500 and 600 through `font-variation-settings`), and the profile-card name moved
  from 700 to 600 so headings and card titles share one weight scale.
- **Image loading** — the image that becomes LCP now loads eagerly at high
  priority, chosen by its estimated position on the page (visible characters +
  code-block heights + the heights of the images before it) rather than by
  index, so a post that opens with several paragraphs keeps its first image
  lazy. The second image is eager at normal priority — no second `high` hint,
  those only compete with each other — and everything after stays lazy.
- **Latin font fallback** — first paint now uses a metric-compatible fallback
  instead of the raw system font, so the Inter swap no longer rewraps English
  paragraphs. One cross-platform face (`Arial`, which fontconfig aliases to
  metric-compatible Liberation Sans on Linux) carries `size-adjust: 106%`, and a
  second face (`Roboto`, 106.9%) covers Android, where Arial is absent. Each
  face keeps its own adjustment; `unicode-range` limits both to the Latin subset,
  so CJK text never resolves to them. 106% rather than the measured Arial ratio:
  a sweep over 105.4–107.2% showed 105.4% regressing Chinese pages (mixed
  Latin/CJK paragraphs re-break when the fallback is a near-match), while
  105.8–107.2% held every EN and ZH post at 0.000–0.010. The normal/italic pair
  and the async `global.css` stack were updated together.

### Fixed

- **CLS on article pages** — the first-paint critical CSS now mirrors the
  layout declarations of Markdown blocks: images (`max-width`, `height: auto`),
  prose margins/line-heights, heading margins (`1rem 0 1.2rem`) and the
  code-chunk chrome (header, toolbar, copy button, character counter). Images
  used to render at their natural size until the async sheet landed, stretching
  the article to ~1000 px and snapping back; the copy button and counter
  painted at UA defaults (a "huge" button, body-size counter). Measured CLS on
  screenshot-heavy posts: 0.49 / 0.49 / 0.44 → 0.005 / 0.005 / 0.059.
- **LCP on image-led posts** — following images were `loading="lazy"` with no
  priority, so an above-the-fold screenshot was fetched late and became a slow
  LCP. Measured LCP on posts with a first-screen image: 1612 → 1172 ms,
  1908 → 1288 ms.
- **Update check behind a proxy** — the settings card asked `api.github.com`
  from the browser; a shared proxy egress IP exhausts the unauthenticated
  60 req/h quota and answers 403, so the check failed exactly when a proxy was
  on. The dev server now resolves the latest stable tag with `git ls-remote`
  (the same source `npm run update` uses, reusing `http.proxy`), and the card
  only falls back to the API.
- **Update notifications** — the progress notification passed a bare number
  where the notification model expects `{ current, total, unit }`, so the bar
  never moved; progress now comes from the updater's real phases instead of
  “+6 % per output line”. Finishing raises a separate persistent notification
  with a **Restart** action that restarts the dev server in place
  (`POST /api/app/restart`) and reloads the tab.
- **Ghost posts** — entries left in `data/posts/index.json` without a markdown
  file are no longer listed, linked from collection trees, or queued in
  prev/next (they had no page to open). Collections themselves stay visible.
- **Mobile collection nav** — the desktop sidebar no longer flashes over the
  article on a hard mobile load. It is hidden by a media query in the plugin's
  critical CSS instead of waiting for `html.is-mobile` and the async sheet.
- **Sticky footer** — the class is applied on `astro:after-swap` and the
  measurement happens before the class toggle, removing a ~0.05 CLS on soft
  navigation and the forced reflow it caused.
- **Stuck footer stacking** — `.site-footer` now carries `z-index: 1`, so the
  footer paints above the article once `.is-stuck` pins it to the bottom of a
  short page instead of being covered by the content above it.

## [4.0.1] — 2026-12-04

### Fixed

- **Spotlight radius** — the slider spans 1–200% of the layer's shorter side,
  from a small dot to a glow that covers a wide viewport, and the glow stays a
  circle instead of stretching with the viewport (`cqmin`, with an `ellipse`
  fallback for browsers without container units).
- **Spotlight blink** — the toggle is plain "Blink" / 「闪烁」, and the
  animation is suppressed by `perf=reduced` and `prefers-reduced-motion`, like
  the Aurora and Next Tale presets.
- **Check for updates** — the settings card asked `/releases/latest` first, so
  a release tag pushed without a GitHub Release (like `v4.0.1`) stayed
  invisible and the card reported the previous version. It now resolves stable
  semver tags, the same source `npm run update` uses, falling back to the
  releases API only when that fails. A newer release can be applied from the
  card through the same updater (`npm run update`); the dev-build button keeps
  `--force-latest`.
- **Editor search panel** — the find/replace buttons were unstyled because the
  stylesheet targeted `.cm-btn` while CodeMirror 6 renders `.cm-button`; the
  panel now uses the CMS button style (hover/active included).

## [4.0.0] — 2026-12-03 (Next Tale)

Content model 1. Migrate an existing 3.x data directory with
`npm run migrate:v4` (dry run by default with `--dry-run`; a real run backs the
data up first). See `docs/content-model.md`, `docs/versioning.md` and
`docs/migration-report-4.0.md`.

### Added

- **Content collections over `data/`** — `posts` and `pages` are exposed through
  custom loaders and zod schemas, so `astro sync`/`astro check` validate
  frontmatter with the file path; `data/` stays the content root.
- **Pages collection** — `about` (published by default) and `legal` pages
  (`/legal/<id>/`, draft by default, no route until published), with
  `effectiveDate`/`updatedAt`, footer links and sitemap entries.
- **Plugin config/content split** — every plugin owns
  `data/plugins/<plugin-id>/config.yml` (enable flag + settings); content
  plugins also own `content.yml` (`friends` cards, `collections` tree).
  `site.yml` now carries only core site settings. The legacy site.yml plugin
  sections and root `friends.yml`/`collections.yml` remain readable during
  migration (`node scripts/migrate-plugin-configs.mjs`).
- **Per-post translations** — sibling `index.<lang>.md` / `<id>.<lang>.md` files;
  translated title/summary/tags, fallback to the source with an “untranslated”
  notice, `hreflang` only for real translations, and stale-translation detection
  via `sourceHash`. AI fields (`lang`, `aiTranslated`, `sourceHash`) live in the
  ai-enhance plugin; `aiTranslated` is an optional marker an external translation
  tool may set (Chronicle ships no translation engine and never hand-marks).

- **Localized surfaces** — the post index carries
  `translationTitles` / `translationSummaries` / `translationTags`, so the blogs
  list, home cards, collection trees, prev/next, related posts, search results
  and the RSS feed show the reader's language; a translation without an explicit
  `summary` derives one from its first paragraph (an authored `summary` still
  wins). Full-text indexes are generated per locale (`full_index.<lang>.json`)
  with translated title, summary, tags and body, falling back to the source.
  Collections accept `i18n.<locale>.name/description` (group nodes
  `i18n.<locale>.title`) and tag display names are locale-qualified aliases, so
  lists, post tags, the collection sidebar and the search tag cloud use the
  reader's language while canonical names still drive membership, slugs and
  filtering.
- **Site-wide compact footer** — profile links, legal pages, RSS, About and the
  copyright/ICP line now render on every scrollable content page, including the
  cover, cards and split homepages. The cover homepage is scrollable now so the
  footer is reachable; the card-style home footer remains disabled (styles kept
  for restore), and search/404 (scrollable={false}) stay footerless. The ICP
  line follows the site language (`备案号：` / `ICP:`) and always starts its own
  line, right-aligned with the copyright line on wide screens. When the links
  and copyright wrap onto separate rows, the meta block switches back to left
  alignment (ResizeObserver, not a fixed breakpoint). The footer has no top
  border; its background fades from transparent into the overlay colour.
- **Corner button footer offset** — the two bottom corner buttons carry a
  shared `cb--bottom` class; an `at-bottom` class (IntersectionObserver) plus a
  footer-height custom property shifts them with the CSS `translate` property
  when the footer is visible, with no scroll-distance listener or per-frame
  `bottom` writes. Left and right buttons use the same `translate` transition.
- **Development logs** — removed the legacy `[Chronicle] 数据源` and
  `[localFs] DATA_DIR` console output; the local filesystem is the default
  adapter. Keep the compact `[localFs] Posts: N | Published: N` count.
- **Minified inline critical CSS and scripts** — the build post-processor now
  runs every `<style>` and executable inline `<script>` through esbuild (the
  previous hook silently skipped pages due a path mismatch; JSON blocks are
  left untouched). On the homepage, inline CSS drops from ~43k to ~16.6k and
  inline scripts from ~31.9k to ~12.6k; the document drops from ~124k to
  ~62k raw (22.1k → 17.6k gzip). Component CSS deferral remains disabled until
  nav/blogs critical coverage is complete.
- **Homepage card states** — Activity Card now has its own settings group for
  the stale threshold and aggregation window (they were previously mislabeled
  as “Recently Updated Card”). Cover mode disables and dims all homepage card
  controls, including the Recent Updates fields, and the duplicated “Analytics”
  heading inside the Analytics group is gone.
- **Denser console controls** — a `.console-ui` class on the Manager shell
  scopes `.9rem` control typography and rem/em margins, padding and gaps,
  with no root font-size mutation and no ID-based selectors. The global rem
  base stays 16px and the blank editor layout keeps its original sizing.
  Inline console icons use rem equivalents of the closest integer to 90%
  (18→16, 20→18, 16→14, 14→13).
- **Template settings regrouped** — Homepage is now **Site** (identity,
  homepage layout, syndication, analytics), Post Page is **Posts**, Profile is
  author-only, and About-page behavior (enable about page / show profile card)
  moved into **Static Pages**. Static Pages and Footer now have schema-backed
  navigation instead of hardcoded sidebar entries.
- **Footer and static content settings** — footer links moved out of the
  profile into the **Footer** group on the Site page (`site.yml` →
  `homepage.footer.links`), with per-link targets for external URLs, internal
  static pages and internal posts; `/settings/footer` redirects to Site. The
  footer editor is a compact card list and saves with the rest of the Site page
  (no separate save button); early `data/footer.yml` remains a read fallback. Static pages
  (about, legal and custom Markdown/HTML pages) now have their own CMS page;
  custom pages render at `/<lang>/p/<id>/`.
- **About editor save path** — the about editor now loads and saves the 4.0
  path `data/pages/about/index.md` (legacy `data/__about__` is read as a
  fallback), never `data/posts/__about__`. The standalone Pages entry is gone;
  static pages are managed from the Static Pages settings page.
- **Built-in Traffic cleanup** — removed the dormant Manager Traffic route
  references, SPA GA `page_view` tracking, `gaMeasurementId` injection, the
  `traffic` feature flag/type, and unused Manager locale strings. The schema's
  external analytics block is now labelled “Analytics” and explicitly says
  there is no built-in traffic dashboard.
- **Local-first demo build** — `npm run build:demo` now builds the local
  `demo/` directory and never fetches; when `demo/` is missing it tells you to
  run `npm run demo:fetch`. Cloud sync stays an explicit command.
- **Plugin CSS on demand** — plugin components import their CSS with `?url`
  and emit a stylesheet link only when the component renders, instead of every
  enabled plugin's CSS landing in the global bundle. Homepage CSS requests drop
  from 30 to 7 and transferred CSS from 122.1k to 82.3k raw (23.5k → 16.9k gzip);
  post pages keep the plugin CSS they actually use.
- **Search full index trim** — per-locale full indexes no longer repeat the
  translation title/summary/tag maps (each locale already stores its localized
  fields), shrinking the files from 80.0k to 76.6k raw (29.6k → 27.3k gzip for
  English) without changing search results.
- **Search dev index response** — the dev middleware ended the full-index
  response twice, which raised `ERR_STREAM_WRITE_AFTER_END` on every search
  call; it now writes the per-locale index exactly once.
- **Tag URL search aliases** — `?tags=` values are canonicalised through the
  same tag metadata dictionary as search suggestions, so `/zh/search?tags=release`,
  `?tags=releases` and `?tags=发布` all resolve to the canonical `release` tag
  and show the same results; result filtering canonicalises post tags too.
- **Collection detail tree** — group folders now expand/collapse via a delegated
  click handler (keeps `aria-expanded`, `.active` and the children `hidden`
  state in sync), including nested groups after soft navigation.
- **Slides translations and footer** — slides now render the active locale's
  translation (`getPostById(id, locale)`), so `/zh/post/<id>/` decks use the
  translated markdown; fullscreen slides views hide the global footer so it no
  longer shows through the browse controls.
- **Sticky site footer** — footer layout CSS now ships in the critical inline
  style and the `is-stuck` decision runs in an inline pre-paint script, so the
  footer does not render first after the content and then jump to the bottom
  (CLS measured ~0.0001 on the collection page). Only footer properties change
  (no `.main-content` flex/grid); long pages keep the normal flow.
- **Corner action order** — post actions carry an `order` (toc 10, collection
  20, comments 30), so the capsule reads 目录 → 合集 → 评论 instead of the
  registration-order reversal.
- **Featured search box** — while the featured tag is selected, only the
  search-box control switches to the featured palette (focus border, tag
  trigger, submit button); `--accent` is untouched, so the tag cloud, chips,
  results and highlights keep the normal accent colour.
- **Multi-tag search title** — the results header lists up to four quoted
  parts in total, counting the keyword: `"4.0" + "精选" + "指南" + "发布"`.
  Larger selections trail off with `…`, and the full list is available as the
  title tooltip. The awkward `"精选"等 N 个标签` phrasing and the unused
  `search.tagsCount` string are gone.
- **Home card summaries** — the recent-posts card keeps the first paragraph
  (about 140 characters, `SUMMARY_MAX_LEN`) in the data and clamps the visible
  summary to two lines with a CSS ellipsis, so long paragraphs no longer stretch
  the card.
- **Featured markers and search** — `featured` stays a boolean, but the UI now
  renders a virtual 精选/Featured marker on featured cards, the all-posts
  compact list, post pages and search result cards; the blogs “view all
  featured” filter matches the flag and search exposes a virtual `featured` tag
  (count + `?tags=featured`) without writing it into post tags. The full-text
  index keeps `featured` and the translation display maps.
- **Plugin locale ownership** — plugin-only strings moved out of the core
  locale files into the owning plugin bundles: `nav.collection` (magazine),
  `nav.friends` (friends), `nav.search`, `home.quickSearch`, `home.tagCloud`,
  `home.viewAllTags` and `tag.featured` (search), plus collection labels
  (`home.collectionList`). Disabling a plugin no longer leaves its translations
  behind, and core locale files only describe core UI.
- **AI translation badge** — shown in the post meta row at the same level as the
  AI-generated warning, using the warning colour (only for files marked
  `aiTranslated` by an external tool; no built-in translation).
- **Tag metadata and aliases** — `data/tags.yml` names/descriptions/aliases
  canonicalise tags across search, filters and related posts; `featured: true`
  replaces the 3.x `featured`/`精选` magic tag.
- **Many-to-many collections** — a post can appear in several collections; the
  v2 index carries every membership (with `primary`, `completed` and
  `appendMode` flags) and the CMS can edit them.
- **Collection pages** — `/<locale>/collection/<slug>/` nested routes with the
  index at `/<locale>/collection/`; the collections plugin is data-only and the
  new `magazine` plugin owns pages/navigation (independently disableable).
- **CMS additions** — Pages tab (about/legal CRUD), collection flags, a
  multi-collection display and a magazine plugin entry with its covers setting.
- **`create-chronicle-blog`** — `npm create chronicle-blog my-site` scaffolds a
  standalone site with starter content. The package now declares `repository`,
  `homepage`, `bugs` and `publishConfig`, so it can be published.
- **Responsive images** — the asset pipeline emits 480/960/1440 px WebP+AVIF
  variants and the page/Markdown renderers emit `srcset`/`sizes`; the dev server
  generates variants on demand.
- **Migration and docs** — `migrate:v4` (marker, `__about__` → `pages/about`,
  backup, idempotent) plus `docs/content-model.md`, `docs/versioning.md` and
  `docs/builds.md`.

- **Search result context** — each result row says why it matched: a highlighted
  body snippet, or a relation note such as a friend story or a collection, plus
  a kind glyph (article / slides / collection). Collections are indexed only in
  `full_index.*.json`, so they appear as their own result kind and, on a title
  hit, also surface the posts inside them; friend card names and aliases are
  folded into the index as terms and matched ignoring case, spacing and word
  boundaries.
- **Mobile dismiss hint** — a glyph on the overlay shell above the search box's
  right end. It is a hint, not a control: pointer events pass through to the
  backdrop that closes the overlay.

- **Background studio layers** — images and videos carry their own fit
  (cover / contain / fill / tile / custom, with position and size) and the CMS
  shell renders html effect layers, not just a single image. Site background and
  CMS background are separate settings sharing one engine.
- **Entity contract** — `entities.json` plus contract-only schemas describe
  tags, profiles, pages, collections and friends for other schema-driven CMSes,
  while the Chronicle editors keep their own UI.
- **App update and sync feedback** — the version group reports the running
  version and upstream releases, dev-build requests print in the CLI and show an
  in-app notification, and git add/commit/push log every step.
- **`:::profile` Markdown card** — a readable authoring syntax for the profile
  card, bound to `data/profile.yml` instead of duplicated HTML:

  ```md
  :::profile site
  :::
  ```

  The inline YAML body is optional and only overrides the fields it mentions
  (`name`, `role`, `bio`, `avatar`, `loc`, `links`); name/bio/links/avatar are
  inherited from the referenced profile, localized through its `i18n` map.
  Rendered by both the SSG and the CMS preview, and the toolbar inserts this
  container (keys pre-filled, values empty) instead of raw HTML.

### Changed

- **`npm run update`** — merges the latest release tag instead of the branch
  head (`update:force-latest` opts into dev code); `data/`, `.chronicle/`,
  `docs/`, `demo/`, `.github/assets/` and the READMEs are treated as local and
  restored after the merge, then the data version is checked and migrations run
  automatically.

- **Content model 1** — the data layout is pinned by `contentModel: 1` in
  `site.yml`; `posts/index.json` uses `{ indexVersion: 2, posts: [...] }`; flat
  posts (`posts/<id>.md`) are supported alongside folder posts.
- **Build pipeline** — the generator remains a prebuild step and `astro build`
  is a supported entry point; image compression keeps its source-hash cache.
  A full rebuild stays the default; `--keep-astro-cache` is opt-in.
  `#route-progress` is exempt from the base-sync layout check (it is fixed and
  empty, so it cannot shift first paint).
- **Sitemap** — includes nested plugin pages and published legal pages.
- **RSS** — the custom endpoint stays.
- **Search overlay** — the overlay markup ships inline as a single
  `.global-search-overlay` node (~2 KB gzipped) instead of being extracted into
  `/search-overlay.<lang>.html` and re-injected by `search-overlay-loader.js`,
  so the dev server and production share one path. A small inline script
  intercepts the nav trigger, tag chips and `/search` links at first paint,
  opens the panel immediately (input disabled and dimmed while the engine chunk
  is in flight) and replays the intent once the engine is ready; the engine
  chunk itself is `modulepreload`ed from the document head.
- **Load order** — prewarm starts at first contentful paint rather than
  `window.load`, and the index is fetched only after the panel opens; it never
  gates the panel.
- **README** — says what the project is up front and calls out the monorepo
  layout, so a theme-catalogue visitor finds `packages/template-astro` without
  guessing.

### Fixed

- **Page-relative Markdown links** — `../../collection/x` inside a page now
  resolves against the page's own route; it used to resolve against the content
  directory and produced `/data/collection/x`.
- **Archive month counts** — render as parenthetical counts instead of a chip.
- **Overlay close animation** — closing fades over 0.2 s instead of hiding in
  the same task as the click.
- **`astro check`** — `'PerformanceObserver' in window` narrowed `window` to
  `never` in the else branch; switched to `typeof PerformanceObserver`.
- Empty YAML frontmatter values (`author:`) are treated as absent instead of
  failing schema validation.
- Collection prev/next navigation reads many-to-many memberships (primary
  collection) instead of the old single-object extension.
- Capability-gated plugin pages, slots and critical CSS disappear cleanly when
  the providing plugin is disabled (2×2 isolation matrix in `verify:isolation`).
- **CMS Pages list** — folder-shaped pages (`data/pages/<id>/index.md`) were
  invisible in the browser dev server because the directory listing returned
  files only; the Pages manager, the footer page picker and the Electron bridge
  now share a typed listing that keeps directories.
- **HTML static pages** — saving one kept only the body and dropped
  `title`/`visibility`, so a non-about page lost its route; the page
  frontmatter is preserved, and an empty editor body can no longer overwrite
  existing content.
- **Page editor dirty state** — a page with `lang` in its frontmatter opened as
  "unsaved" and stayed that way after a successful save, because the language
  was applied after the form baseline was taken and a page save did not move
  it. The language now belongs to the initial baseline and every page save
  re-baselines the form.
- **Windows builds** — swapping the staging directory into `dist/` retries
  briefly on `EPERM` (antivirus or an open handle holding the deleted output)
  instead of failing a build after every page was generated.
- **Spotlight background** — the preset painted nothing because `circle <pct>`
  is not valid CSS, so the whole gradient declaration was dropped; it now uses
  an `ellipse` with the same radius. The glow is static by default, and an
  opt-in "Blink (smooth)" toggle plus blink depth and speed drive an
  ease-in-out alternate animation.
- **Background studio sliders** — opacity, size, blur and image position showed
  the handle in the middle of the track while the label read its default,
  because the stored layer omitted the value; the inputs now bind the default
  they display.
- **`npm run update`** — a failed `ls-remote` looked like "no release tag" and
  silently fell back to the branch head. The updater now probes connectivity
  first (direct, then HTTP, then SOCKS5, with a short timeout), aborts without
  touching anything when none answers, refuses to fall back without
  `--force-latest`, resolves that branch from the real ref list, retries a
  fetch that resets after the probe, and gains a read-only `--check` mode.

## [3.1.1] — 2026-11-20

### Added

**Export & print**

- **Article and slide export are self-contained packages.** When the document references local assets,
  the export is a ZIP whose document is always named `index.html` (so unzipping into a folder gives a
  directly openable page) alongside canonically renamed copies: `image1.png`, `image2.jpg`,
  `attachment1.pdf`, … The HTML is rewritten to those names, so the package works wherever it is
  unzipped. Only `/data/…` URLs are copied — external URLs stay absolute. `post://` links become the
  site's canonical `/<locale>/post/<slug>`; assets that cannot be read keep their original URL and are
  reported in the console instead of silently breaking. **With no local assets the export stays a single
  file named after the post title** — no pointless archive. Written by a dependency-free store-only ZIP
  writer with fixed timestamps, so repeated exports are byte-identical.
- **Slide images are packaged too.** Marp keeps image sources exactly as authored (`asset://logo.png`,
  bare `pic.png`), which used to export as dead `src` values; both are resolved to the `data/` space
  before packaging, then renamed and copied like article assets.
- **Print output is read-only.** File cards and internal links lose their target (a printed page can't
  navigate the CMS) while external links and `mailto:` stay clickable in the PDF. The print frame was
  already a hidden fullscreen iframe with forced light mode; neutralised elements now also drop the
  pointer cursor.

**Markdown**

- **GitHub-style alerts.** `> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`
  render as a tinted, colour-coded callout with a title line; text after the marker becomes a custom
  title (`> [!WARNING] Careful`). The marker line is consumed, so multi-paragraph alerts work, and
  the type palette is independent of the theme accent. Implemented in both renderers by convention
  and covered by `check:markdown`.

- **`open:` link prefix** — `[manual](open:manual.pdf#page=3)` renders a plain inline link even when
  the URL ends in a card extension. Counterpart of the `file:` / `audio:` / `video:` card prefixes.
- **Inline “mini” file cards** — a card that shares its line with prose
  (`Download the [report](report.pdf) today.`) renders as a single-line pill instead of a full-width
  block. A card alone on its line keeps the block treatment.
- **`code:` is an alias of `text:`** — both force a Code/Text card, so
  `[readme](code:README.md)` works as expected instead of producing a dead `code:` href.
- **`file:` is a real card type** — the CMS already emitted it for extension-less / unknown files,
  but the renderer ignored it and produced dead `file:…` hrefs.

### Changed

- **Blockquotes redesigned.** The 1.x look (4px accent bar on `--active`, an *interaction-state* colour
  used as a content surface) is gone — and so is the box. A quote is now one 2px rail in a muted accent
  tint (`color-mix(in srgb, var(--accent) 38%, var(--comp-text-sec))`), square: no radius, no
  background, no shadow. The body drops one step to `--comp-text-sec`, indents `1.15rem` on both sides
  (so tables and code blocks stop before the rail instead of running to the article's right edge) with
  `1.75rem` outer margins, and inner blocks are reset then spaced by a single `0.8em` gap. Nested
  quotes indent on a quieter rail (22% accent); quotes inside list items keep a tighter margin. Pure
  CSS, no renderer change.
- **Interaction utilities renamed** (internal to the theme, not part of any content API):
  `glowable` → `interactive--hl`, `scalable` → `interactive--motion`. The old names described *how* a
  theme draws the effect, which made them wrong for any other theme; the new ones describe *what
  happens* and stay bound to the `.interactive` capability gate. `.interactive` now also carries
  `cursor: pointer`, the scale values moved into `--hover-scale` / `--hover-scale-mobile`, and
  `scale()` is disabled under `prefers-reduced-motion`. `.u-clickable` is deprecated (use
  `.interactive`). No compatibility aliases were kept: these classes never appeared in Markdown, only
  in the theme's own card components.
- **A linked image behaves as a plain link.** `[![Version](badge.svg)](CHANGELOG.md)` no longer opens the
  image viewer on click — the image is inside an `<a>`, so the click belongs to the link. Applies to the
  site (`FilePreviewModal`) and to the CMS preview (`MarkdownItPreview`); images that are *not* inside a
  link still open the viewer.
- **Images that share a line with text stay inline.** `Text ![icon](a.png) more` renders an inline `<img>`
  instead of a block image container, so the surrounding paragraph is no longer split by a `<div>` and no
  2:1 placeholder/caption is injected. Applies in every block type (paragraph, list item, blockquote,
  table) and in both renderers; an image alone on its line keeps the full block treatment with the
  placeholder and caption.
- **Markdown documents are links, not preview cards.** `[English](README.md)` now renders an inline
  `<a>`; force a card with `text:` or `attach:`.
- **Images inside a link stay inline.** `[![Version](…)](CHANGELOG.md)` keeps the badge at natural
  size instead of wrapping it in a full-width 2:1 image container.
- **Stricter file-extension detection.** The extension is read from the last path segment only, so
  `https://example.md/` is a site rather than a `.md` file; `?query` and `#fragment` are ignored; the
  extension must be 2–6 alphanumerics.
- **File cards are `<span>`-based.** A `<div>` inside `<p>` is invalid HTML and browsers split the
  surrounding paragraph around it.

### Fixed

- **Search overlay panel height** is now `70vh`. The `640px` cap left the results panel short
  on tall screens, and the open transition no longer animates `height` (only `transform` plus a
  0.1s `margin-top`).

- **`=x300` no longer stretches an image to the full column.** A height-only hint used to fall back to a
  `width:100%` wrapper, and an explicit width *plus* height overrides `aspect-ratio` — so the image was
  stretched to column width × 300px. The width is now derived from the real file aspect ratio
  (`=x300` → `width:225px;height:300px` when the file is 1279×1706), `asset://` images are resolved to
  `data/assets/` so they get a ratio too, and the few cases without a ratio basis (external URLs, the CMS
  preview) letterbox with `object-fit: contain` instead of distorting.
- **In-page anchors stay anchors.** `[x](#section)` inside a post used to be resolved as a relative
  file, producing `/post_attachment/<slug>/#section`; both renderers now leave `#…` targets alone.
- **The CMS preview wraps standalone images in quotes, lists and tables** the way the build does, so
  the placeholder / aspect-ratio treatment no longer disappears outside paragraphs.
- **Mermaid node labels no longer lose their last character.** The diagram measures a label box with
  the font family from its config, but the stylesheet rendered the label with `font-family: inherit`
  (the app stack). When the two differ — a custom stack, a subsetted webfont — the box comes out a few
  pixels narrow and `<foreignObject>`'s default `overflow: hidden` cuts the tail off ("Write Markdowr",
  "Deploy to CDN" with half an N). The client renderer now measures with the resolved
  `--app-font-stack` and waits for `document.fonts.ready`, the exported SVG uses the same family, and
  the shared stylesheet lets mermaid labels overflow their box instead of clipping. Node and edge
  labels now render at `0.98em`, one step below body text.
- **Relative links no longer vanish outside `data/posts/`.** markdown-it aborts an entire link when
  `validateLink` rejects the destination, and the whitelist had no "plain relative path" case while
  `normalizeLink` can only absolutize a relative href when it knows the post slug. So
  `[English](README.md)` rendered as literal text in new articles and in locally opened files (no
  slug), and `[![badge](img)](CHANGELOG.md)` degraded to `[` + image + `](CHANGELOG.md)`.
  `validateLink` is now context-free: scheme-less destinations always pass, only the known schemes
  (`http(s)`, `file`, `mailto`, `tel`, `sms`, `asset`, `post`) are allowed. The CMS copy had also
  drifted (a catch-all `[a-z]+:` branch accepted *any* scheme, e.g. `code:`), which is why the same
  markdown could render differently in the preview and on the site — both copies now share one rule.
- File-card labels containing nested markup (`[![badge](img)](url)`) were mangled by a naive `]`
  scan. Card and link destinations are now parsed with markdown-it's own helpers, so labels, titles
  and the `<dest>` form behave like a normal link.

## [3.1.0] — 2026-11-19

**Highlights**

- **Interface polish everywhere.** Blogs-page state in the URL, TOC and navigation details, light-mode
  colour fixes, slides print/browse fixes, and optimistic comments and likes make browsing feel faster
  and steadier.
- **Template-first repository.** `data/` is a clean template, demo content lives on a content-only `demo`
  branch, and `.chronicle/` is generated on first launch instead of being tracked. Forks and maintainers
  work on code without dragging demo data along.
- **Rebuilt build and CI.** One `npm run build:astro` pipeline covers Pages root and project sites plus
  custom domains, with a base-path audit, plugin-isolation checks and lockfile repair, alongside
  `preview`, `shots`, `demo:*` and other shortcuts.
- **Refreshed brand.** A new aurora favicon set and default social card, directory-as-setting icons,
  avatar-as-icon support, and a new default emerald accent (`#10b981`).

### Added

**Template and distribution**

- **Clean template copies.** A repository created with "Use this template" starts empty: `data/` ships
  schema defaults and no posts, `.chronicle/` is generated on first launch, and the demo content is not
  copied (it lives on the content-only `demo` branch of the upstream repository).
- `npm run demo:fetch` / `dev:demo` / `build:demo` / `preview:demo` — work on the demo site locally:
  content is fetched into the git-ignored `demo/`, code always comes from your branch.
- `npm run demo:commit` — commit demo content back to the `demo` branch without staging it on `main`
  (`--push` supported).
- `npm run preview` — zero-dependency static server for the build output in `dist/`.
- `npm run shots` — regenerate `demo-desktop.png` / `demo-mobile.png` (light theme, English home page,
  real mobile emulation via Chrome DevTools Protocol).

**Deployment and CI**

- **GitHub Pages project sites** (`<user>.github.io/<repo>/`): every absolute link, redirect, feed,
  sitemap and robots entry follows a configurable base path (`BASE_PATH`), so a sub-path deployment works
  without hand-editing links. CI derives `BASE_PATH` from the Pages settings.
- `npm run check:base` / CI — assert that every absolute link in a sub-path build carries `BASE_PATH`; the
  job fails and prints the offending URLs.
- CI gate (`.github/workflows/ci.yml`): workspace typechecks, indexer unit tests, a template build, both
  plugin-isolation assertions, and the base-path audit run on every pull request.
- Unit tests for the post indexer (`packages/gen/test/indexer.test.mjs`, `node:test`, no new deps).
- `npm run test:cms` — browser-mode CMS end-to-end check: uploads an avatar through the CMS API, toggles
  "Use Avatar as Icon", verifies `site.yml` and the build output (head icon + manifest), then restores
  everything. The repository does not bundle Electron; the CMS is developed and tested in the browser
  (Vite + `vite-data`).

**Publishing and brand**

- Canonical links plus Open Graph `og:url` / `og:image`. A post's `image:` frontmatter field (absolute
  URL or `/root` path) now feeds `og:image` and upgrades `twitter:card` to `summary_large_image`.
- Brand assets: `npm run assets` generates a default 1200×630 social card plus the favicon set (svg / 32 /
  192 / 512 / apple-touch / ico) and `site.webmanifest` from the site name, description and accent colour.
  The default icon is a fixed aurora mark, independent of the site accent.
- Icons are directory-as-setting: `favicon.svg` / `favicon-32.png` / `favicon.ico` / `apple-touch-icon.png`
  / `icon-192.png` / `icon-512.png` in `data/branding/` override the defaults; `appearance.useAvatarAsIcon`
  (appearance settings) uses `data/avatar/` when no explicit file is present. Root-relative images
  (avatars, friends) also follow `BASE_PATH`.

**Authoring and reading**

- **Blogs page rebuilt.** Tag filter, expand-all, result count, clear-filter, and a separate "no posts
  match this filter" state; filter and sort state live in the URL so refresh, sharing and the back button
  keep them.
- **Timeline and sorting on `blogs/`.** A new timeline layout plus a sort control (newest / oldest /
  title), persisted as `?sort=` next to the existing tag filter.
- **Homepage card columns.** `homepage.cardColumns` replaces the single-column toggle: each of up to three columns declares its own ordered card list (`cards: [{type: intro}, {type: recent}]`, repeats allowed). Width ratios apply when two or three columns render, max-width applies in every layout, and cards from a column that cannot fit append to the last surviving column; old `singleColumnHomepage` / `cardVisibility` configs keep working when `cardColumns` is absent.  `homepage.cardFlowMaxWidth` caps the whole card flow in every homepage mode, and the shell now fills the available width up to that cap (previously `cards` mode shrank to its content). A drag-and-drop editor in the CMS manages the columns.
- **Collapsible `<details>` blocks.** Insert action in the editor ribbon, localized default summary (a real
  `<summary>` is injected when the author omits one), styled glass header and chevron in posts and the TOC.
- **AI Enhance plugin (default off).** A schema-driven `ai-enhance` plugin plus `scripts/ai-summaries.mjs`;
  it generates build-time summaries (no runtime API key), is disabled by default and removable like every
  other plugin.
- Comment likes and comment submissions give immediate feedback: the vote or comment appears at once and
  is never rolled back, whether or not the request reaches the server. Comments and reaction counts are
  fetched once per visit and served from an in-memory session cache, so soft navigation does not re-query.
- Light-mode accent and featured colour adaptation, including a gold-friendly featured alternative and
  token-based featured detection.
- TOC polish: summary weight, animated gap, icon, `aria-controls`, and consistent focus styling.
- Nav-height, cover-wrapping and hint-stacking refinements.

### Deprecated

- `homepage.singleColumnHomepage` and `homepage.cardVisibility` are deprecated in favour of
  `homepage.cardColumns`. They are still read (the renderer falls back to them and the CMS derives the
  new columns on load), preserved on save, and will only be removed in 4.0.0.

### Changed

- **Split homepage redesign.** The split hero and card area were re-laid out (sticky hero, card deck
  below) and the card flow is now configurable instead of a fixed two-column deck: up to three columns
  with per-column width and max width.
- **Markdown reading polish.** Collapsible `<details>` blocks use a glass header and chevron, and heading,
  list, quote, table and code spacing was retuned for readability in posts and the TOC.
- **Search opening behaviour.** The global floating search now opens from the dedicated trigger instead of
  replacing the inline search box, and loads its index lazily on first use.
- **Gold accents keep featured readable.** When the accent is gold-toned, featured badges and highlights
  switch to neon pink instead of blending into the accent.
- **Soft-navigation loading effect.** Internal link clicks show a progress indicator, and the accent colour
  is preserved across page transitions.
- `SITE_URL` is build-time configuration resolved in CI: repository variable → Pages settings (`origin`
  from `actions/configure-pages`) → root-Pages repo name → hard error. A custom domain needs no manual
  configuration; a production build that still contains `localhost` fails the deploy.
- Deployment documentation describes one supported build path (`npm run build:astro` → `dist/`);
  `packages/template-astro/dist/` is called out as an intermediate directory only.
- `npm run update` only trusts a remote named `upstream`; a fork's `origin` is never treated as upstream.
- `.chronicle/` is no longer tracked. The CMS generates its defaults from
  `packages/manager/schemas/system-settings.schema.json` instead of a hand-maintained copy.
- `scripts/reset-site.mjs` follows the current schema layout (homepage / appearance / post-page /
  friends / collections) and skips `x-site-flag` fields.
- Plugin-isolation checks run against the demo fixtures and refuse to run when those fixtures are absent.
- Plugin translations live with their plugins (src/plugins/<id>/locales/<locale>.json); src/locales/ now contains core strings only, and a disabled plugin contributes no translation text to the bundle.
- The default accent colour is emerald green (`#10b981`, previously `#36a32e`); existing sites keep the
  accent configured in `data/site.yml`, and the default icon uses a fixed aurora gradient rather than the
  accent.
- Schema `x-version` fields describe the schema, not the package: they stay independent of the package
  version (post-page 3.0.0, profile/collections 2.0.2, system-settings 1.0.0).
- The nav performance switch reflects the active performance mode instead of a static icon.

### Fixed

- The blogs page could show both "no posts match this filter" and the site-wide "start writing" empty
  state at the same time; the filter message now appears only when posts exist but none match.
- **Multi-collection posts.** The collection switcher now moves between every collection a post belongs
  to; previously it stayed on the first one.
- `reset:site` referenced `template-settings.schema.json`, which no longer exists after the settings
  split, so `npm run init:clean` died on its first step.
- Shell scripts were checked out with CRLF on Windows, which made `bash` fail on `update-app.sh` and
  `stop.sh`; `.gitattributes` now forces LF for `*.sh`.
- `scripts/migrate-legacy.mjs` used `cp -r`, which does not exist in the Windows `cmd` shell used by npm.
- README screenshots lived under `data/assets/`, so emptying `data/` broke the first screen of the README.
- Large images and diagrams in slides no longer overflow the printed page.
- The slides browse view let its scrollbar run underneath the toolbar; the scroll area now starts below it.
- The nav popup switch had insufficient contrast in the light theme.
- The accent colour could reset after a soft navigation; it is now preserved.
- A featured accent expressed as a token was not detected as gold, mis-selecting the featured alternative.
- Collection covers declared as `asset://…` now follow `BASE_PATH`; sub-path builds no longer link to
  `/assets/…` at the domain root.
- CI repairs the lockfile on the Linux runner (`npm install --package-lock-only`) before `npm ci`: npm
  records platform-optional deps (`@emnapi/*` and friends) differently on Windows, so a lockfile
  regenerated on Windows would otherwise fail `npm ci` on Linux.
- `npm run update` now fetches `upstream` before detecting its default branch; a freshly added remote no
  longer falls back to a non-existent `master`.
- `npm run update` no longer aborts while restoring `.chronicle/`: since 3.1.0 that directory is ignored, so
  it is restored on disk without being staged (and the merge commit stays clean).

### Upgrade notes

This release rewrote the **upstream git history**: the `v3.0.5`–`v3.0.10` tags were removed, and every
patch from `3.0.5` to `3.0.12` is now recorded as `3.1.0 snapshot 1`–`9`. If you forked before 3.1.0, do
**not** try to merge the two histories: re-create your repository from the template (or
`git reset --hard upstream/main`), then copy your `data/` back.

- `data/` is now the clean template (schema defaults, no posts). Demo content lives on the `demo` branch
  and is not copied by "Use this template" — fetch it with `npm run demo:fetch`.
- `.chronicle/` is no longer tracked; the CMS regenerates its defaults on first launch.
- README screenshots moved from `data/assets/` to `.github/assets/`, so emptying `data/` no longer breaks
  the first screen of the README.
- Shell scripts are forced to LF via `.gitattributes`; Windows checkouts of `*.sh` are now stable.

## [3.0.4] — 2026-10-13

### Fixed

- The slides editor could not open: Marp's CommonJS interop made `Marp` a namespace object
  ("Marp is not a constructor").

## [3.0.3] — 2026-08-25

### Added

- Empty-state placeholders: homepage blocks, friends, collections and search pages hide or show a
  placeholder when there is no content.

### Changed

- npm workspaces unify dependencies and the `@chronicle/shared` import convention; the full script set
  (init / reset / migrate / update) lands with it.
- Dependency refresh (vite 8, vue-router 5, vue-i18n 11, marked, mermaid), dead-dependency cleanup, and
  Electron installed on demand.

### Fixed

- iframe video embeds are whitelisted (NetEase Cloud Music, Bilibili, YouTube), including protocol-relative
  URLs.
- Preview active-block indexing was off around `html_block` / `inline` nodes.
- The Windows `@chronicle` alias broke on double drive-letter paths; `fileURLToPath` fixes it.
- Nav links no longer bounce in size while fonts load.

## [3.0.2] — 2026-08-21

### Fixed

- The back-to-top button stayed hidden after a soft navigation.

## [3.0.1] — 2026-08-21

### Fixed

- Collection membership is resolved live: posts without a collection no longer get a collection nav entry
  or lose body width.
- The activity digest ignores deleted posts instead of producing ghost entries.

## [3.0.0] — 2026-08-20

Aurora rewrite: a pluggable feature architecture with capability declarations (`provides`), build-time
plugin gating, and theme packages. The CMS gained plugin management pages and schema-driven settings;
content stays plain YAML + Markdown with YAML-as-DataSource support, comment-preserving writes, Marp slide
posts, a multi-backend analytics block, and a critical-CSS extraction pipeline with a size budget.
