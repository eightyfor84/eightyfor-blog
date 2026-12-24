# Builds: fresh output, image cache and incremental options

Chronicle's build runs one Astro build (localized routes are injected for
multi-language sites), with a content-index preflight, followed by a
deterministic assembly and copy into the target directory. The entry point is
`chronicle-gen build` (exposed as `npm run build:astro`). Page sources under
`src/pages/` stay language-neutral. The CMS-managed `language` block in
`data/site.yml` stores the ordered `enabled` packs; the first enabled pack is
the default. `src/routes/` carries the language-route build plan. One enabled
pack emits a single-language site at the root with no language routes; two or
more emit each locale under `dist/<locale>/` and write the no-language aliases
once at the dist root. Legacy `language.singleLang` is tolerated while reading
old data and `true` preserves the old single-language behavior. If `src/routes/`
is absent, the build degrades to plain single-language directory routing; a
bare `astro build` does the same and writes to `packages/template-astro/dist/`.

Available language packs are merged from `src/locales/registry/builtin.json` and
packs installed through `chronicle-gen language add` into
`registry/installed.json`; each has a `src/locales/<code>.json` dictionary. The
language menu, UI lookup and generated plugin locale imports follow the enabled
packs in site data. Color locking is a CMS setting:
`appearance.lockColorScheme: true` uses `appearance.colorScheme` as the only
scheme (ignoring stored reader preferences) and hides the reader switch. When
the locked scheme is light or dark, the build strips the opposite color-mode CSS
from component bundles, inline critical styles and plugin styles; locking to
`follow` keeps both because the system still chooses. The cover fragment is
self-contained in `data/homepage-cover.html` (falling back to
`ui-runtime/aurora/default-cover.html`) and is intentionally outside critical and
token-seed generation; the surrounding `HomeCoverDeck` wrapper still uses the
theme's homepage critical CSS. `homepage.coverDeck` selects one source: absent
or `auto` keeps that legacy fallback, `theme` forces the bundled cover,
`custom-html` uses the user file, and `plugin:<id>` selects an enabled plugin
provider (for example `plugin:carousel`; unavailable choices also fall back to
auto). The built-in `carousel` plugin contributes both the cover provider and
an insertable `carousel` card-flow type only while the plugin is enabled; the
CMS Cover deck group discovers the same provider list and edits
`data/homepage-cover.html` separately from plugin config. Carousel `source`
is `slides` or `recent`; recent mode reuses the activity-card builder and keeps
post and collection covers. Homepage `cardColumns` may also start with
`{ fullWidth: true, cards: [...] }`: this leading lane renders before the
regular columns and shares the CMS card-flow board with them so cards can be
dragged across lanes. **Color Wash** is the one new color axis:
`appearance.colorTint` (`off` / `theme` / `custom`, default `off`) plus
`appearance.colorTintColor` picks one source color common to both modes and
mixes only the page background and `.mtl-container`. `appearance.colorTintStrength`
(1–100, default 20) scales the relative wash strength; at 100% the mix is 12%
light and 20% dark, and the default 20% gives 2.4% light / 4% dark. It is
implemented in Aurora only; `.mtl-surface`, `.mtl-inset` and overlay materials
stay untinted. Aurora also carries both `mtl-surface--spotlight` and
`mtl-surface--listing`; the former Aurora Lite material is now the listing
variant and the separate `aurora-lite` theme directory is gone.

## What a build does

1. `assertContentModel(dataDir)` refuses data written for a newer/older content
   model before anything renders.
2. The Astro integration `chronicle-data-index` rebuilds `data/posts/index.json`
   from disk (so `astro build` alone also gets a fresh index).
3. One `astro build` renders every page. In multi mode the
   `chronicle-localized-routes` integration injects every localized page under
   its locale segment, so content indexing, image work, CSS bundling and assets
   are paid once. The `chronicle-fresh-build` plugin removes the output
   directory and `.astro/` at `astro:build:start`.
4. `chronicle-asset-pipeline` copies content media into that build's output
   directory, compresses it to WebP/AVIF and emits responsive width variants
   (`-480w`, `-960w`, `-1440w`). Variants are cached by source hash under
   `node_modules/.cache/chronicle-images`, outside the output.
5. In single mode the generator syncs `dist/` into the target directory
   (`--granularity` controls how much is copied: `full`, `posts` or `index`).
   In multi mode it assembles every locale under `dist/<locale>`, leaves
   non-localized root routes alone and writes the no-language redirects. A
   per-locale fallback remains available for debugging with
   `CHRONICLE_MULTI_BUILD=per-locale`; multi mode requires a full build.

## Why the default is a full rebuild

Deleting `dist/` and `.astro/` guarantees "build output = current source". The
failure mode this prevents is real: Astro's incremental output has served stale
HTML after a theme/critical-CSS/manifest change while the page module was not
re-rendered. A full rebuild is also what CI and CD deployments need, and with
the image cache the expensive part (compression) is already incremental.

## `--keep-astro-cache` (opt-in)

`chronicle-gen build --keep-astro-cache` keeps `.astro/` (Astro's content
cache) while still clearing `dist/`. It is for iterative content-only builds.

Measured on a small fixture (2 posts, 20 static pages) on Windows:

| Build | Time |
|---|---|
| default (fresh `.astro`) | 22.1 s |
| `--keep-astro-cache` | 22.4 s |
| default again | 22.0 s |

There is **no measurable win** at this size: Astro's SSG work (route compilation
and rendering) dominates, and changed content invalidates the entries that
matter. The flag stays as an escape hatch for large content sets, but the
default remains a full rebuild until a build measurement on a large site shows
otherwise. Correctness is verified either way: editing a post and rebuilding
with the flag updates the rendered page.

## Performance gates

`npm run test:performance` runs clean production builds on a copied data
fixture and records wall-clock medians; `--baseline <git-ref>` repeats the same
fixture on a detached worktree for comparison. Its runtime phase loads the real
built pages in fresh headless Chrome profiles under Slow 4G + 4× CPU slowdown
and reports CLS (with shift sources), LCP, FCP, TTFB, long tasks/TBT and bytes
on desktop and mobile. JSON and self-contained HTML reports are optional via
`--json` / `--html`. `npm run test:all` chains unit tests, this benchmark and
the encoding check. Full options and methodology live in
[`docs/performance.md`](performance.md).

Homepage plugin surfaces can opt into first-paint CSS via `critical.home` in
their manifest (the Carousel uses this for its deck/card geometry). Plugins may
also return `headPreloads` from their manifest; the Carousel uses it to put the
first deck image in the document head as a responsive AVIF preload without
loading secondary slides eagerly.

## Related decisions

- Content media stays URL-addressed (CMS, imports) and is processed by this
  pipeline; `astro:assets` is only considered for theme-owned images. See
  `docs/astro-ecosystem.md`.
- Search indexes are generated into `dist/posts/` during the asset step, and
  served live from `data/posts/index.json` by the dev middleware.
