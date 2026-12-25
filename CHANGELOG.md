# Changelog

All notable changes to Chronicle. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
this project aims to follow [Semantic Versioning](https://semver.org/).

Downstream repos: `npm run update` merges `upstream/main` into your branch and keeps `data/` and
`.chronicle/` untouched, so treat this file as the list of framework changes you receive.

## [Unreleased]

## [4.1.1] — 2026-12-26

### Fixed

- **Markdown image hints now share one deterministic sizing and loading-placeholder contract across local images, external URLs and the CMS preview.** Loading placeholders use only the hints and parent width — width-only hints reserve a width-first box (square capped at 400px high when height is unknown), height-only hints reserve `min(parent,h) × h`, and `h%` becomes a `vh`-based height with no 400px cap. After load the wrapper hugs the image: width-only fixes the width and preserves the image ratio, height-only caps at `max-height` (or the fixed-vh height) without stretching, both width and height form a fixed box filled with `object-fit: fill`, and no hint leaves the natural size. `md-image-contain` and the cover strategy were removed; placeholder variables are mirrored in the critical, deferred and CMS styles.
- **Markdown inside footnotes now goes through the same rendering pipeline as body content.** Footnote illustrations written inline after the note text are promoted out of the paragraph into regular image figure wrappers, so their hints, captions, placeholder and loaded-state sizing all follow the rules above. The CMS footnote block is now sanitized and post-processed too (images, code chunks, details), instead of being rendered as raw markdown-it output.
- **The page scrollbar no longer shifts the layout left.** `.main-content` lost 8px of layout width on its right side to the scrollbar, moving centered content 4px left whenever the page was taller than the viewport — most noticeable when the side margins were narrow. The page scroller now uses `scrollbar-gutter: stable both-edges`: the native scrollbar stays visible and accessible, while a matching empty left gutter cancels its width so centered content remains at the viewport center whether or not the page is scrollable. Pages with full-bleed content opt out through Layout's `fullBleed` prop (the homepage cover/split hero sets it), so its cover carousel stays edge-to-edge instead of exposing background strips on both sides.
- **Mobile AI-generated content disclosure keeps its text.** At ≤768px, metadata collapses ordinary labels to icons, but its selector only exempted `.warning`; the AI-generated badge uses `.critical`, so only its triangle remained. The mobile rule now exempts both classes in the deferred and critical stylesheets, keeping the full “contains AI-generated content” text visible.
- **Recent stream cards no longer reserve a fixed 110px date column.** The date now sits right-aligned in the header row instead of taking a left column, while the title and featured badge share the row's left side; the summary gets the full card width. At ≤768px the date moves back above the title as the original single line. The featured badge sits next to the title with tighter `.25em .5em` padding, a `1rem` left margin and uppercase text. Mirrored in the critical and deferred home stylesheets so the first paint matches.

### Changed

- **File-card hover uses the accent glow.** Markdown file cards and the manager preview now share a `--card-glow-accent` token: hover/focus border and glow come from `--accent` (including the mobile active state), replacing the neutral highlight tokens.
- **The posts-page sort control joins the listing surface material.** `.sort-group` receives `mtl-surface--listing`; its duplicate border and background rules were removed from the critical and deferred blog styles.
- **Aurora header spacing tightened at small widths.** Mobile horizontal padding drops to `.5rem` (wide screens still cap at `2.5rem`), the reading header gets a `.5rem` left margin, and the mobile app-title margin drops from `1rem` to `.75rem`.

## [4.1.0] — 2026-12-23

> **Scope note:** 4.0.0 is the much larger compatibility boundary (content model, pages, translations, plugin config); 4.1.0 is mostly additive and keeps those data contracts readable. The visible weight is different: the Aurora surface split, Color Wash, Gallery and CMS Home make 4.1.0 feel like the bigger visual overhaul even though 4.0.0 requires more migration work.

### Added

- **Starfield background FX**: Background Studio adds **Starfield / 星点**, a seeded procedural night-sky effect. Star color defaults to pure white (`#ffffff`) and accepts any color; density controls star count, size scales their diameter, twinkle speed scales each star's cycle, and twinkle density sets the share of twinkling stars. Twinkle seed accepts a fixed integer for a repeatable sky or **Random (time seed)** / **随机（时间种子）** to resample from the current time; the CMS preview freezes that sampled seed per layer while editing. It is an FX preset rather than a texture because each star is independently animated; one deterministic generator feeds both the public site and CMS preview, reduced-motion disables twinkle, and clearing the color makes every star transparent.
- **Carousel instances are independent**. The built-in Carousel is a plugin data model, not a reusable library: `config.yml` holds only enablement and global behavior defaults, while slides and overrides belong to each placement (`homepage.coverCarousel` and each card’s `config`). The plugin-owned `content.yml` has been removed. New carousel cards snapshot the declared defaults into their own config; editors show the same effective defaults the runtime merges, and only whitelisted behavior fields can seed an instance.
- **Carousel indicator progress bar**. A new `showProgress` behavior toggle (plugin-wide default + per-instance override, default on) paints a progress bar inside the active slide indicator that fills over the current autoplay interval. It works for both the cover deck and card carousel and is exposed in the carousel schema and instance editor.
- **Independent system reduced-preference tokens**: the default theme now publishes `data-reduced-motion`, `data-reduced-data`, and `data-reduced-transparency` on `<html>` from `prefers-reduced-*` (plus `navigator.connection.saveData` for data) and updates them when the system preference changes. Reduced motion is no longer folded into low-end `data-perf=reduced`; the split hero reads the motion/transparency tokens, reduced transparency disables backdrop filters and promotes glass alpha to opaque, and reduced data skips decorative background image/video loading.
- **Featured MT-L surface feedback**: `.mtl-surface.featured` now recolours the existing `interactive--hl` state feedback variables with `--featured`. Spotlight hover/active/focus and listing active/focus borders and glows use the featured colour; idle surfaces are unchanged and no permanent outline is added.
- **Third-party ui-runtime intake contract**: ui-runtime selection is shared by Layout and the Vite alias resolver, and core components/pages now import ui-runtime-owned styles through `@chronicle-ui-runtime/...` instead of hardcoded Aurora paths (Layout keeps Aurora only as the explicit fallback for optional ui-runtime components). Added the ui-runtime contract (`ui-runtime/contract.ts` + `ui-runtime/README.md`) and engine-owned colour seeds (`--chr-seed-accent`, `--chr-seed-tint`, tint strengths and optional surface seeds) while retaining Aurora's legacy aliases during migration. Installing another `ui-runtime/<name>` package is sufficient for it to become the active ui-runtime; Aurora and `ui-runtime` are the internal terms, while the whole project remains a Chronicle Astro theme.
- **Appearance design import**: `chronicle-gen appearance import <source>` reads CSS custom properties from another Astro theme and writes a versioned Design Profile to `data/appearance/profiles/`, then maps the supported tokens into the existing `appearance` settings in `data/site.yml`. Sources may be a local theme directory, an npm package/tarball (including `npm:` specs), or a git URL (`github:` shorthand and `#ref` supported). The command reports extractor/provenance metadata and unmapped variables; `--dry-run` and `--no-apply` make previews non-destructive. Remote sources are cloned/packed into temporary directories with scripts disabled and never executed. No UI or schema copy is added for this import flow.
- **Generic instance settings editors**. `InstanceSettingsField` provides an optional title/description/Configure row and delegates to the shared modal-only `InstanceConfigModal`; `InstanceConfigModal` renders any registered instance schema through `SchemaForm` with a local draft where only Confirm emits a cloned instance. Cover-deck rows and carousel-card settings use the same modal without duplicating modal or draft logic. Instance schema/editor resolution is metadata-driven, and `ModalShell` now teleports nested dialogs to the body so nested editors are not constrained by a parent modal’s backdrop-filter.
- **Ribbon Drift background FX**: Background Studio adds one composition-led preset, **Ribbon Drift / 光带漂移**: a soft-focus field of Gaussian glows plus two bright, sinuous ribbons across the center/lower-right, with Ember Dawn as the default palette and three editable glow colors. Its geometry follows the cover artwork (the violet-tide composition) with sampled ribbon alpha masks, and is mirrored in the CMS studio and live previews. Both ribbons are always part of the FX and require no extra toggle.
- **Carousel fallback artwork and empty-state slide**: Manual slides that omit `image` now rotate through three built-in cover artworks (Aurora Night, Ember Dawn, Violet Tide), and recent-update entries without a cover receive the same fallback instead of being dropped. An explicit empty image (`image: ''` or `null`) opts that slide out and leaves it text-only. When a manual or recent source has no displayable content, an explicitly image-less placeholder slide shows the site title and subtitle with a localized “View Posts” CTA to the localized blog index. The built-in WebP artworks ship in the template public assets; the first slide gets a head preload through the resolved fallback URL. Recent-updates carousel entries explicitly exclude the Activity feed’s App-version-updated notice.
- **Performance developer tools**: `npm run test:performance` measures real production build wall time and browser Web Vitals (CLS with layout-shift sources, LCP/FCP/TTFB, long tasks/TBT, transfer bytes) on desktop and mobile under Slow 4G + 4× CPU slowdown. It can build a Git baseline in a temporary worktree for an apples-to-apples comparison, and writes optional JSON + self-contained HTML reports. `npm run test:all` runs the unit tests, the performance benchmark and the encoding check; carousel-specific behavior checks are intentionally not part of it. See `docs/performance.md`.
- **Carousel custom-content translations**: each manual slide now offers the Static Pages-style Translations editor in the CMS—choose a language with LanguageSelect, add/remove it, and enter translated title, description, link label and alt text. Values are stored per slide under `i18n`; empty fields are not serialized. The site resolves the current locale (including regional fallbacks such as en-GB → en) and falls back field by field to the base slide, while image, link and new-tab settings stay shared. The canonical demo ships zh-CN translated text for all three slides.

- **Built-in Carousel plugin**: `carousel` is a preinstalled data-model plugin whose `config.yml` stores only the enable flag and plugin-wide behavior defaults. Slides and overrides belong to each placement: the cover deck uses `homepage.coverCarousel`, and each card owns `config`. The plugin is not a reusable content library and ships no `content.yml`. It registers the `home-cover-deck` provider and the `carousel` card-flow type; `source` is either the manual ordered list or `recent` activity entries with the same fallback-artwork rules.
- **Managed Cover deck source**: `homepage.coverDeck` is one dynamic Select with default `auto`. Auto preserves the old behavior: use `data/homepage-cover.html` when present, otherwise the bundled Aurora cover. Explicit choices are `theme`, `custom-html`, or `plugin:<id>` for enabled plugins that declare `coverDeck` (currently `plugin:carousel`). The CMS Cover deck group discovers enabled providers, reports disabled/missing selections without erasing them, and includes a raw HTML editor for `homepage-cover.html` with save/reload/remove actions. Selecting a plugin never modifies the custom file; unavailable providers fall back to the auto chain.
- **Homepage full-width leading lane**: `cardColumns` may start with a column marked `fullWidth: true`; it renders before the regular grid and may hold cards such as the carousel. The manager uses one card-flow board for the leading lane plus up to three regular columns, so cards can be dragged between the leading lane and any column. The leading lane always exists in the editor (empty until used), serializes as `{ fullWidth: true, cards: [...] }`, and is omitted when empty. Regular columns keep their width/maxWidth settings; the regular-column limit remains three.
- **Post covers**: optional `cover` frontmatter on posts. Values may be an `https://…` URL, an `/assets/…` site path, `asset://file` for shared `data/assets/`, or a path relative to the post folder (`/post_attachment/<id>/…`). The resolved image is shown as an editorial cover on the post page and as a lightweight right-edge thumbnail in compact blog cards; featured cards stay text-only, mobile hides thumbnails, and the cover remains the social-preview image fallback when `image` is absent. The indexer, shared post index types, Astro content schema, template metadata, translation detail overrides and editor metadata flow all carry the field. The editor's Properties / Add-to-Workspace modals include the existing image picker + URL input, upload/clear actions and a live preview.
- **Immersive article covers and Posts → Cover Image controls**: article pages with a `cover` render the full cover inside a native collapsible disclosure above the article body; there is no cover-derived page background. The new `post.cover` settings live under Posts → Cover Image: `list` (show covers on article list cards, default true), `detail` (show the cover on the article page, default true), and `collapsed` (start the article figure collapsed, default false; the reader can expand it again). `normalizePostConfig` maps the nested settings to `postCover` defaults, list visibility gates only the `/blogs` cards, and detail visibility gates the figure. Article covers continue to feed the recent-updates carousel regardless of list/detail visibility. The real-build pipeline covers the three settings.
- **Post manager stays core-only**: the article list no longer renders `extensions.collections` chips/provenance; collection membership remains indexed for the collections plugin and its own pages.
- **Time-aware Home greeting**: the old Home kicker and page-title heading collapse into a smaller `<h1>` greeting. Local time selects 早上好 / 下午好 / 晚上好 / 夜深了 with a 欢迎回来 fallback (localized in English as Good morning / Good afternoon / Good evening / Still up? / Welcome back); the subtitle is randomly picked on each Home load or locale change from 26 curated lines per language (English and Chinese pools are independent).
- **CMS Home**: the Dashboard becomes Home (`/home`, alias of `/dashboard`). It opens with an auto-playing image carousel (site media from `data/assets`, with built-in illustrations as fallback), six quick actions (new article, posts, Preview server, Appearance, Files, Development Gallery), recently visited settings (recorded from real settings navigation in local storage, with suggested shortcuts when empty), the storage detail card, and a simplified App update card with the current version in large type. Home checks for updates automatically without a check button: current installs show the up-to-date text, and only when a newer version is detected does that status become a link to Version & preview (update actions stay on that settings page). Separate summary-number cards were removed: total/published/draft/featured counts now live in the recent-posts card, storage totals stay in the Space card, and the old standalone header version chip was replaced by the update card. The top-tags list is now a dependency-free SVG word cloud weighted by tag count and laid out deterministically, using the shared `font-semibold` utility so both `font-weight` and `font-variation-settings: 'wght' 600` apply, with a hover/focus tooltip showing how many times each tag is used; recent posts use a richer index-card flow with date, status, summary and tags.
- **Version & preview → Gallery**: the Version & preview settings page now has a Development Gallery card with an Open Gallery button (`http://localhost:8322/__gallery`), the `npm run gallery` command, and the URL. The same Gallery quick action is available from Home.
- **CMS language management (4.1.0)**: available packs are merged from `packages/template-astro/src/locales/registry/builtin.json` and installed packs in `registry/installed.json`; each pack's UI dictionary is auto-discovered from `src/locales/<code>.json`. The `language` block in `data/site.yml` stores the ordered `enabled` pack list; the first enabled pack is the default. One enabled pack builds a single-language site at the root without language routes; two or more build every enabled pack under its locale segment. Legacy `language.singleLang` is still read; `true` preserves the previous single-language behavior by keeping the first enabled pack. Language settings are the first Appearance group. The Appearance page edits the enabled list with a two-column card-list editor: drag packs between the disabled and enabled columns or use the arrow buttons, and drag the enabled column to order it. The language menu, UI lookup and generated plugin locale imports follow the enabled packs. Language management stays in the Appearance page for 4.1 and is planned to split into its own page in the next major release.
- **Language pack and plugin packages (4.1.0)**: npm packages with a `chronicle` metadata field can be installed from the CMS Plugins page (linked from Appearance → Language) or `chronicle-gen language|plugin add <package>`. Both surfaces accept an optional npm registry/install source. Plugins install to `src/plugins/<key>`; language packs install their dictionary to `src/locales/<code>.json` and update the installed-pack registry. The manager discovers installed external plugins from their package metadata, and the CLI also supports local tarballs, listing and `--force`.
- **CMS color-scheme lock**: `appearance.lockColorScheme` fixes readers to `appearance.colorScheme`, hides the reader color switch and ignores stored preferences. When the locked scheme is light or dark, the build strips the opposite color-mode CSS (including inline critical styles and plugin styles) and emits the active `data-theme` server-side. Locking to Follow System keeps both schemes because the operating system still chooses.
- **Aurora absorbs Aurora Lite; surfaces split into spotlight and listing.** The `aurora-lite` directory is removed and Aurora is again the active default theme. `mtl-surface` gains `--spotlight` and `--listing` modifiers while plain `mtl-surface` remains a spotlight-compatible fallback. Spotlight keeps Aurora's persistent glass and immediate hover glow. Listing uses the former Lite states: faint idle fill/half-strength border, glass on hover without glow or scale, and Aurora's hover material plus scale on active/focus-visible. Listing is applied to repeated card/roster entries (home stream/activity/blog cards, friends, collections, taxonomy, related posts, search results); spotlight is used for the single focal blocks (AI summary, inline TOC, previous/next navigation). The inset shadow is weakened rather than removed (dark alpha 0.4→0.2, light 0.1→0.05); Markdown `<details>` uses the static spotlight base, and container focus-visible uses the Lite active material/elevation.
- **Color wash for light and dark modes.** `appearance.colorTint` (`off` | `theme` | `custom`, default `off`) selects one color source shared by both modes: the current accent or `appearance.colorTintColor`. It mixes only into the page background and `.mtl-container`; `.mtl-surface`, `.mtl-inset` and overlay materials stay untouched. `appearance.colorTintStrength` (1–100, default 20) scales the relative wash strength: at 100% the mix is 12% in light mode and 20% in dark mode; the default 20% gives 2.4% light / 4% dark. This is implemented in Aurora only.
- **Keyboard focus states**: the interactive surface/card system styles `:focus-visible`. Spotlight mirrors its hover state; listing mirrors its active state. Card links wrapping a surface style that surface while focused, and clickable search/friend cards are keyboard focusable with Enter/Space activation. Focus scaling respects `prefers-reduced-motion`.
- **Development gallery (`npm run gallery`)**: a dev-only `/__gallery` route keeps the complete `markdown-showcase`, abstract material/control primitives, palette and images as a static fixture (no demo data is required) while loading the active site data for actual appearance and background settings. The command sets `CHRONICLE_GALLERY=1` internally for its Astro dev process; the config injects the route automatically, so no manual environment flag is needed. The toolbar can hide page content to show only the background layer, hide the background layer, and switch light/dark for review; query parameters preserve both visibility states. The command opens the browser directly, and while gallery mode is active both `/` and `/gallery` redirect to `/__gallery`. Production builds never include the route.
- **Animated surface materials and English-only modifier lab**: `.mtl-surface` and `.mtl-container` now animate background, border-color, box-shadow and transform over 0.2s; `prefers-reduced-motion` disables the transitions. On the Listing surface, hover/active states require `.interactive`, scale requires `.interactive--motion`, and edge glow requires `.interactive--hl`. The Gallery is English-only and includes a Surface modifier lab that toggles those three classes on the Spotlight and Listing samples; its Overlay sample stays static and never glows. Gallery copy is trimmed to labels, and color swatches now run full width with each token shown separately as a background fill and as foreground text. Hero pills are replaced by a standalone CSS stats report driven by the production CSS artifacts in `dist/`: file count, raw/Gzip/Brotli totals, average and largest size, plus raw/Gzip/Brotli sizes for every file. Background layers use a vertical list with one full-width row per layer.
- **Markdown summary and file-card materials**: `<details>` summaries are back on the static spotlight state (no interactive hover, glow or scale) in both the published article and the manager preview. File cards use the equivalent of `mtl-surface interactive interactive--hl interactive--motion` from the shared Markdown stylesheet: spotlight glass at rest, with highlight and scale on hover/focus. The shared stylesheet keeps both rendering pipelines in sync without adding material classes to the generated markup.
- **Unified copy icon**: every copy action now uses the same overlapping-page SVG — Copy Markdown at the top of an article, fenced-code copy buttons on both the published page and manager preview, TeX copy, manager code-block copy, file-manager Copy Link and background-layer duplicate. Legacy copy glyphs were removed.
- **Post rail controls use `mtl-container`**: the right-rail controls/TOC card toggles and the left-rail collapse handle carry the shared `mtl-container` material in every state, including collapsed and pinned views. Their component CSS now keeps only positioning, sizing, icons and label motion; JS only adds the container material to open panel groups.
- **Tag cloud listing surface**: tag-cloud chips in the home taxonomy block and dynamic search tag cloud now use `mtl-surface mtl-surface--listing interactive interactive--hl interactive--motion`. Their local CSS only keeps layout, count and selected/featured color states.
- **Per-side rail float settings** under Posts → Sidebars: `post.rails.leftAlwaysFloat` and `post.rails.rightAlwaysFloat`. When enabled, that rail stops reserving width and uses the same floating state as on narrow screens (left overlay; right compact toggles). Defaults to off.
- **Compact right-rail three-state cards**: both controls and TOC have collapsed, toggle and expanded states, derived from the rail's open/view pair. Collapsed (the original folded form) is the controls icon above the TOC line stack; the toggle state is the full-width switch card the other component becomes while a panel is open, with `mtl-container`; expanded is the normal panel. The toggle cards and expanded panels swap with a simple CSS squeeze animation (grid rows plus height/width transitions); the expanded TOC panel has no outer padding; the collapsed state carries no `mtl-container` and keeps only the blur (border-color and background transparent); all rail movement shares one 0.28s timing, and the collapsed TOC keeps its original height/spacing while max-height animates. In the compact controls flow each plugin card keeps its expanded styling, and the flow uses the same card gap as the expanded rail. The TOC and controls group containers own `mtl-container` in their expanded state; the TOC content follows its group width immediately instead of lagging behind a width transition, and the controls flow scrolls inside its group card so its scrollbar remains visible. Clicking a toggle pins the open panel while focus stays within the rail; hover-only opening still closes when the pointer leaves. The rail's initial expanded/mini mode is now set inline before its children are laid out, preventing the narrow-width first-paint fly-in/flash. Works with a TOC-only or controls-only rail, and the compact controls panel now shows every widget (the old narrow-screen single-item carousel rule and its prev/next buttons are gone).

### Changed

- **Published artifacts stay out of the repository**. Generated performance reports, screenshots and audit HTML are local evidence only, not tracked release content; the report output directories are ignored.
- **Usage-aware responsive image ladder (4.1.0)**: width variants are limited to **160w / 360w / 720w / 1440w**; 480w and 960w are gone. Placements map to exactly one tier: avatar → 160w; thumbnail and card → 360w; inline, carousel card and unclassified default → 720w; fullscreen/hero → exactly one of 720w or 1440w chosen from the source width (≥1440 → 1440w, ≥720 and <1440 → 720w, below 720 → no tier). No placement or build path ever upscales beyond the original width. `srcset` lists only the tier requested by that placement; `sizes` remains a browser-selection hint and never decides what gets encoded. Explicit Markdown pixel hints (`=W`, `=WxH`, including the pixel width derived from `=xH` + the real aspect ratio) override the inline tier by rounding up to the next ladder step, still bounded by the source width; percentage-only hints cannot select a pixel tier and keep the inline 720w default. Sources smaller than the requested tier get no compressed width variant and stay on the original file. A source used by several placements gets the union of their tiers encoded once.
- **Demand-driven image build and per-variant cache (4.1.0)**: the Astro asset pipeline reads the finished HTML and stylesheets once into a reference index (O(1) lookup per candidate), then encodes/copies only compressed URLs that are actually referenced. An unreferenced image keeps its original only and skips metadata/hash work; removing an old reference stops producing that variant. The persistent cache is keyed by source hash + width + format + quality, so adding a usage or tier only fills in missing files instead of recompressing existing ones. After sync, the build validates every local compressed URL referenced by HTML/CSS using the same index and fails with the missing paths rather than shipping broken `srcset`/`image-set` entries. Dev servers synthesize only legal, non-upscaled tiers on demand.
- **Attachment compression shares the same rules (4.1.0)**: post attachments (`post_attachment/<id>/…`), page attachments (`data/pages/…`), about-page media, shared assets, background, avatars and branding all use the same 160w/360w/720w/1440w usage ladder and demand-driven cache. Markdown attachment images default to inline 720w; explicit `=W` / `=WxH` / `=xH` hints select tiers exactly like `/assets` images. Unreferenced attachments keep the original only (no compressed variants); per-variant cache entries are isolated by source location as well as source hash + width + format + quality, so attachments with the same filename in different posts/pages do not collide.
- **Explicit background layers and CMS previews use compressed media (4.1.0)**: image layers now emit `<picture>` AVIF/WebP `srcset` candidates for cover/contain/fill and `image-set()` candidates for tile/custom CSS backgrounds (no direct original request); video fallback posters use the same candidates. Background Studio, its settings card and the CMS shell preview fetch intrinsic dimensions and request the same candidates through on-demand dev variants. The global blur radius is never used as a compression multiplier. The legacy `data/background/` discovery fallback and its legacy compressed-candidate fields remain readable for 4.x compatibility; the 5.0 cleanup boundary in `docs/5.0-plan.md` is unchanged.
- **Video layers are transcoded by layer geometry (4.1.0)**: saving a new explicit video layer runs ffmpeg through the existing background video pipeline with a target maximum height derived from the layer: fullscreen/background layers use the 1080p cap, while tile/custom layers scaled below 100% get a lower proportional cap (bounded to 360p–1080p; never derived from blur). The converted video gets its own `-h<height>.mp4` URL and a first-frame poster is saved as the layer fallback; the original upload is not rewritten. Re-saving an already-converted layer reuses it, and unreferenced videos are never transcoded. The legacy single-background converter names and API remain available when `outputBase` is omitted.
- **Aggregated CI checks without fail-fast (4.1.0)**: `scripts/ci-checks.mjs` runs typecheck, Astro types, encoding, command docs, Markdown parity, export checks and unit tests in one pass. A failure no longer skips the remaining independent checks; blocking failures still fail the job, while advisory checks (`check:encoding`, `check:commands`) are reported as WARN and listed in the final summary. Build-dependent gates (demo build, base-path link audit, plugin isolation matrix) remain separate workflow steps because they consume the fetched fixtures and built artifacts. Unit tests now use self-contained temporary image fixtures and only enforce the scaffold starter's color-scheme keys, so downstream repos with custom data, READMEs or no demo/ checkout can run the same gate.
- **Article card covers are thumbnails only**. Featured cards never render a cover and keep their original column size. Compact cards place a small decorative cover on the right edge, fading inward at 50% opacity; it is an absolute overlay behind the copy and reserves no right padding, so the text column stays exactly as wide as on a coverless card. Mobile (≤768px) hides it. Cards have identical dimensions with or without a cover.
- **Cover delivery is demand-driven**. Compact covers emit only the 360w AVIF/WebP candidate with native lazy loading, async decoding and low fetch priority; mobile uses a desktop-only `<source media>` and makes zero cover-image requests. On the article page the cover stays after the title/metadata and before the TOC/body, with expanded/collapsed states; it is a foreground figure only.
- **Homepage carousel images load in stages**. Only the first slide is eager; later slides live in inert `<template>`s and hydrate on activation or during idle after the active slide has loaded. The first slide is declared through the plugin `headPreloads` contract so the hero image is in `<head>` as an AVIF `imagesrcset`.
- **Full-screen cover carousel redesign**. The cover deck is now an edge-to-edge, full-viewport image with its title anchored at the center-left. Indicator dots sit directly above the title; the borderless previous/next controls remain at the left and right edges with larger chevrons. The full-screen deck uses a top fade instead of a bottom fade. The compact card carousel uses the standalone filled treatment and CMS dashboard sizing described below. Text, overlays, indicators and controls now respond to light/dark (including system-follow) mode, and all built-in labels/ARIA descriptions are localized through the carousel locale pack (new keys for the region/slide roles, pagination and go-to-slide actions in English and Simplified Chinese).
- **Standalone filled card carousel**. The card-flow carousel no longer renders inside a second “Featured / In focus” panel shell; it is the rounded, image-filled carousel card itself, wrapped with the same `mtl-container` fallback material (border, shadow, overflow clipping) as the other home cards. Its width is constrained to the card-flow grid track / `cardFlowMaxWidth` and its viewport is explicitly capped so the carousel cannot overflow narrow columns. The card uses the CMS dashboard carousel’s element sizes: a 350px stage (300/260px responsive), rounded-20px shell, `clamp(1.25rem, 2.1vw, 1.9rem)` title, 0.9rem body, 0.76rem/650 CTA, 34px controls and the same copy padding/gaps. The placeholder keeps the normal carousel slide/card typography and link CTA, using only the default cover’s copy, localized CTA label and blog-index target (the default theme cover and placeholder now share `home.viewPosts`).
- **Hover-revealed carousel arrows**. In both the cover deck and filled card carousel, previous/next buttons are opacity-hidden at rest and fade in only when the pointer enters a left/right side hotspot. Keyboard focus still reveals them and coarse-pointer/touch devices keep them visible. The hotspots are pseudo-elements on the existing arrows container, so no extra DOM is added and the arrow elements remain clickable above the hit area.
- **Focus Content covers are right-side thumbnails**. Homepage `RecentCard` entries with a cover now use the same decorative listing treatment as compact article cards: the image is a 50%-opacity, left-fading thumbnail absolutely positioned at the right edge behind the copy. It reserves no right padding or grid row, so the text column keeps its full width and the cover never increases the card height beyond its text-only layout. At ≤768px the thumbnail is hidden and the card keeps its normal single-column text height. The post page’s `post-cover-summary` disclosure now also carries the `mtl-surface--listing` material class.
- **Article cover preview and natural sizing**. The post cover now uses the rendered-markdown image container (`md-image-container` → `md-image-wrapper` → `img.md-image`) and adds its loaded/error hooks, so clicking the cover opens the same FilePreviewModal as a markdown image. The frame is centered and shrink-wrapped to the image: local intrinsic dimensions set an inline aspect ratio, responsive candidates derive from the displayed width, and the image keeps `object-fit: contain` with a 480px maximum height instead of being stretched full-width or cropped to 16:8 / 16:10. Critical-post CSS mirrors the frame so first paint reserves the actual ratio. The cover is never painted as a fixed/blurred page background: the backdrop markup, its runtime/critical CSS and the duplicate eager image request are removed, so the post keeps the normal site background even when a cover is present.
- **Removed the example right-rail plugin**. `rail-example` is no longer shipped in the template plugin registry/storage map, starter data or generated plugin list; the three demo cards are gone. The right rail itself and its TOC/controls/widget behaviours are unchanged.
- **Demo coverage** — the demo site uses the built-in Carousel for its cover deck only and carries its three bilingual slides in `homepage.coverCarousel` (not in a plugin library). It includes the bilingual “Covers & Carousel: A Calm First Screen” guide, now documenting independent cover/card instances, per-instance schema editors and the plugin’s config-defaults-only model.
- **Build/runtime root-cause pass**. The generator now caches parsed site/plugin YAML by file stat (mtime/ctime/size) and clones the merged root, so each page no longer re-reads and re-parses the same plugin configs; recent-update git snapshots remain memoized for 30s and the full Inter faces now cover extended letters only so rare symbols do not fetch the 352KB face. The public site's two Ribbon Drift alpha masks moved out of global.css into cacheable `/carousel/ribbon-drift-mask-{a,b}.png` assets injected only by a Ribbon Drift layer; core CSS dropped about 102KB raw (global.css 146KB → 44KB), the measured `/zh/` core-CSS transfer fell 179,884 → 77,462 bytes, total page transfer 466,034 → 377,005 bytes (-19%), and the single-run desktop LCP/CLS improved 1048 → 932ms / 0.00486 → 0.00203. The build-time base/global mirror check now passes for every emitted page: the two missing interactive `:focus-visible` transform rules were mirrored into critical-base.css, eliminating the 97 build CLS-risk warnings. The figures above are verified post-optimization measurements.
- **CMS startup no longer waits on update/build status checks**. The remote app-update lookup used synchronous `git` config/ls-remote subprocesses inside the Vite request handler; with a stalled proxy it froze the event loop for ~22s, delaying even local `/data/site.yml` requests to the same time. It now uses async child-process I/O, a shared in-flight lookup and the existing TTL cache. Preview/Gallery status probes are coalesced and briefly cached server-side, client polls are single-flight, start after first paint via `requestIdleCallback` (with a fallback), and idle polling is 1.5s instead of 500ms. A local data request made 80ms after starting the update check now returns in ~0.12s while the remote check continues in the background; the fixed CMS dashboard appeared in ~0.39s in the browser smoke test.

- **Multi-language builds share one Astro pass (4.1.0)**: the generator injects language-prefixed page routes for every enabled locale instead of running a complete Astro build per locale. Content indexing, image processing, CSS bundling and shared assets are paid once; the output assembly still writes the root redirects and no-language files. Set `CHRONICLE_MULTI_BUILD=per-locale` to keep the old build path for debugging.
- **Appearance config key rename (4.1.0)**: `appearance.theme` is now `appearance.colorScheme`; `appearance.locale` is removed because language settings moved to the `language` block in `data/site.yml`, edited on the Appearance page. Legacy `theme` remains readable by the template, and the Manager maps an old `theme` value to `colorScheme` and removes `theme`/`locale` when the appearance form is saved. The default color scheme now applies before first paint instead of waiting for the runtime script.
- **TOC is core, article tail stays a plugin**: TOC extraction, inline/floating TOC, the right-rail TOC and mobile TOC controls now live in the core template instead of `reading-experience`. The core TOC is registered through the same sidebar-slot and CornerActions contribution contract as plugins, as an always-on core contribution. The `reading-experience` plugin retains the article-tail blocks (related posts, previous/next, sharing, author card) and its id for existing configuration compatibility. Legacy TOC settings under `data/plugins/reading-experience/config.yml` are still read; new sites write them under `post.toc` in `site.yml`.
- **Blog-card tags** stay on one line. When they overflow they scroll horizontally inside the tag strip with a right-edge fade.
- Removed the TOC-specific `tocPinRight` setting, the legacy `tocFloatAlwaysExpanded` key and the `floatPreference` rail hint. The TOC is always an in-rail item; rail occupancy is controlled by the new per-side always-float settings, and the standalone floating-TOC fallback is gone.

### Fixed

- **Bundled ui-runtime is fixed**: removed ui-runtime directory scanning and active-runtime selection; Layout, critical CSS, and the `@chronicle-ui-runtime` alias now always use the bundled `src/ui-runtime/aurora` implementation. No additional ui-runtime directory can silently take over at build time.
- **Localized tag search-link label**: tag search links now use the localized tag display name in their `aria-label` instead of the canonical raw tag.
- **Homepage recent tag labels**: the homepage recent list now uses the same localized tag resolver and tag metadata as post cards and tag links, so explicit localized display names are shown consistently there too. Canonical tags and search-alias matching stay unchanged.
- **Preset tag localized display defaults**: in the preset-tags editor, the first localized alias for each language now defaults to `display`; later aliases default to `alias`. Handwritten configs keep their existing semantics: a locale-qualified alias without `kind` is a display-name candidate, while an explicit `kind: alias` remains search-only. Added the missing `search.search` translation key used by the search button title.
- **Carousel colours follow the site accent**: carousel CTA, active indicators, tinted surfaces, supporting copy and the CMS card-type tone now derive from `--accent` / `--accent-dark`; hard-coded emerald variants are used only as `var()` fallbacks when the host provides no accent token.
- **Carousel autoplay is now built on Embla**: the carousel engine now uses `embla-carousel` 8.6 with `embla-carousel-autoplay` instead of a hand-written slide timer. Autoplay is configured with `stopOnFocusIn: false` and `stopOnInteraction: false`, so focus/arrow/dot clicks never pause it; `prefers-reduced-motion` only removes CSS transitions and does not disable playback; hidden-tab pausing/resuming are handled by the plugin. Hover pause freezes the progress and remaining time, then writes the saved remainder into the plugin's per-snap delay before resuming, so `pauseOnHover` continues from where it stopped instead of restarting the full interval. The indicator progress bar is painted in `requestAnimationFrame` from the plugin's `timeUntilNext()`, so it stays in lockstep with the next slide and ancestor opacity/filter/transform changes during split-hero scrolling cannot restart or desync it. A real slide container keeps the existing deck/card styling while Embla translates the track; the `AbortController`/`astro:before-swap` cleanup destroys Embla and its progress loop on soft navigation. New `transition` (slide/fade/instant, default slide) and `parallax` (0–200%, default 0) options: fade uses `embla-carousel-fade`, instant uses zero duration, and `prefers-reduced-motion` forces slide to fade while fade/instant stay as selected. Animated transitions use a staggered opacity-only hero handoff (title → copy → CTA; instant skips it), and slide transitions offset hero content by the parallax percentage relative to image motion (0 fixed, 100 follows, above 100 faster) with staggered outgoing/incoming content opacity.
- **Lower-resolution responsive imagery for cards**: article-list and Recent-covers thumbnails use the 360w tier, collection index covers use the card 360w tier while the fullscreen collection cover picks 720w/1440w from its source width, carousel cards use 720w and carousel heroes use the single fullscreen tier, and Friends small/large avatars use 160w while the top-lg cover uses inline 720w. Internal images carry accurate `sizes` hints and usage declarations so browsers request compressed candidates instead of the original.
- **Background layers no longer paint above collection detail covers**: paint order is now explicit instead of mixed numeric z-index values. The background owns an isolated stacking context below the app, with semantic local slots ascending from 0 for surface, image, effect layers, video and overlay; the app is isolated at content level 1, and `detail-cover-bg` uses the app-backdrop slot. New background effects can no longer escape their stack or compete with content ordering.
- **Collection fullscreen cover beats high background z-index deterministically**: `#chr-bg-layer` now carries an inline `style="isolation:isolate;z-index:var(--chr-z-background)"` hard guarantee in addition to the theme CSS, so even a `.bg-layer` with z-index ≥1 (or a background layer forced to z-index 9999) stays local to the background stack below `#app` and `.detail-cover-bg` if a theme/cascade override omits the rule. The cover's `opacity: .7` was removed (in both component and critical CSS), so background layers can no longer show through the fullscreen cover either. The real-build browser regression asserts the collection cover paints above such a layer.
- **Build notification progress**: CMS build notifications now show a determinate bar driven by the generator’s explicit `▸ 1/3 content-model preflight`, `2/3 astro build`, `3/3 sync output` milestones, with the localized phase name beside the percentage. Browser builds expose the active phase through `/api/preview/status`; Electron streams the same milestones over `build:progress` instead of leaving the bar in its indeterminate scan animation.
- **CMS background without layers**. Clearing every Background Studio layer could fall through to the legacy `.bg-image` path, repainting a stale blob URL and leaving `#chr-bg-layer.is-ready` active. An explicit layer stack (including `[]`) now owns the CMS background: the legacy image is cleared, pending blob renders are cancelled, and the stored layer list is respected even when empty. The site-side layer rendering is unchanged.
- **Carousel homepage CLS**: plugin-owned deck geometry was arriving with deferred component CSS, causing first-paint hero reflows (measured desktop CLS 2.07 on Slow 4G in the regression fixture). The Carousel manifest now contributes its stylesheet to homepage critical CSS, and Layout server-renders an explicit `home-hero-page` class instead of relying on a timing-sensitive `:has()` match for the zero top padding. CLS is a stable ~0.005 desktop / ~0.0007 mobile. Preloading the first image via the plugin `headPreloads` contract also recovered LCP from ~1.56s to ~0.8–0.9s, close to the text-focused baseline.
- **Footer layout shift**: short collection/friends pages moved the footer ~360px when a JS `is-stuck` class was added/removed before layout settled. `.main-content` now uses a flex-growing content wrapper and the footer stays in normal flow at the viewport bottom; no sticky state class is needed.
- **Blog-card and article-cover first paint**: cover thumbnail geometry is part of `critical-blogs.css`, and the foreground article-cover frame and natural-ratio sizing are mirrored in `critical-post.css`. On the canonical demo this removed the thumbnail-driven `/blogs/` shift (CLS 0.152 → 0.0035 desktop, 0.060 → 0.0007 mobile) and the uncollapsed article-cover shift (CLS 1.45 → 0.017 desktop, 1.19 → 0.0008 mobile). The detail cover is preloaded in `<head>` with responsive candidates sized to its natural-ratio display width; it is not used as a page background.

- **Critical CSS now follows the actual page locale.** The page-type check hard-coded `/en` and `/zh`, so a single-language homepage at `/` received no homepage critical CSS; the demo homepage CLS under Slow 4G + 4× CPU dropped from 0.66 to 0.0007. Blog and post critical CSS now also work for single-language roots and custom locale segments, including trailing-slash routes such as `/blogs/`.
- **Collection detail critical CSS covers its fixed cover layer.** The component-local `.detail-cover-bg` geometry was missing from the plugin critical sheet, so the cover image occupied flow height until deferred CSS landed (mobile CLS 0.59). The critical sheet now mirrors that geometry; the measured CLS dropped to 0.0007.
- **Static pages and rail posts keep their final widths on first paint.** Static content pages now use the 1000px container in critical CSS (rail posts use 1440px), and rail posts reserve the right-rail grid track before its markup arrives. This removes the 1440→1000 manual-page shift (CLS 0.14→0.004) and the desktop post width shift (0.22→0.016).
- **Slideshow and complex Markdown first paint.** Slideshow CSS is kept render-blocking (the page bundle pipeline now respects `data-render-blocking`), and its fit-to-width zoom is seeded before paint; slideshow CLS is 0.002. The bold Inter fallback now uses the same 106% scale as the regular fallback, keeping complex Markdown from reflowing when Inter swaps in.
- **Single-mode navigation switches are actually hidden.** The popup rows set `display: flex`, which overrode the DOM `hidden` attribute. Single-language builds now omit the language switch, and `appearance.lockColorScheme` omits the color/theme switch, via a scoped `[hidden]` rule in the navigation styles. When both switches are hidden, the separator above Visual Effects is omitted too, so the settings card has no orphan divider.
- **Height-only Markdown image hints (`=x300`) now scale proportionally.** The image itself receives the height (width stays auto) in both the site and CMS previews, instead of sitting inside a column-wide fixed-height wrapper where it was cropped. Local image dimension lookup now strips the deploy and locale base path before resolving a file, so `asset://` and localized attachment images get their real aspect ratio at build time.
- **Featured blog cards now animate background transitions** so the Aurora listing surface material change is smooth on featured cards.

### Docs

- The appearance and site configuration guides now declare **Applies to 4.1.0 and later** and explain CMS-managed language packs (ordered `language.enabled`; legacy `language.singleLang` tolerated), the Appearance-page language manager, `appearance.lockColorScheme`, the Color Wash fields, and the removal of `appearance.locale`.
- Chinese demo guides now translate human-readable code comments, labels, image captions, example profile copy and Mermaid node labels, while leaving keys, identifiers, protocol URLs and proper nouns unchanged.

## [4.0.5] - 2026-12-11

### Added

- **Copy Markdown / View source** on post pages: two icon buttons at the top-right of the title, so the header gains no extra row. `View source` is a plain `target="_blank"` link to `/post/<id>/source.md` (served as `text/plain`) — the browser renders it in a new tab like "View page source", no custom modal. `Copy Markdown` fetches the same file only when clicked (zero prefetch), turns its icon into a spinning arc while the request is in flight, switches to a checkmark when the clipboard write succeeds (1.6 s), and falls back to `execCommand` outside secure contexts. The buttons are borderless with a transparent background; hover paints `var(--hover)`. The source is never embedded in the page: inlining it would add ≈1× the article's raw size to every page.

### Changed

- **Plugin configuration moved out of `site.yml`** into `plugins/<id>/config.yml` (`search`, `comments`, `reading-experience`, `slides`, `ai-enhance`, `friends`, `collections`). Each file keeps `enabled` at the top and the plugin's own fields under the key its schema expects (`search:`, `comments:`, `reading-experience:`, `slideshow:`), so the plugin files are now the single source of truth for the demo.
- The merged-settings loader no longer drops the `enabled` flag from `site.yml` when a plugin config file exists but does not declare it; a config file only overrides what it actually contains.


- The friends page reads `settings.globalStyle` (the enriched key now matches the config key); older `friendsGlobalStyle` data is still accepted when reading the config.
- `npm run check:critical` also covers the friends plugin page (`/en/friends/`).

### Changed

- **Sidebar rails are declared by plugins, allocated by core.** A slot contribution may carry
  `sidebar: { side, width, collapsible, collapseBelow, floatPreference }`;
  `getSidebarDeclarations()` resolves the per-side requirements and the post page writes the
  gutter variables plus the collapse media queries into `<head>`, so the first paint already has
  the final width (no layout manager, no JS reflow). Core CSS consumes only
  `--rail-left-w` / `--rail-right-w`; the hardcoded `:has(.toc-float)` rules and the collection
  nav's critical padding rules are gone.
- Left rail (collection nav): 280px, collapses below 1200px. Right rail (floating TOC): 240px,
  collapses below 900px, and `floatPreference` keeps it floating when it is the only occupant and
  the reader has not pinned it (`tocFloatAlwaysExpanded`).
### Fixed

- `tocFloatAlwaysExpanded` never took effect: the floating TOC read `settings.post.toc` while the reading-experience plugin enriches `settings.post.postToc`, and the component's destructuring defaults (`collapsed = true` / `alwaysExpanded = false`) made its fallback branch dead code. It now reads the enriched key (legacy `toc` still accepted) and, in `always` mode, neither the server-rendered `collapsed` class nor the mouse-leave handler collapses the panel. Verified both directions: `true` → `data-toc-mode="always"` with no `collapsed` class and the panel stays open after the pointer leaves; `false` → collapsed by default.

### Docs

- `friend-config` now documents that `homeUrl` is accepted as an alias of `link`.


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
