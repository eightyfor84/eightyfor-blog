# Chronicle

[![Version](https://img.shields.io/badge/version-4.1.0-2f855a)](CHANGELOG.md)
[![Codename](https://img.shields.io/badge/codename-Next%20Tale-2f855a)](#)

中文 [English](README.md)

> 4.x 的代号是 **Next Tale**。

**在线演示：** [chr.eightyfor.top](https://chr.eightyfor.top) —— 由本仓库的 `demo` 分支构建。你的拷贝开箱是空的：`data/` 只有 schema 默认值，没有文章。

Jamstack 博客模板。克隆即用——Markdown + YAML 内容管理、Git 版本控制、一键部署静态站点。本地优先：默认不需要数据库、不需要 API 服务、也不需要运行时。

内容以 YAML + Markdown 存储在文件系统中。[Astro](https://astro.build) 静态生成 → 纯 HTML。`git push` → CI → CDN。

## 模板特色

<p align="center">
  <img src=".github/assets/demo-desktop.png" alt="Chronicle desktop" width="70%">
  <img src=".github/assets/demo-mobile.png" alt="Chronicle mobile" width="20%">
</p>

<p align="center">
  <a href="https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fchr.eightyfor.top%2Fen%2F" target="_blank" rel="noopener">
    <img src=".github/assets/pagespeed.png" alt="PageSpeed Insights：性能、无障碍、最佳实践与 SEO 均为 100 分">
  </a>
</p>

- **默认纯静态** — 所有页面在构建时预渲染。快速、SEO 友好，低客户端 JS。
- **Markdown + frontmatter** — 用 Markdown 写作，YAML 管理元数据。熟悉的写作体验，清晰的 git diff。
- **深色/浅色模式** — 从 3 个基础 token 派生的颜色系统。支持 UI 切换或跟随系统偏好。
- **国际化开箱即用** — 中英文路由（`/zh/`、`/en/`）。文章译文是并列文件（`index.<lang>.md`）：缺译文时回退原文并提示未翻译，译文过期会标记，`hreflang` 只声明真实存在的译文。列表、卡片、搜索与 RSS 也会显示读者语言；合集可本地化名称/描述，标签用语言限定的别名显示。
- **合集分组** — 将文章组织为精选指南或系列，内置导航。每个合集有独立页面 `/<locale>/collection/<slug>/`。
- **友链/博客名录** — 展示其他站点，带头像、描述和链接。
- **Marp 幻灯片** — 将任意文章转为演示文稿。Markdown → 幻灯片，支持主题和过渡动画。
- **内置搜索** — 客户端全文搜索全部博客文章。
- **评论系统** — 读取只读的静态 JSON 评论，或接入自托管 Waline，审核在 Waline 后台完成；不加载第三方评论脚本。
- **RSS 订阅** — 自动生成，始终保持最新。
- **响应式布局** — 在手机、平板和桌面端均可阅读。
- **图片管线** — 将图片放入 `data/` 对应目录，构建时自动压缩为 WebP/AVIF，并生成 480/960/1440 px 的 `srcset` 变体（dev server 按需生成）。

## 目录结构

```
data/                        — 你的内容：文章、图片、配置。唯一数据源。
packages/template-astro/     — Astro 前端：渲染层（主题 + 预设 + 功能插件）
packages/gen/                — 构建编排：重建索引 → 渲染 → 原子同步
packages/manager/            — 内容管理（本地优先 CMS）
packages/shared/             — 共享类型与工具
packages/create-chronicle-blog/ — `npm create chronicle-blog` 脚手架
.github/assets/              — README 截图（不属于你的站点）
demo/                        — 演示内容，从 `demo` 分支取来，已被 gitignore
.chronicle/                  — 本地 CMS 状态，首次启动生成，已被 gitignore
```

## 架构

**定位：** `template-astro` 是 PaperMod 式、**内容无关的渲染层**。重功能（评论/搜索/Marp 幻灯片/合集/友链）是通过开放抽象层注册的**可选能力**——默认是轻主题，内容源启用后才长出重功能。`data/` + `gen` + `manager` 是围绕它的官方参考实现。

四层结构：

```
主板（内容框架）   — 数据契约 + 页面骨架 + 渲染循环。只提供预设。
可插拔功能（插件） — collections/friends/search/comments/Marp，经 manifest 注册
主题               — 全部样式（tokens/global/critical/组件样式）归主题，可整体更换
manager            — 模板化 CMS：读"模板清单"适配，不绑死本仓库
```

## 快速开始

```bash
# 0. 用 GitHub 模板建自己的仓库，再克隆到本地：
#    GitHub → “Use this template” → 你的新仓库
git clone https://github.com/<你的用户名>/<你的仓库名>.git
cd <你的仓库名>

# 可选：npm 脚手架发布后可用
# npm create chronicle-blog my-site
# cd my-site

# 1. 安装依赖（npm workspaces——一条命令安装全部包）
npm run init

# 2. 启动开发服务器（仓库根目录执行）
npm run dev:astro       # 博客模板 → http://localhost:4321
npm run dev:cms         # 内容管理（浏览器模式）→ http://localhost:5173

# 3. 构建生产版本（SSG → dist/）
npm run build:astro

# 4. 本地预览生产版本（服务 dist/）
npm run preview

# 5. 停止占用开发端口的进程（5173 CMS / 4321 Astro）
npm run stop
```

## 开始使用

你的拷贝开箱就是干净的：`data/` 只有 schema 默认值、没有文章，`.chronicle/` 首次启动时生成，演示内容放在本仓库的 `demo` 分支上（不会被拷进你的仓库）。

想先在本地看演示站：内容取到被 gitignore 的 `demo/`，代码始终来自你的分支 ——

```bash
npm run demo:fetch   # 把演示内容取到 demo/
npm run dev:demo     # 用演示内容起开发服务器 → http://localhost:4321
npm run preview:demo # 先 npm run build:demo 之后再预览
```

`npm run gallery` 会用一份很小的 Gallery 展示用静态 fixture 启动 Astro 开发服务器（无需 demo 内容），并从当前站点数据读取实际外观与背景设置，在
http://localhost:8322/__gallery 提供只用于开发的 Gallery 页面。它把完整的
`markdown-showcase` 渲染、抽象组件、实时色卡和 Layout 的真实背景层放在同一页；
右上角控件可以隐藏页面内容只看背景层、隐藏背景层，或切换明暗检查配色。该路由只由
此命令注入，不会进入生产构建。`?bgOnly=1` 和 `?noBg=1` 可以直接打开两种预览模式。
该命令会自动打开浏览器；Gallery 模式下 `/` 和 `/gallery` 都会跳转到 `/__gallery`。
需要不打开浏览器时加 `--no-open`。页面及控件为全英文，Surface modifier lab 可为 Spotlight
与 Listing 示例实时切换 `interactive`、`interactive--hl`、`interactive--motion`；Overlay 示例保持静态且没有光晕。
色卡每项占满整行，分别展示同一 token 作为背景色和前景色。
CSS stats 报告读取生产 `dist/` 中实际产出的样式文件：数量、总大小、Gzip/Brotli
总大小、平均值、最大文件，以及每个 CSS 产物的 Raw/Gzip/Brotli 大小；重新构建即可刷新。
Gallery 运行后，可从 CMS「版本与预览 → 开发 Gallery」或 CMS 首页的「开发 Gallery」快速入口打开。

然后写你自己的站：

```bash
npm run dev:astro    # http://localhost:4321 —— 你自己的（空）站
```

reset 命令在改过内容之后仍然有用（都支持 `--dry-run`，如 `npm run reset:data -- --dry-run`）：

| 命令 | 作用 |
|---|---|
| `npm run reset:site` | 模板设置 → schema 默认值：`data/site.yml`（首页 / 外观 / 文章页）、`data/profile.yml`、`data/plugins/friends/`、`data/plugins/collections/`、`data/background/background.yml`。文件里的手写注释保留。 |
| `npm run reset:cms` | CMS 配置 → 默认值：`.chronicle/workspace.json`（界面主题、强调色、语言、背景 meta）。 |
| `npm run reset:data` | 删除内容：文章、评论、待审评论、媒体、头像、背景图片/视频。静态页面与 yml 设置文件保留。 |
| `npm run init:clean` | 依次执行上面三步 —— 全新博客状态。 |
| `npm run migrate -- <data.tar.gz>` | 导入 Aurora 之前的旧版 `data/` 归档：文章、附件、媒体、关于页，配置 JSON → YAML。会先备份到 `data.bak/`；需要 `tar`。 |

> `data/` 由 git 跟踪；`.chronicle/` 默认是本地状态（见下方“可选：跨设备同步 CMS 设置”）。先 `git commit`，跑完看 `git status` / `git diff` 复核，不满意用 `git checkout -- data` 整体回滚（只有你主动跟踪了 workspace.json 时才需要加上 `.chronicle/workspace.json`）。

然后改成你自己的内容：

1. **`data/site.yml`** — 站点名、描述、强调色、首页模式、RSS、统计和文章页元信息。插件行为与可复用库内容在 `data/plugins/<id>/config.yml` 和 `content.yml`。轮播不是库：其插件文件只保存全局默认值，封面轮播与每张轮播卡片的幻灯片分别保存在所属首页实例中。
2. **`data/profile.yml`** — 作者名、简介、链接。头像放 `data/avatar/`（自动发现）。
3. **`SITE_URL`** — 一个仓库变量（Settings → Variables），或使用根 Pages 仓库；RSS、`sitemap.xml` 与 `robots.txt` 都读它。详见[部署](#部署)。
4. **品牌资产** — `npm run assets` 会读 `data/site.yml` 的站点名、描述与强调色，重新生成默认社交分享图（`public/branding/og-default.png`）、favicon 全套与 `site.webmanifest`。想用自己的图标：把 `favicon.svg` / `favicon-32.png` / `favicon.ico` / `apple-touch-icon.png` / `icon-192.png` / `icon-512.png` 放进 `data/branding/`（目录即设置，和头像一致），或在「外观」设置里打开 **Use Avatar as Icon / 用头像作为站点图标** 改用 `data/avatar/site.*`（没有 site 头像时回退到 `data/avatar/` 的第一张图片）。显式文件优先于头像。
5. **写文章** — `data/posts/<slug>/index.md` 加 YAML frontmatter，或用 CMS（`npm run dev:cms`）。frontmatter 里加 `image: /assets/social.jpg`（或绝对地址）即可作为社交分享图，`twitter:card` 也会升级为 `summary_large_image`。加 `cover: /assets/hero.jpg`（也可用 `asset://`、站内路径、`https://…` 或文章目录相对路径）即可设置文章页、博客卡片和首页文章流的封面；编辑器的 **属性** 面板提供封面选择器。
6. **提交推送** — CI 构建并部署。

## Markdown 语法

渲染器在 CommonMark 之上支持下列扩展。演示文章 *Markdown Showcase* 展示了其中大部分，
`npm run check:markdown` 保证构建期与编辑器的两套实现一致。

**文本与块**

| 写法 | 效果 |
|:--|:--|
| `## Heading` | 标题；锚点 id 保留大小写（`## Section two` → `#Section-two`），并用于目录 |
| `**粗体**` · `*斜体*` · `~~删除线~~` · `` `行内代码` `` | 强调、删除线、行内代码 |
| `- 项目` · `1. 项目` · `- [x] 完成` | 列表与任务列表 |
| `\| a \| b \|` | 表格 |
| `> 引用` | 引用块 —— 2px 竖线、次级文字、无容器 |
| `> [!NOTE]` · `[!TIP]` · `[!IMPORTANT]` · `[!WARNING]` · `[!CAUTION]` | 提示框，自带标题行；可自定义：`> [!WARNING] 注意` |
| `---` | 分隔线 |
| `<details><summary>…</summary>…</details>` | 折叠区块 |
| `文字[^1]` + `[^1]: 注释` | 脚注 |
| `$x^2$` · `$$ … $$` | 行内 / 块级公式（KaTeX） |
| ` ```mermaid ` | 图表，打印与导出前渲染成静态图 |
| `:::profile site` … `:::` | 从 `data/profile.yml` 生成个人名片；可选的 YAML 正文覆盖 `name` / `role` / `bio` / `avatar` / `loc` / `links` |
| `<kbd>Ctrl</kbd>` | 行内 HTML 走白名单过滤 |

**图片**

| 写法 | 效果 |
|:--|:--|
| `![alt](pic.png)` | 块级图片；title 变成图注：`![alt](pic.png "图注")` |
| `![alt](pic.png =800x600)` | 固定尺寸。`=800x` 只给宽，`=x600` 只给高（另一侧按真实比例推算），`=70%x` / `=x50%` 用相对值 |
| `文字 ![icon](a.png) 继续` | 行内图片 —— 与文字同行，不另起块 |
| `[![badge](b.svg)](CHANGELOG.md)` | 图片链接：行内渲染，点击跳链接而不是弹预览 |
| `![alt](asset://logo.svg)` | 共享素材，来自 `data/assets/` |

**链接与文件卡片**

| 写法 | 效果 |
|:--|:--|
| `[report](report.pdf)` | 文件卡片（扩展名白名单；`.md` 渲染为普通链接） |
| `[listen](audio:ep.mp3)` | 强制卡片类型：`file:` · `audio:` · `video:` · `code:`（别名 `text:`） |
| `现在下载 [report](report.pdf) 吧。` | 迷你卡片 —— 与正文同行的单行卡片 |
| `[manual](open:manual.pdf#page=3)` | 强制普通行内链接，不做卡片 |
| `[other](post://hello-world)` | 链接到另一篇文章 |
| `[site](https://example.com)` | 外链 |
| `[top](#Section-two)` | 页内锚点（区分大小写，见上） |

## 导出与打印

| 操作 | 产物 |
|:--|:--|
| 有本地附件时导出 | `<标题>.zip` —— `index.html` 与 `image1.png`、`image2.jpg`、`attachment1.pdf` 等同层平铺，HTML 内引用已重写 |
| 没有本地附件时导出 | 单个 `<标题>.html` |
| 打印 | 隐藏的全屏浅色框架：文件卡片与内链不可点，外链在 PDF 中仍可点 |

## 命令速查

根 `package.json` 里的全部脚本都在这里——`npm run` 列名字，这张表说明每个命令干什么。（demo 站的 *Getting Started* 只放日常高频的十条，这里才是全量。）

**安装与开发**

| 命令 | 作用 |
|:--|:--|
| `npm run init` | 安装所有 workspace 依赖（一次性） |
| `npm run dev` | 等同 `dev:astro` —— 博客模板 + 热更新 |
| `npm run dev:cms` | 浏览器里的 CMS → http://localhost:5173 |
| `npm run dev:astro` | 博客模板 + 热更新 → http://localhost:4321 |
| `npm run gallery` | Astro 开发服务器 + 当前站点设置 → http://localhost:8322/__gallery（Markdown、组件、色卡、背景层） |
| `npm run test:unit` | 仅运行快速单元测试：生成器、包与脚手架测试，不触发构建、运行时基准或浏览器 |
| `npm run test:all` | 全量测试：单元 + 构建/运行时 Web Vitals + 编码检查（`--json` / `--html` 输出报告） |
| `npm run test:performance` | 生产构建耗时与桌面/移动端 CLS/LCP/TBT；`--baseline <ref>` 对比 Git 基线 |
| `npm run stop` | 释放开发端口（5173 / 4321 / 8322） |
| `npm run typecheck` | 类型检查 manager / gen / shared |

**构建、预览与 demo 内容**

| 命令 | 作用 |
|:--|:--|
| `npm run build` | 等同 `build:astro` —— SSG 构建 → `dist/` |
| `npm run build:astro` | SSG 构建 → `dist/`（可部署产物） |
| `npm run preview` | 本地伺服构建好的 `dist/` |
| `npm run demo:fetch` | 把 demo 内容拉到 git-ignored 的 `demo/` |
| `npm run dev:demo` | 用 `demo/` 内容启动开发服务器 |
| `npm run build:demo` | 用本地 `demo/` 构建到 `dist-demo/`（先运行 `demo:fetch`；本命令不会拉云端） |
| `npm run preview:demo` | 本地伺服 `dist-demo/` |
| `npm run demo:commit` | 把 `demo/` 改动提交到 `demo` 分支（`--push` 推送） |

**维护与上游同步**

| 命令 | 作用 |
|:--|:--|
| `npm run update` | 合并上游框架更新，保留 `data/` 与 `.chronicle/` |
| `npm run update:force-latest` | 同 `npm run update`，但对齐上游分支头而非最新发布 tag（开发版） |
| `npm run update -- --check` | 只探测上游：列出可达的 tag / 分支后退出，不 fetch、不合并 |
| `npm run entities:json` | 从实体注册表与契约 schema 重新生成 `packages/shared/entities/entities.json` |
| `npm run reset:site` | 把设置 YAML 重置为 schema 默认值 |
| `npm run reset:cms` | 重置 `.chronicle/` 的 CMS 状态 |
| `npm run reset:data` | 删除内容：文章、评论、媒体。页面和设置保留 |
| `npm run init:clean` | `reset:site` + `reset:cms` + `reset:data` |
| `npm run migrate -- <data.tar.gz>` | 导入 pre-Aurora 的 `data/` 归档（先备份到 `data.bak/`） |
| `npm run migrate:v4 -- --dry-run` | 把 `data/` 升级到内容模型 1：写入标记、`__about__` → `pages/about`（支持 dry-run；实际执行前先备份） |
| `npm run migrate:plugins` | 把旧版插件配置迁入 `data/plugins/<id>/`（执行前先备份） |
| `npm run translation:hash -- <id> [locale]` | 按当前源文正文写入/刷新译文的 `sourceHash`（默认 `zh-CN`；demo 内容加 `--dataDir demo`） |
| `npm run assets` | 重新生成品牌资源（社交卡片、favicon 集、manifest） |
| `npm run release` | 版本号 + CHANGELOG + tag（维护者用） |

**自检**

| 命令 | 作用 |
|:--|:--|
| `npm test` | 文章索引器单测 |
| `npm run check:astro` | Astro 类型检查（`.astro` 文件 + 内容集合），CI 也会执行 |
| `npm run test:cms` | 浏览器模式 CMS 端到端（需要 Chrome） |
| `npm run check:base -- --dir dist --base /repo/` | 所有绝对链接都带 base 前缀 |
| `npm run check:encoding` | 检测源码与内容里的乱码/编码损坏 |
| `npm run check:markdown` | SSG 与 CMS 两套 markdown 渲染器对拍（45 条语料） |
| `npm run check:export` | 导出打包（ZIP 结构、重命名、CRC）与打印剥离 |
| `npm run check:critical` | 校验内联 critical CSS 是否覆盖首屏所有盒子；启用组件 CSS 延迟前必跑 |
| `npm run check:commands` | 有脚本没写进这张表时报错 |
| `npm run verify:isolation` | 关闭 collections 后无页面/布局/索引/CSS 残留 |
| `npm run verify:isolation:all` | 关闭全部可选插件后无残留 |

**内容工具**

| 命令 | 作用 |
|:--|:--|
| `npm run ai:summaries` | 为文章生成 AI 摘要（需开启 `ai-enhance`） |
| `npm run shots` | 重新生成 `demo-desktop.png` / `demo-mobile.png` |

**语言包与插件**

| 命令 | 作用 |
|:--|:--|
| `npx chronicle-gen language add <package>` | 从 npm 安装语言包（可选 `--registry <url>` / `--force`） |
| `npx chronicle-gen language list` | 列出内置与已安装语言包 |
| `npx chronicle-gen plugin add <package>` | 从 npm 安装插件包（可选 `--registry <url>` / `--force`） |
| `npx chronicle-gen plugin list` | 列出已安装的外部插件 |

插件页同时安装插件与语言包，外观 → 语言提供跳转链接。包格式、安装位置和命令行本地 tarball 写法见 [docs/packages.md](docs/packages.md)。

## 自检

```bash
npm run typecheck             # manager / gen / shared
npm test                      # 文章索引器单测
npm run verify:isolation      # 关闭 collections 后无页面/布局/索引/CSS 残留
npm run verify:isolation:all  # 关闭全部可选插件后无残留
npm run check:base -- --dir dist --base /repo/   # 所有绝对链接都带 base 前缀
npm run check:markdown        # SSG 与 CMS 两套 markdown 渲染器对拍（45 条语料）
npm run check:export          # 导出 ZIP 结构 + 打印剥离
npm run check:commands        # 每个 package.json 脚本都有文档
npm run test:cms              # 浏览器模式 CMS：图标设置 + 头像上传，端到端（需要 Chrome）
```

`test:cms` 会自己起 Vite 与无头 Chrome，临时写 `data/avatar/` 与 `data/site.yml`，断言构建产物后再还原。运行前要求 `data/avatar/` 为空、`data/branding/` 没有图标文件。

## 部署

`npm run build:astro` 是受支持的**部署**路径：渲染模板 → 同步到 `dist/`。**`dist/` 才是可部署的站点。**（`packages/template-astro/dist/` 只是 gen 的中间目录，不要部署它。）

`astro build` 本身也是受支持的入口：文章索引（`data/posts/index.json`）由构建自己重建（`astro.config.mjs` 里的 `chronicle-data-index` 步骤），所以 `npm run build --workspace=@chronicle/template-astro`，或在 `packages/template-astro/` 里直接 `npx astro build`，都能渲染出同样的站点到 `packages/template-astro/dist/`。这个目录用于检查产物；部署仍用同步后的 `dist/`。

语言选择是 CMS 设置。`data/site.yml` 保存有序的 `language.enabled` 列表，启用的第一项是默认语言；只启用一个语言包时在部署根目录构建单语言站点，不生成语言路由，也没有语言菜单；启用两个及以上时为每个语言包构建带语言段的路由，并在 dist 根写入无语言别名。读取旧数据时仍兼容 `language.singleLang`：为 `true` 时只保留第一个启用语言包作为单语言默认。可用语言包由 `src/locales/registry/builtin.json` 与已安装的 `registry/installed.json` 合并得到，每个语言包对应一个 `src/locales/<code>.json` 词典。外观页负责编辑启用列表，并链接到插件页安装语言包；详见 [docs/packages.md](docs/packages.md)。生成器通过注入带语言前缀的路由，在单次 Astro 构建中输出所有启用语言；`src/pages/` 下的页面保持语言中立，`src/routes/` 描述生成器如何使用路由方案。删除 `src/routes/`（或直接运行 `astro build`）时，模板回退为普通的单语言 Astro 目录路由；文章索引仍由 `astro.config.mjs` 的 `chronicle-data-index` 步骤重建。配色锁定同样是 CMS 设置：`appearance.lockColorScheme: true` 将读者固定在 `appearance.colorScheme`，隐藏切换入口并忽略本地保存的偏好；固定为浅色或深色时，构建会移除另一套配色 CSS。`follow` 保留两套样式，由系统决定。**色彩晕染**（`appearance.colorTint`：`off` / `theme` / `custom`，默认 `off`，自定义来源用 `appearance.colorTintColor`）把同一种颜色混入浅色和深色两种模式的页面背景和 `.mtl-container`；surface、inset 与 overlay 材质保持原样。`appearance.colorTintStrength`（1–100，默认 20）调节相对晕染程度；100% 时浅色模式为 12%，深色模式为 20%，默认 20% 对应浅色 2.4%、深色 4%。该功能只在 Aurora 主题实现。Aurora 现在同时提供 `mtl-surface--spotlight`（常驻玻璃、hover 直接发光）和 `mtl-surface--listing`（原 Aurora Lite 的淡底、hover 玻璃、active/focus 材质）；Aurora Lite 已并入 Aurora，Aurora 是当前活动默认主题。直接 Astro 构建只写入 `packages/template-astro/dist/` 供检查，部署仍使用生成器的 `dist/`。

**`SITE_URL` 是构建期配置，CI 会自动解析。** RSS、`sitemap.xml` 与 `robots.txt` 的 Sitemap 行都用它生成绝对链接。构建时读环境变量 `SITE_URL`，本地开发回退到 `http://localhost:4321`。`SITE_URL` 与 `BASE_PATH` 都声明在 Astro 的 env schema（`astro.config.mjs` 的 `env.schema`）里：代码可以通过 `astro:env/server` 拿到带类型的值，格式错误的 origin 会让构建失败，而不是把坏链接发上线。

CI 的解析顺序：

1. 仓库变量 `SITE_URL`（显式覆盖；非 Pages 托管也用它）；
2. Pages 设置本身 —— `actions/configure-pages` 会给出公开的 `origin`，所以自定义域名或根 Pages 仓库**什么都不用配**；
3. 按仓库名兜底（`<user>.github.io`）；
4. 都没有则直接失败并给出可操作提示，而不是把 `localhost` 发上线。

| 目标 | 要配置什么 |
|---|---|
| GitHub Pages + 自定义域名 | 不用配 —— CI 从 Pages 设置读取 origin |
| GitHub Pages，根仓库（`<user>.github.io`） | 不用配 |
| GitHub Pages，项目页（`<user>.github.io/<repo>/`） | 不用配 —— CI 从 Pages 设置推导 `SITE_URL` 与 `BASE_PATH` |
| Netlify / Vercel | 构建 `npm run build:astro`，发布目录 `dist`，环境变量 `SITE_URL=https://你的域名` |
| 自托管（Nginx / Caddy） | `SITE_URL=https://你的域名 npm run build:astro`，然后托管 `dist/` |
| 任意目标，显式覆盖 | 仓库变量 `SITE_URL`（子路径托管再加 `BASE_PATH`）优先于自动推断 |

首次部署：Settings → Pages → Source 选 **GitHub Actions**。CI 还会在 `rss.xml` / `sitemap.xml` / `robots.txt` 里出现 `localhost` 时让任务失败。

**demo 分支（仅上游）。** 本仓库的在线演示由一个只含内容的 `demo` 分支发布：CI 把它取到 `demo/`，用 `--dataDir demo` 构建，因此演示站永远跑最新的 `main` 代码，两者不会漂移。**推 `demo` 分支会立即部署**（该分支上有一个很短的触发器，调用 `main` 上的同一个 reusable workflow），nightly 只是兜底。该分支缺失时工作流会拒绝发布（空的站不会被误发到演示域名），若有人往这个分支放代码也会被拒绝。由本模板生成的仓库没有 `demo` 分支 —— CI 直接构建你自己的 `data/`，无需任何配置。
**维护演示站（仅上游）。** `demo/` 是 `demo` 分支的检出副本，已被 gitignore，所以普通 `git commit` 不会带上它：

```bash
npm run demo:fetch                        # 1. 把 demo/ 同步到分支最新
# 2. 直接编辑 demo/posts/<slug>/index.md 与 demo 下的图片等文件（纯 Markdown/文件）
npm run dev:demo                          # 3. 预览（可选）
npm run demo:commit -- "docs(demo): ..."  # 4. 提交到 demo 分支
git push origin demo                      # 5. 推送即部署（或第 4 步加 --push）
```

自己的站用 CMS 改 `data/`；演示内容保持纯文件，便于像文档一样 review。 需要重新生成 README 截图（浅色、英文、桌面 + 移动）时运行 `npm run shots`：它会构建一份浅色 demo、起本地服务，并用 Chrome DevTools 以真实设备尺寸截图（需要本机 Chrome；不在默认路径时设置 `CHROME=/path/to/chrome`）。`npm run demo:commit` 不会动 `main` 的暂存区，它直接把提交写到 `demo` 分支上。

**Git 工作流：** 在 `data/` 写内容 → `git commit && git push` → CI 构建并部署 `dist/`。

## 从上游更新

下游仓库可以在不丢内容的前提下拉取框架更新。配置一次，之后一条命令：

```bash
git remote add upstream https://github.com/vanvanhasnophi/chronicle.git
npm run update
```

如果你是从 **3.0.x** 升级，先用 `upstream` 里的脚本跑一次：3.0.x 的检出在 Windows 上可能是 CRLF 行尾，
而且旧脚本还没有这次更新所需的「先 fetch 再判断分支」逻辑：

```bash
git fetch upstream
git -c core.autocrlf=false show upstream/main:scripts/update-app.sh > /tmp/update-app.sh
bash /tmp/update-app.sh
```

脚本优先使用名字叫 `upstream` 的 remote；没有时回退到内置的 Chronicle 地址，所以 template 生成的新站不需要额外配置。`origin` 永远不参与——它指向你自己的拷贝，拿它比较只会是仓库跟自己比。fetch 之前脚本会先探测上游：先直连，再试配置的代理（HTTP，然后 SOCKS5），每次都有短超时；都不通则报错退出，不改动任何东西。

`npm run update`（需要 bash：macOS / Linux、WSL，Windows 上的 Git Bash 均可）：

1. 备份 `data/` 与 `.chronicle/`；
2. 用 `-X theirs` 合并 `upstream/main`；
3. 还原这两个目录，再 amend 合并提交。

也就是说，**`data/` 与 `.chronicle/` 归你**——上游永远不覆盖。

| 路径 | 归属 | 意味着什么 |
|---|---|---|
| `data/` | 你 | 内容与设置；`npm run update` 永不触碰 |
| `.chronicle/` | 你（默认不入库） | 本地 CMS 状态，按设置 schema 重新生成；可[主动跟踪 workspace.json](#可选跨设备同步-cms-设置) |
| `packages/`、`scripts/`、根配置 | 上游 | 你在这里的改动，可能在上游改同一文件时被覆盖 |
| `packages/template-astro/src/themes/` | 暂时归上游 | 主题还不是受保护目录——在它变成受保护目录之前，配色/字体改动请走 `data/` |

执行前先提交或 stash 你在非 `data/` 区域的改动——脚本发现未提交改动会先询问。更新结束时会打印一条 `git log` 命令，列出上游到底改了什么（目前还没有 CHANGELOG，那份列表就是变更日志）。

### 可选：跨设备同步 CMS 设置

`.chronicle/` 默认被 gitignore，因为它混着设备状态和偏好。如果你希望 CMS 的工作流设置跟着你跨设备走，只跟踪设置文件：

```bash
# 首次启动 CMS 或 npm run reset:cms 后生成
git add -f .chronicle/workspace.json
git commit -m "track CMS settings"
```

其余内容保持不入库：`state.json`、`backups/`、`parity/`、`gen-cache/` 都是机器/构建状态，原有 ignore 规则仍然有效。注意主题、强调色、字体、语言、预览端口和背景元数据都可能是设备相关的——两台机器改不同键时会出现冲突，按你需要的值解决即可。不要误跟踪凭据或背景二进制文件。

## 许可证

MIT
