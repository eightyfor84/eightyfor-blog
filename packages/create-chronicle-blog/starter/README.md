# My Chronicle blog

A static blog built with [Chronicle](https://github.com/vanvanhasnophi/chronicle):
Markdown + YAML content in `data/`, Astro rendering, local-first CMS.

## Commands

```bash
npm install
npm run dev        # Astro dev server
npm run dev:cms    # CMS dev server (second terminal)
npm run build      # static build to dist/
npm run check:astro
```

## Content

- Site config: `data/site.yml` (name, homepage, appearance, RSS, analytics).
- Posts: `data/posts/<id>/index.md` or `data/posts/<id>.md`.
- Pages: `data/pages/<id>/index.md` (`type: article` / `html`, `visibility`, optional `nav`, `navOrder`, `navIcon`).
- Collections: `data/plugins/collections/content.yml`; friends: `data/plugins/friends/content.yml`.
- Tag metadata: `data/tags.yml`.

Posts and pages are generated from `data/`; the CMS writes the same files.
See the Chronicle docs for the full content model.
