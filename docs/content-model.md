# Content model

Chronicle is content-as-data: `data/` is the only content root, and it belongs
to the site, not to the code. `npm run update` replaces the framework and keeps
`data/` untouched, so the layout of that directory is the product's most
important contract.

`data/site.yml` pins the contract version:

```yaml
contentModel: 1
```

The number is independent of the app version — see
[docs/versioning.md](versioning.md) for the rules and the upgrade path.

The renderer reads `data/` directly, and `src/content.config.ts` exposes the
same files as typed collections (`posts`, `pages`) through custom loaders. Both
paths share the rules in `packages/shared/src/posts.ts` /
`packages/shared/src/pages.ts`, so a build and the CMS cannot disagree about
what counts as a post or a page.

## Layout

```text
data/
  site.yml                 core site settings + contentModel marker
  profile.yml              author profile (name, bio, links, avatar flags)
  plugins/
    <plugin-id>/
      config.yml           plugin enable flag + behavior settings
      content.yml          plugin-owned content (friends, collections)
  posts/
    <id>/index.md          folder shape — attachments live next to it
    <id>.md                flat shape — no attachments
    index.json             derived index (generated; never edit)
  pages/
    about/index.md         the about page → /p/about/ (`/about/` is a legacy redirect)
    <id>/index.md          custom page → /p/<id>/
    <id>.md                flat legal page
  __about__/index.md       pre-4.0 about page (read-only fallback)
  assets/                  shared assets → /assets/…
  avatar/                  author avatar (first image wins)
  background/              background media + background.yml
  branding/                optional favicon/icon overrides
```

Each plugin owns `data/plugins/<plugin-id>/`:

- `config.yml` — `enabled` plus the plugin's settings schema data
- `content.yml` — only for content plugins (friends cards, collections tree)

Legacy data directories (`data/friends.yml`, `data/collections.yml`, plugin
sections in `site.yml`) remain readable until the migration is run:

```bash
npm run migrate:plugins   # after migrate:v4 for a 3.x data directory
```


Anything under a `.` or `_` prefix is reserved and ignored (`_drafts/`,
`.DS_Store`).

## Posts

A post is either a folder with `index.md` (attachments allowed) or a single
flat `<id>.md` file. Both shapes share the same id, frontmatter and URL; adding
an attachment is the only reason to prefer a folder. A flat file needs
frontmatter to count as a post, so a stray `README.md` under `posts/` is
ignored. A folder and a flat file with the same id are an error.

| Field | Type | Notes |
|---|---|---|
| `title` | string | Falls back to the id |
| `date` | date / ISO string | Display + sort order |
| `updatedAt` | date / ISO string | Optional; shown as "last edited" |
| `status` | `draft` \| `published` | Defaults to `draft`; only published posts get a page |
| `tags` | list or `a, b` string | Free-form; canonicalised through `tags.yml`; no tag pages |
| `featured` | boolean | Featured flag; the 3.x `featured` / `精选` tag is folded into it and removed from the tag list |
| `summary` | string | Falls back to the first paragraph |
| `image` | URL / `/path` | Social-preview card image |
| `cover` | URL / `/path` | Optional editorial cover image. Accepts `https://…`, `/assets/…`, `asset://file`, or a path relative to the post folder. Rendered on the post page, blog listing cards and the home article stream; it also becomes the social-preview image when `image` is not set. Set it in the editor's Properties panel or in frontmatter directly |
| `author` | string, `a, b`, or list | `$site$` expands to the site author |
| `font` | `sans` \| `serif` | Per-post typography override |
| `type` | `article` \| `slides` | Defaults to `article` |
| `marp` | boolean | `true` is shorthand for `type: slides` |
| `aiGenerated` | boolean | Marks AI-written posts |

Posts are rendered by markdown-it (articles) or Marp (slides), never by
Astro's markdown pipeline; MDX is not supported. Relative links and images in a
folder post resolve next to its `index.md` (`/post_attachment/<id>/…`), while
`asset://…` points at `data/assets/` and `post://<id>` links to another post.

Route: `/<locale>/post/<id>/` (`en`, `zh`).

### Translations

A post is translated with sibling files — no separate content directories:

```text
posts/<id>/index.md            source (folder shape)
posts/<id>/index.en.md         English translation
posts/<id>/index.zh-CN.md      Chinese translation

posts/<id>.md                  source (flat shape)
posts/<id>.en.md               English translation
posts/<id>.zh-CN.md            Chinese translation
```

Locales are `en` and `zh-CN` (aliases such as `zh`, `en-US` and `zh-Hans` are
normalised in file names and frontmatter). A translation file may translate
`title`, `summary`, `tags`, `image`, `cover` and `updatedAt`; everything else comes from
the source post. If `summary` is omitted, the index derives one from the
translated body's first paragraph, so list cards and search show the reader's
language instead of the source summary. It also carries the AI fields:

