# Builds: fresh output, image cache and incremental options

Chronicle's build is `astro build` with a content-index preflight, followed by a
deterministic copy into the target directory. The entry point is
`chronicle-gen build` (exposed as `npm run build:astro`).

## What a build does

1. `assertContentModel(dataDir)` refuses data written for a newer/older content
   model before anything renders.
2. The Astro integration `chronicle-data-index` rebuilds `data/posts/index.json`
   from disk (so `astro build` alone also gets a fresh index).
3. `astro build` renders every page. The `chronicle-fresh-build` plugin removes
   `dist/` and `.astro/` at `astro:build:start`.
4. `chronicle-asset-pipeline` copies content media into `dist/`, compresses it
   to WebP/AVIF and emits responsive width variants (`-480w`, `-960w`,
   `-1440w`). Variants are cached by source hash under
   `node_modules/.cache/chronicle-images`, outside `dist/`.
5. The generator syncs `dist/` into the target directory (`--granularity`
   controls how much is copied: `full`, `posts` or `index`).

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

## Related decisions

- Content media stays URL-addressed (CMS, imports) and is processed by this
  pipeline; `astro:assets` is only considered for theme-owned images. See
  `docs/astro-ecosystem.md`.
- Search indexes are generated into `dist/posts/` during the asset step, and
  served live from `data/posts/index.json` by the dev middleware.
