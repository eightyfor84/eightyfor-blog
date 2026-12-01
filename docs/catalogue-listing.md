# Chronicle — theme catalogue copy

## Tagline (≤ 100 chars)

Local-first Astro blog with a CMS that lives in your repo — no database, no server.

## Short description (card / meta, ≤ 300 chars)

Chronicle is an Astro blog template with a built-in, browser-based CMS. Content is Markdown + YAML under `data/`, Git is the sync layer, and the output is a static site you can host anywhere. Search, collections, slides, comments and a blogroll are plugins you can switch off.

## Full description (Markdown)

Chronicle is a blog template for people who want a CMS without a backend. Posts, pages and settings live as Markdown + YAML in a `data/` directory; a local browser CMS edits those files directly and commits them with Git. The build is plain Astro SSG — every page is pre-rendered, so the deployed site is static HTML with no database, no API and nothing running at request time.

**Why it is different**

- **The CMS is part of the repo.** `npm run dev:cms` opens a schema-driven editor for every YAML and Markdown file — posts, pages, collections, theme, plugins. Commit and push from inside it; there is no login because the local machine is trusted.
- **Features are plugins, not a monolith.** Search, collections, slides, comments, blogroll and reading experience each register their own pages, slots, data hooks and settings schema. Disable one and its routes, components and styles leave the next build.
- **Bilingual by default.** `/en/` and `/zh/` routes, per-post translations as sibling files, `hreflang` for real translations only, localized tags, collections and search.

**What is inside**

- Client-side search with a full-text index, suggestions, tag matching, and a per-result "match reason" (highlighted snippet, friend story, or the collection a post belongs to)
- Collections with their own pages, breadcrumbs, prev/next and tags; searching a collection also surfaces its member posts
- Marp slide decks authored as ordinary posts
- Comments from a static JSON thread or a self-hosted Waline server — no third-party script
- Friends / blogroll page driven by profiles
- RSS, `sitemap.xml`, `robots.txt`
- Image pipeline: drop files into `data/`, get WebP/AVIF with 480/960/1440 px `srcset` variants
- Dark / light / follow-system theme, accent tokens, and a background studio (image, video, or layered HTML effects such as aurora, mesh, grain)
- Inlined critical CSS, async stylesheets, and a build check that keeps the two in sync

**Stack:** Astro 7 · Markdown-it (+ KaTeX, Mermaid) · sharp · TypeScript · no runtime framework required for reading

**Getting started**

```bash
git clone https://github.com/vanvanhasnophi/chronicle my-site
cd my-site && npm run init
npm run dev:astro     # http://localhost:4321
npm run dev:cms       # http://localhost:5173
```

The demo at [chr.eightyfor.top](https://chr.eightyfor.top) is built from the `demo` branch; a fresh copy starts empty with schema defaults. MIT licensed.

## 中文版（如需中文列表）

Chronicle 是一个自带 CMS 的 Astro 博客模板。文章、页面和配置都是 `data/` 下的 Markdown + YAML，浏览器打开本地 CMS 即可编辑并用 Git 提交；构建是纯 Astro SSG，部署产物是静态文件——没有数据库、没有 API、请求时不跑任何服务。

搜索、合集、幻灯片、评论、友链都是插件，关掉即从构建里消失；中英双语路由、逐篇翻译、本地化标签与合集开箱即用。另有全文搜索（带"命中理由"）、合集页与聚合、Marp 幻灯片、WebP/AVIF 图片管线、深浅色主题和背景工坊。MIT 许可。

## Assets

All four are 1600×900 PNGs captured from a local demo build (theme forced per
shot, DPR 2, downscaled), so re-shooting after a design change is a repeatable
step rather than a manual crop.

| File | Portal slot |
|---|---|
| `.github/assets/theme-card-1600x900.png` | Main image — archive, light |
| `.github/assets/theme-card-dark-1600x900.png` | Main image alternative — archive, dark |
| `.github/assets/post-light-1600x900.png` | Gallery — article page, light |
| `.github/assets/post-dark-1600x900.png` | Gallery — article page, dark |