| Field | Meaning |
|---|---|
| `lang` | Source language of the file (`en` / `zh-CN`); on the source file it marks the original language |
| `aiTranslated` | Optional marker an external AI translation tool may set on the file it generated. Chronicle does not ship a translation engine; ai-enhance only renders the badge. Do not hand-mark human translations |
| `sourceHash` | Optional fingerprint of the source body the translation was made from. When present, the build compares it to the current body and flags stale translations. Hand-written translations may omit it (no staleness tracking); run `npm run translation:hash -- <id>` to set/refresh it after the source is final |

Translated display fields are indexed too, so the reader's language wins beyond
the post page: list pages, home cards, collection trees, prev/next, related
posts, search results and the RSS feed use the translation's `title`, `summary`
and `tags` when one exists (falling back to the source). The index carries
`translationTitles`, `translationSummaries` and `translationTags` for this.

Search follows the same split: the **body** is matched only in the active
language (falling back to the source only when no translation exists), while
**title/tag suggestions** match the localized labels, canonical tags, aliases
and source titles — typing `guide`, `guides` or `tutorial` on the Chinese site
still suggests 「指南」/「合集指南」, and the suggestion/results labels are
localized.

When the requested locale has no translation file, the source post is rendered
instead and marked as untranslated (the page shows a notice); posts with no
translations at all keep behaving as single-language posts. `hreflang`
alternates are emitted only for locales with real content — the source language
plus translations — with `x-default` pointing at the source language, so a
fallback page is never advertised as a translation.

`sourceHash` is an FNV-1a hash of the source body (frontmatter ignored, CRLF
normalised). It is optional: when present and no longer matching, the build
marks that translation stale and the post page shows an "out of date
translation" notice; when absent, the translation is simply never marked stale.
Hand-written translations can omit it, or set/refresh it with
`npm run translation:hash -- <id>` after editing the source body.

## Pages

`data/pages/` holds standalone pages. `about` is a normal page (`/p/about/`; `/about/` is a legacy redirect);
every other page renders at `/p/<id>/`. `/legal/<id>/` remains a legacy alias.
Page ids must be lowercase letters, digits and dashes.

Pages are either Markdown articles or self-contained HTML. Put the page in a
folder as `index.md` / `index.html` (or use a flat `<id>.md` / `<id>.html`);
the extension determines the editor/rendering type.

| Field | Type | Notes |
|---|---|---|
| `title` | string | Falls back to `About` / the id |
| `type` | `article` \| `html` | Inferred from the file extension; HTML is not parsed as Markdown |
| `visibility` | `visible` \| `hidden` | Hidden pages get no route and no picker entry |
| `updatedAt` | date / ISO string | Falls back to the legacy `lastModified` |
| `summary` | string | Meta description |

Legacy `kind` / `format` / `status` frontmatter is migrated on read:
`status: published` → `visibility: visible`, `status: draft` → `visibility: hidden`.

Visible pages appear in `sitemap.xml`; hidden pages have no route and are not
listed. A pre-4.0 site keeps its about page in `data/__about__/index.md` — the build
reads it as a fallback, and `npm run migrate:v4` moves it to
`data/pages/about/` (with a backup, dry run and report). If both exist, the
build prefers `data/pages/about` and prints a warning.

Footer links are configured in `data/site.yml` under `homepage.footer.links`:

```yaml
homepage:
  # site identity / homepage settings…
  footer:
    links:
      - label: GitHub
        target: external       # external | page | post
        value: https://github.com
        newTab: true
      - label: Privacy
        target: page
        value: privacy
      - label: Welcome
        target: post
        value: welcome-to-chronicle
```

`data/footer.yml` from early 4.0 builds is still read as a fallback when
`homepage.footer.links` is absent; once `site.yml` defines the list it is
authoritative — an empty list produces an empty footer.

## Collections and tags

Two independent taxonomy axes:

- **collections** — an editorially ordered tree in `data/plugins/collections/content.yml`:
  `collections: [{ name, slug, nodes }]`, where a node is either
  `{ type: post, id }` or `{ type: group, title, children }`. Membership is
  many-to-many: a post can appear in several collections, and the derived index
  keeps every membership (`data/plugins/collections/content.yml` order) with its group path.
  Collection-level flags:
  - `primary: true` — the default collection when a post belongs to several
    (at most one collection should set it);
  - `completed: true` — the series is finished (the page shows a badge);
  - `appendMode: 'end' | 'start'` — where the CMS inserts a newly added post.

  Each collection has its own page at `/<locale>/collection/<slug>/`, with the
  index at `/<locale>/collection/`. The slug comes from `slug:` when set and is
  otherwise slugified from the name (duplicates get `-2`, `-3`, …). A collection
  can localize its display name/description without changing its identity:

  ```yaml
  - name: Chronicle Guide
    slug: chronicle-guide
    i18n:
      zh-CN:
        name: Chronicle 指南
        description: 从基础到进阶…
  ```

  `name` remains the key for memberships, slugs and CMS edits; lists, collection
  pages, the sidebar, activity entries and the tag cloud show the localized
  name/description for the active locale. Group nodes may carry
  `i18n.<locale>.title`.

  The core owns TOC extraction, inline/floating TOC, the right-rail TOC and mobile TOC controls. `reading-experience` is now only the article-tail plugin (related posts, prev/next, share, author card).

