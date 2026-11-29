# 4.0 demo migration acceptance report

Date: 2026-11-25 · App version under test: `4.0.0-beta.1` · Content model: 1

This records the acceptance run for the immutable 4.0 data layout on the demo
content. The demo branch was fetched read-only into `demo/`; nothing was pushed.
Applying the result to the `demo` branch happens with the release push.

## Inputs

| Item | Value |
|---|---|
| Demo ref | `origin/demo` @ `3838a208e073b19a0c11031da566fd84fcfca964` |
| Demo files | 37 |
| Posts | 9 (`c8n-config`, `comments-config`, `friend-config`, `getting-started`, `markdown-showcase`, `profile-config`, `site-config`, `slides-demo`, `welcome-to-chronicle`) |
| Legacy about | `demo/__about__/index.md` |
| `site.yml` contentModel | absent (build printed the "assuming content model 1" notice) |

## Method

1. `npm run demo:fetch -- --force` → `demo/`.
2. Baseline build of the unmodified content with 4.0 code:
   `chronicle-gen build --dataDir demo --targetDir dist-demo-before`.
3. `chronicle-gen migrate --dataDir demo --dry-run`, then the same command
   without `--dry-run`.
4. Rebuild: `chronicle-gen build --dataDir demo --targetDir dist-demo-after`.
5. Compare page counts, the generated routes on disk, the sitemap URL set, and
   the rendered about page text for both locales.

## Migration result

```
[chronicle-migrate] migrate:v4 — demo
  ✓ contentModel: add "contentModel: 1" to site.yml      → contentModel: 1 written
  ✓ about: move __about__/ → pages/about/ (0 attachments) → pages/about/index.md written
                                                             __about__/ removed
  backup: .chronicle/backups/migrate-v4-2026-11-25T12-17-20-154Z
```

A second run reports `nothing to migrate` (idempotent). A third state is
unnecessary: the migration refuses data written for a newer model and warns for
a missing marker.

## Before / after

| Check | Before | After | Verdict |
|---|---|---|---|
| Astro "page(s) built" | 41 | 41 | unchanged |
| `index.html` files on disk | 40 | 40 | unchanged |
| Sitemap URLs | 32 | 32 | unchanged |
| Routes added | — | none | passed |
| Routes removed | — | none | passed |
| `/zh/about/` text content | — | identical | passed |
| `/en/about/` text content | — | identical | passed |
| Content-model notice | printed | absent | passed |
| Legacy `__about__/` | present | removed (moved) | passed |

## Code fix found by acceptance

The demo frontmatter leaves `author:` empty, which YAML parses as `null`; the
4.0 content schema rejected it (`author` expected string/array). The loader now
drops null frontmatter values before schema validation (`parsePostFile`), which
matches the renderer's long-standing "empty = absent" behaviour. Without that
fix the acceptance build fails, so it is part of this report's commit.

## Sign-off

- [x] URLs unchanged (sitemap set identical, both locales)
- [x] Page count unchanged (41 pages, 40 `index.html`)
- [x] About page moved with identical rendered content
- [x] `contentModel: 1` pinned; build notice gone
- [x] Migration idempotent and backed up
- [x] Demo branch updated locally (commit 43195f0, refreshed content); push happens with the release

Screenshots for the public README were regenerated from `dist-demo-after` with
real mobile device metrics (`docs/builds.md` notes the CDP screenshot helper).
