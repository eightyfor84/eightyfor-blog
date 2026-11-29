# create-chronicle-blog

Scaffold a [Chronicle](https://github.com/vanvanhasnophi/chronicle) blog — an
Astro site with Markdown + YAML content in `data/` and a local-first CMS.

```bash
npm create chronicle-blog my-site
# or
npx create-chronicle-blog my-site
```

Options:

| Flag | Meaning |
|---|---|
| `--from <path>` | Copy from a local Chronicle checkout instead of GitHub |
| `--ref <ref>` | Git ref for the GitHub tarball (default `main`) |
| `--repo <url>` | Repository URL (default the Chronicle repo) |
| `--no-install` | Skip `npm install` |
| `--no-git` | Skip `git init` and the first commit |
| `--force` | Scaffold into an existing non-empty directory |
| `--dry-run` | Print the plan without writing |

The scaffolder copies a Chronicle checkout (without `node_modules`, build
output and git history), replaces `data/` with the bundled starter content
(one post, an about page, a draft privacy page) and rewrites `package.json` for
a standalone site. Then it initialises git and installs dependencies.

```bash
cd my-site
npm run dev      # Astro dev server
npm run dev:cms  # CMS dev server (separate terminal)
npm run build    # static build to dist/
```

Content lives in `data/`:

- `data/site.yml` — site name, navigation, theme, feature flags;
- `data/posts/<id>/index.md` or `data/posts/<id>.md` — posts;
- `data/pages/<id>/index.md` — about/static/legal pages;
- `data/plugins/collections/content.yml` — collection tree; `data/plugins/friends/content.yml` — friends cards; `data/tags.yml` — tag metadata.

See the Chronicle docs for the full content model:
https://github.com/vanvanhasnophi/chronicle/blob/main/docs/content-model.md