The `collections` plugin is the data layer (parsing, memberships, settings);
  the `magazine` plugin owns the collection pages, navigation and activity
  entries and can be disabled on its own — when it is, collection links and
  pages disappear while the data layer keeps assigning memberships. Disabling
  the collections data plugin also removes the magazine UI (capability gate).
- **tags** — free-form strings on the post (`tags:`); no tag pages, no route
  and nothing in the sitemap. Tags drive search, filtering and related posts.
  Optional metadata and aliases live in `data/tags.yml`; a localized display
  name is just a locale-qualified alias:

  ```yaml
  tags:
    - name: Astro
      description: Static site framework
      aliases:
        - astrojs
        - astro.js
        - locale: zh-CN
          name: Astro 框架
  ```

  Every tag (name or alias, case-insensitive) resolves to one canonical name,
  so `astrojs`, `Astro 框架` and `Astro` merge in search, filters and
  related-posts scoring; `localizedNames` supplies the label shown in the
  reader's language while URLs/search keep the canonical tag. The first
  definition of a name or alias wins; a missing or malformed file simply means
  "no metadata".

  A definition without any post using it is **vocabulary only**: it gets no
  count, no tag-cloud or search entry and no link (so it cannot produce a dead
  `?tags=` result). It still participates in canonicalisation if a post starts
  using its name/alias later. Keep such entries intentionally as future
  vocabulary; remove stale definitions and avoid reusing an alias across
  different canonical tags (the first definition wins).

  `featured: true` is a boolean, not a stored tag: it never appears in
  `post.tags` or `tags.yml`. The UI still marks featured posts (featured cards,
  the all-posts list, the post meta/tag row, search result cards) and search
  exposes a virtual `featured` tag with a count, so `?tags=featured` and the tag
  cloud work. The home taxonomy tag cloud and the search tag cloud use the same
  localized labels; the home taxonomy lists real tags only (no virtual featured
  entry) and their links always point at canonical tag values.

## Site settings (`site.yml`)

`site.yml` holds site-wide configuration, grouped by owner: `homepage`,
`appearance`, `post` (post-page chrome, including `post.toc`), and one section
per plugin (`search`, `comments`, `reading-experience` for article-tail blocks,
`friends`, `collections`, `magazine`, `slides`, `ai-enhance`). The CMS writes it with the YAML Document API, which
only touches the keys it saves — hand-written comments and unknown keys
survive. `contentModel` is one of those keys: the CMS keeps it in place.

The authoritative key list lives in the JSON schemas under
`packages/template-astro/schemas/` and `packages/template-astro/src/plugins/*/schema.json`,
not in this document.

## Derived artifacts

- `data/posts/index.json` — versioned, array-shaped
  (`{ "indexVersion": 2, "posts": [ … ] }`). Each entry carries `id`, `title`,
  `date`, `tags`, `status`, `summary`, `image`, `cover`, `font`, `author`, `authors`,
  `aiGenerated`, `type`, and — when assigned — `extensions.collections`: an
  array of memberships `{ name, slug, path, primary? }` (every collection the
  post appears in, data/plugins/collections/content.yml order). Translation state is part of the
  entry too: `lang` (source language), `translations` (locales with a real
  file), `staleTranslations` (locales whose `sourceHash` no longer matches) and
  the translated display maps `translationTitles` / `translationSummaries` /
  `translationTags` keyed by locale.
  The 3.x object-keyed shape is still
  read (`normalizePostIndex()`), but every writer emits version 2. Rebuilt by
  every build (the `chronicle-data-index` step in `astro.config.mjs`) and by
  the CMS after a save. Never edit it by hand; it is an artifact, and a deleted
  one simply gets regenerated.
- `/posts/full_index.json` — body-inclusive search index for English, generated
  at build time only and served from the output, never written back to `data/`.
- `/posts/full_index.zh-CN.json` — the Chinese body-inclusive index. Translated
  posts use their translation title/summary/tags/body; posts without a
  translation fall back to the source body (the page shows the untranslated
  notice). The search client loads the file for the active locale, so Chinese
  full-text search finds translated content instead of only English.

## Validation

`astro sync` (and therefore `astro check` and every build) validates
frontmatter against the zod schema in `src/content.config.ts`. Errors name the
file and the field — e.g. a malformed `date` fails the build instead of
rendering `Invalid Date`. Unknown frontmatter keys are kept (`looseObject`), so
plugin-owned fields keep working.

For the version rules and the migration workflow, see
[docs/versioning.md](versioning.md).
