---
title: Chronicle CSS 设计文档
date: 2026-08-11T14:48:25.932Z
updatedAt: 2026-12-04T07:48:10.065Z
tags: design, chronicle, blogs
author: Eightyfor
aiGenerated: false
status: published
font: sans
---

## 前言
Chronicle 的设计以玻璃为主要 UI 元素，因此半透明和模糊叠层几乎用于所有组件。这对 UI 设计提出了很高的要求。我们需要兼顾：

1. 美观的视觉效果，这是设计的终极目标；
2. 设计语言统一；
3. 代码逻辑顺畅，易于维护；
4. 客户端侧尽量小的网络和渲染压力。

综合考虑，Chronicle 使用原生 CSS 功能来实现绝大多数的材质、布局和动画效果，使用适当的设计技巧来实现很多视觉效果，并使用 CSS 分割、内联、变量替换等方式实现低 CSS 解析用时，以优化客户端性能。

---

## 颜色系统

### 核心设计原则

**一套混色公式，两套基底变量。**

所有颜色均由 `color-mix()` 派生，深浅色模式共用完全相同的混色比例与派生逻辑。模式切换时，仅需替换基底变量（`--bg-base`、`--fg-base`、`--bg-offset`、`--hl-offset`）的值，所有衍生颜色自动适配。


### 基底变量

| 变量 | 深色模式 | 浅色模式 | 作用 |
| --- | --- | --- | --- |
| `--bg-base` | `#121212` | `#f9f9f9` | 背景基底（最深／最浅） |
| `--fg-base` | `#f5f5f5` | `#111` | 前景基底（最亮／最暗） |
| `--bg-offset` | `#909090` | `#aaa` | 亮度偏移量，用于混合派生 |
| `--hl-offset` | `var(--bg-offset)` | `var(--accent)` | 高光偏移量 |

**色卡：**

![Chronicle 色卡](image.png "Chronicle 深色模式和浅色模式下的色卡")

> 深色模式以 `#909090` 为偏移量混入 `#121212` 产生层级灰阶，浅色模式以 `#aaa` 为偏移量混入 `#f9f9f9`。前景文字反向混合。`--glass-opaque` 在浅色模式下有独立覆盖（10% 替代 47%），其余公式完全一致。

### 派生规则

所有颜色变量采用统一的派生逻辑，以深色模式为例：

```
--app-bg-pri          = var(--bg-base)                              → #121212
--app-bg-pri-hvr      = color-mix(in srgb, var(--bg-offset) 8%, var(--bg-base)) → #191919
--comp-text-pri       = color-mix(in srgb, var(--bg-base) 14.5%, var(--fg-base)) → #d4d4d4
```

派生变量按用途分为以下类别：

| 分类 | 变量示例 | 派生公式 |
| --- | --- | --- |
| 应用背景层级 | `--app-bg-pri`、`--app-bg-sec`、`--app-bg-sec-hvr` | `var(--bg-base)` 混入 `var(--bg-offset)` 5%–17% |
| 组件背景层级 | `--comp-bg`、`--comp-bg-hvr`、`--comp-bg-alt` | `var(--bg-base)` 混入 `var(--bg-offset)` 12%–24% |
| 凹陷面 | `--comp-bg-inset` | `var(--app-bg-pri)` 混入 `var(--overlay)` 22% |
| 玻璃不透明基色 | `--glass-opaque`、`--glass-opaque-hvr` | `var(--bg-base)` 混入 `var(--bg-offset)` 47%–60% |
| 模糊材质（半透明） | `--comp-bg-blur`、`--comp-bg-blur-hvr` | 上述基色 × `--blur-alpha`（90%）混入透明 |
| 玻璃材质（半透明） | `--comp-bg-glass`、`--comp-bg-glass-hvr` | 上述基色 × `--glass-alpha`（50%）混入透明 |
| 强调色背景 | `--comp-bg-accent`、`--comp-bg-accent-blur` | `var(--accent)` 混入透明 |
| 应用文字 | `--app-text-pri`、`--app-text-sec` | `var(--fg-base)` 混入 `var(--bg-base)` 9.3%–33.5% |
| 组件文字 | `--comp-text-pri`、`--comp-text-sec` | `var(--fg-base)` 混入 `var(--bg-base)` 14.5%–35.2% |
| 边框 | `--border-color`、`--border-color-blur` | 文字色或偏移量混入透明 |
| 交互叠加层 | `--hover`、`--active`、`--highlight` | `var(--bg-offset)` 混入透明 |
| 阴影 | `--shadow-sm`、`--shadow-md`、`--shadow-lg` | `rgba(0,0,0, α)` — α 值共用 |
| 内阴影 | `--comp-inset-shadow` | `inset 0 1px 2px rgba(0,0,0, α)` — 暗 0.4 / 亮 0.1 |
| 高光 | `--highlight-glass`、`--highlight-edge` | 白色半透明描边 — 透明度共用 |
| 遮罩压暗 | `--overlay-dim` | `rgba(0,0,0, α)` — α 值共用 |


### 模式切换机制

```css
/* 深色模式（默认） */
:root {
  --bg-base: #121212;
  --fg-base: #f5f5f5;
  --bg-offset: #909090;
  --hl-offset: var(--bg-offset);
}

/* 浅色模式 — 仅需重定义基底变量 */
[data-theme="light"] {
  --bg-base: #f9f9f9;
  --fg-base: #111111;
  --bg-offset: #aaa;
  --hl-offset: var(--accent);
}
```

切换 `data-theme` 后，所有经由 `color-mix()` 派生的颜色自动更新，无需逐一声明。


### 例外：不共用的样式

绝大多数样式深浅共用一套混色公式与派生逻辑，少数样式如**代码高亮相关样式**例外——强调色在深浅模式下各自独立定义，不通过基底变量派生。

---

## 层级与基本材质

### 概述

本系统依据**交互优先级**、**显示逻辑**与**用户直觉**，将界面元素划分为6个材质层级。每个层级对应一种视觉材质，通过模糊度、透明度、阴影与高光的差异化组合，在保持视觉层次丰富的同时，确保信息清晰可读。

### 层级总览

| 层级 | 材质 | 视觉特征 | 中文描述 | 核心用途 |
| --- | --- | --- | --- | --- |
| `background` | Solid | 不透明，高对比色 | 全局背景 | 页面根基，承载所有上层元素 |
| `inset` | Solid | 实色，向黑/白偏移，1px 边框 + 内阴影 | 凹陷面 | 代码块、输入框、文本域 |
| `container` | Blur | 高模糊，低透，有阴影 | 悬浮式容器 | 临时面板、抽屉、弹窗基底 |
| `surface` | Glass | 低模糊，高透，有高光+阴影 | 可交互表面 | 卡片、按钮、列表项 |
| `overlay` | Depth | 模糊，压暗 | 遮罩 | 模态框背景、图片预览衬底 |
| `content` | - | 通常背景透明，样式由内容决定 | 内容 | 标题、正文、图标等内嵌信息 |

![材质层级效果](image-2.png "材质层级效果示意图，最左和最右的两列分别是深色和浅色模式的background")

> 示意图为五级版本；本次新增的 `inset` 为第六级，效果见代码块与输入框。


### 各层级详细定义

#### 1. `background` — 全局背景

- **外观**：纯色填充，不透明，采用高对比色（如浅色模式 `#f9f9f9`，深色模式 `#121212`）
- **典型用例**：页面主背景、应用底板
- **说明**：`<input>`、代码块等凹陷面已独立为 `inset` 层级，不再借用 `background` 色

#### 2. `inset` — 凹陷面

- **外观**：实色、不透明，由 `background` 向 `--overlay`（暗色 `#000` / 亮色 `#fff`）偏移约 22%；1px 实色边框 + 轻内阴影，无模糊、无外投影
- **公式**：`--comp-bg-inset: color-mix(in srgb, var(--app-bg-pri) 78%, var(--overlay));`——同一公式在暗色下更黑、亮色下更白
- **典型用例**：代码块、表单输入、文本域、内嵌终端
- **约束**：只读或接收输入，不作为悬浮容器；可嵌入 `background` / `container` / `surface` / `content`，自身只允许 `content` 子层级，不可再嵌套 `inset`
- **例外**：复合输入控件（如搜索框：输入 + 标签触发器 + 搜索按钮）整体仍是 `surface`，内部 input 保持透明，避免“井中井”
- **语义**：凹陷表示“内容被压进页面”，不是“浮在页面上”；凸起/外阴影属于 `container` / `surface`

#### 3. `container` — 悬浮式容器

- **外观**：毛玻璃效果，高模糊度（≥12px），低透明度，底部投射柔阴影
- **典型用例**：`.panel-card`（首页信息卡片）、`.modal-base`（弹窗基座）、`.dropdown-wrap`（下拉菜单）
- **约束**：不可直接嵌套另一个 `container`

#### 4. `surface` — 可交互表面

- **外观**：玻璃质感，低模糊度（4-10px），高透明度，具备顶部高光条与底部阴影
- **典型用例**：`.post-card`（内容卡片）、`.menu-item`（菜单项）、`.action-sheet`（操作表）
- **例外**：`.sidebar` 可使用 `surface` 材质以保持沉浸，但是需要使用变体类来避免使用悬停样式
- **约束**：可在 `container` 内部使用，不可嵌套另一个 `surface`

#### 5. `overlay` — 遮罩

- **外观**：背景模糊（4-20px），叠加50%黑色压暗层
- **典型用例**：`.image-preview-overlay`（图片查看器背景）、`.modal-overlay`（弹窗外遮罩）
- **例外**：`.bg-overlay`（背景装饰性遮罩）模糊和压暗由用户决定，不受全局样式控制
- **约束**：Z-index 夹在聚焦层和下层之间

#### 6. `content` — 内容

- **外观**：背景透明，无预设样式，由具体内容类型决定（文字、图标、图片等）
- **典型用例**：`.card-post-title`、`.panel-description`
- **约束**：在下层没有 `surface` 或 `container` 时，可以嵌套 `inset`、`surface`、`container`，背景保持透明以透出父级材质

---

### 嵌套规则

| 父层级 | 允许嵌套的子层级 | 禁止嵌套 |
| --- | --- | --- |
| `background` | `inset`、`container`、`surface`、`overlay`、`content` | `background` |
| `inset` | `content` | `inset`、`container`、`surface`、`overlay`、`background` |
| `container` | `inset`、`surface`、`content` | `container`、`background` |
| `surface` | `inset`、`content` | `surface`、`container`、`background` |
| `overlay` | `content`、`container`、`surface` | `background` |
| `content` | `inset`、`container`、`surface`（有条件） | `background` |


### 材质层级颜色映射

| 层级 | 背景变量 | 文字变量 | 边框变量 | 状态叠加 |
| --- | --- | --- | --- | --- |
| `background` | `--app-bg-pri` | `--app-text-pri` | — | — |
| `inset` | `--comp-bg-inset` | `--comp-text-pri` | `--border-color` | —（`--comp-inset-shadow` 提供内阴影） |
| `container` | `--comp-bg-blur` | `--comp-text-pri` | `--border-color-blur` | `--comp-bg-blur-hvr`／`--comp-bg-blur-active` / `--comp-bg-blur-hl` |
| `surface` | `--comp-bg-glass` | `--comp-text-pri` | `--border-color-blur` | `--comp-bg-glass-hvr`／`--comp-bg-glass-active` / `--comp-bg-glass-hl` |
| `overlay` | `rgba(0,0,0,.5)` | — | — | — |
| `content` | 透明 | `--app-text-pri`／`--app-text-sec` | — | `--hover` / `--active` / `--highlight` |

---

### 使用方法

前端由 `.mtl-surface` / `.mtl-container` / `.mtl-inset` 三个工具类落实；`background` / `overlay` / `content` 是结构性层级，没有独立类：

```html
<div class="post-card mtl-surface">卡片文本</div>
<div class="panel-card mtl-container">面板</div>
<pre class="code-chunk-container mtl-inset">代码</pre>
```

- `critical-base.css` 只写 idle 态的 background + border，避免首帧 CLS；
- `global.css` 追加 shadow 与 hover/active 状态；
- `inset` 也可以直接消费 `--comp-bg-inset` / `--comp-inset-shadow`，代码块/输入框目前就是 token 级用法。

---

## Critical CSS

Chronicle 将 CSS 拆分为**首屏内联**与**异步加载**两部分，确保首次绘制时几乎零网络往返。

### 拆分策略

| 文件 | 大小 | 加载方式 | 说明 |
| --- | --- | --- | --- |
| `critical-tokens.css` | 5.6 KB | `<style>` 内联 | 深浅两套设计令牌，所有页面强制首屏 |
| `critical-base.css` | 3.7 KB | `<style>` 内联 | 全局布局骨架，所有页面强制首屏 |
| `critical-home.css` | 4.2 KB | `<style>` 内联 | 首页专用，仅首页注入 |
| `critical-post.css` | 4.8 KB | `<style>` 内联 | 文章页专用，仅文章页注入 |
| `critical-blogs.css` | 2.1 KB | `<style>` 内联 | 博客列表页专用 |
| `critical-search.css` | 1.1 KB | `<style>` 内联 | 搜索页专用 |
| `global.css` | 6.8 KB | `<link>` 异步 | 完整令牌 + 全局样式，非阻塞 |
| `app.css` | — | `<link>` 异步 | 组件样式，非阻塞 |

### 按路由按需注入

```javascript
// Layout.astro — 服务端根据 pathname 决定注入哪些 critical CSS
const pathname = Astro.url.pathname;
const isHome   = /^\/(en|zh)\/?$/.test(pathname);
const isPost   = pathname.includes('/post/');
const isBlogs  = /\/(en|zh)\/blogs\/?$/.test(pathname);
const isSearch = pathname.includes('/search');

const criticalCSS = [
  criticalBase,                           // 始终包含
  isHome   ? criticalHome   : '',
  isPost   ? criticalPost   : '',
  isBlogs  ? criticalBlogs  : '',
  isSearch ? criticalSearch : '',
].join('');
```

### 内联顺序

`<head>` 中的注入顺序保证变量先于样式解析：


1. `<script>` 设置 `data-theme`（阻塞，在 CSS 之前）
2. `<style>` `critical-tokens.css`（CSS 变量定义）
3. `<style>` SSR 变量注入（`--accent` 等运行时常量）
4. `<style>` `criticalCSS`（页面专用骨架，`var()` 引用均可解析）
5. `<link>` `global.css`（异步，不阻塞渲染）

### 设计约束

- **tokens 文件与 global.css 中的公式必须严格一致**——否则异步加载完成后会出现颜色闪烁
- 字体使用 `media="print" onload="this.media='all'"` 模式加载，确保文字立即以回退字体渲染
- 背景图片渲染延迟至 LCP 之后，不参与首屏竞争
- 页面切换时 `transition:persist` 完整保留背景层 DOM，无需重建

### 首屏 CSS 体积

|页面类型 | 内联 CSS 原始大小 | gzip | brotli |
| --- | --- | --- | --- |
|首页|	~25 KiB |	~9 KiB |	~7 KiB
|文章页|	~27 KiB |	~9 KiB |	~7.5 KiB
|博客列表|	~34 KiB |	~9 KiB |	~7.5 KiB
|搜索页|	~20 KiB |	~7 KiB |	~6 KiB


gzip 全部控制在 ~10 KB 以内，单次 TCP 慢启动窗口即可传输完毕。

---

下面这版是按当前代码（4.0.1，`872ac09`）重写的背景系统文档，**只在对话里输出，没有写进任何文件**。

---

## 背景系统

Chronicle 的背景是独立的 DOM 层，与页面内容完全分离；4.0 起它是**数据驱动的一组图层**，不再只是“一张图 + 遮罩”。

### 为什么不用 body 背景

- `body::before` / `body::after` 不能被 View Transitions 持久化；
- 背景需要在 SPA 切换时平滑过渡，而不是重新加载；
- 每一层需要独立的模糊、压暗、不透明度、主题可见性；
- 需要同时承载图片、视频、HTML 预设/纹理/叠层/自定义 HTML。

### 架构

```
#chr-bg-layer   (position:fixed; inset:0; z-index:0; pointer-events:none)
  ├─ .bg-surface                 z1   纯色底板
  ├─ .bg-layer …                 z2   YAML 数组倒序输出
  │    ├─ .bg-layer-image             图片（<img> 或 background-image）
  │    ├─ .bg-layer-video             <video preload="none">
  │    └─ .bg-layer-html              预设 / 纹理 / 叠层 / 自定义 HTML
  └─ .bg-overlay                 z4   全局模糊 / 压暗 / 聚焦黑屏
#app                             z1   内容层（在背景之上）
```

- `#chr-bg-layer` 带 `transition:persist="background-layer"`，软导航时保留 DOM、类和内联样式；
- 图层数组**顶层在前**，DOM 反向渲染；同 z-index 下后出现的盖在上面；
- 最多一个 video 层（归一化时会丢弃多余的）；
- 每层可设 `displayMode: both | light | dark`，输出为 `bg-layer--light-only` / `bg-layer--dark-only`。

原来的三层示意图（`image-3.png`）已经不适用——现在是“surface + N 个图层 + 全局 overlay”。

### 数据模型

`data/background/background.yml`：

```yaml
baseColorLight: ''        # 空 = 主题默认
baseColorDark: ''
blur: 12                  # 全局 .bg-overlay 的 backdrop-filter

layers:                   # 顶层在前
  - id: hero
    type: image           # image | video | html
    src: /assets/hero.avif
    fallback: /assets/hero.jpg
    mode: cover           # cover | contain | fill | tile | custom
    posX: 50
    posY: 50
    size: 100
    opacity: 100
    displayMode: both

  - type: html
    htmlType: fx          # fx | texture | overlay | custom
    preset: spotlight     # aurora | spotlight | nexttale | gradient | mesh | noise
    params:
      color: '#22d3ee'
      x: 50
      y: 35
      radius: 45
      intensity: 80
      animated: false
      amplitude: 20
      speed: 1
```

旧的扁平字段（`url`、`videoUrl`、`fallback`、`customHtml`、`videoAutoplay` 等）仍会被读取，并在没有 `layers` 时折叠成一个兼容图层。

### 图层类型

| 类型 | 关键字段 | 渲染 |
| --- | --- | --- |
| image | `src`、`fallback`、`mode`、`posX/Y`、`size`、`opacity` | `cover/contain/fill` 用 `<img>` + `object-fit`；`tile/custom` 用 `background-image/size/position` |
| video | `src`、`fallback`、`autoplay`、`loop`、`playbackRate`、`opacity` | `<video muted playsinline preload="none">`，poster 走同层的 `fallback` |
| html · fx | `preset`、`params` | `bg-preset-<id>` + CSS 变量（极光、单点光源、新篇、渐变、网格光晕、噪点） |
| html · texture | `texture`、`params`、`scan` | `bg-texture-<id>`（grain / dots / grid / scanlines）+ 可选扫描高亮；sphere 已从选择器移除 |
| html · overlay | `params.overlayColor/opacity/blur` | `bg-html-overlay`，用 `color-mix` + `backdrop-filter` 做压暗 |
| html · custom | `html` | `bg-html-custom`，原样注入 |

### CSS 变量接口

所有图层变量都由 `Layout.astro` 的 `htmlLayerStyle()` 在构建时算好，作为该层 `.bg-layer` 的内联 `style` 输出；全局面板颜色和 overlay 模糊写在 `<head>` 的内联 `<style>`（`backgroundCss`）里，因此首屏不需要 JS 参与背景渲染。

| 变量 | 来源 | 说明 |
| --- | --- | --- |
| `--bg-surface-color` | `baseColorLight/Dark` | 底板颜色；深色模式取 `-dark`，浅色取 `-light`，都为空时回退 `--app-bg-pri` |
| `--bg-surface-color-light` / `-dark` | `baseColorLight/Dark` | 两个模式的原始值，供上面的解析规则使用 |
| `--bg-html-color` | `params.overlayColor` | overlay 层颜色 |
| `--bg-html-opacity` | `params.overlayOpacity` | 0–100，用 `calc(var(--bg-html-opacity) * 1%)` 参与 `color-mix` |
| `--bg-html-blur` | `params.overlayBlur` | overlay 层 `backdrop-filter: blur(...)` |
| `--bg-preset-color1/2/3` | fx 预设参数 | 预设主色/辅色 |
| `--bg-preset-angle` | `params.angle` | 渐变角度 |
| `--bg-preset-density` | `params.density` | 噪点等密度 |
| `--bg-preset-scale` | `params.scale` | mesh 缩放（`scale/100`） |
| `--bg-preset-duration` | `params.speed` | `18s / speed`，极光/新篇动画周期 |
| `--bg-spot-x/y` | spotlight `params.x/y` | 光源中心（%） |
| `--bg-spot-color` | spotlight `params.color` | 光源颜色 |
| `--bg-spot-radius` | spotlight `params.radius` | 短边百分比数值，配合 `circle calc(... * 1cqmin)` |
| `--bg-spot-radius-pct` | 同上 | 不支持 container 单位时的 `ellipse` 回退 |
| `--bg-spot-intensity` | spotlight `params.intensity` | `color-mix` 中的颜色占比 |
| `--bg-spot-amp` | spotlight `params.amplitude` | 闪烁幅度（0–1） |
| `--bg-spot-duration` | spotlight `params.speed` | `4s / speed` |
| `--bg-scan-angle/duration/width/half/color` | 纹理 `scan` 参数 | 扫描高亮的方向、周期、宽度、颜色 |
| `--bg-texture-rotation` | 纹理 `params.rotation` | 纹理旋转角度 |
| `--frontend-bg-overlay` | 主题 token | `.bg-overlay` 的 background hook；站点不再写 `-light/-dark`，CMS 外壳仍在用 |
| `--frontend-bg-image/pos/size/blur/opacity` | — | 3.x 旧接口，图层系统不再读取 |

注意：`container-type: size` 只加在 `.bg-preset-spotlight` 上，`1cqmin` 因此相对于该图层自身，而不是浏览器窗口。

### 渲染时机

1. **首屏**：`bg-surface` 和各 `.bg-layer` 节点全部由 SSR 直出，没有“等 JS 再创建背景”的步骤；surface 用内联 critical CSS 立即上色。
2. **图片层**：`cover/contain/fill` 输出 `<img class="bg-layer-image-src">`，`tile/custom` 输出带 `background-image` 的 div——都随文档加载，**不再走 3.x 的“FCP 后 fetch → blob → objectURL”路径**。代价是大图会重新参与首屏带宽竞争；如果某张背景图拖慢 LCP，需要单独做优先级控制（`fetchpriority` / 延迟挂载）。
3. **视频层**：`<video muted playsinline preload="none">`，首帧不参与首屏；但当前图层视频**没有启动播放的逻辑**——`layout-init.ts` 的 `initBackgroundVideo()` 只查找遗留的 `.bg-video`，而新节点是 `.bg-layer-video video`，既没有 `autoplay` 属性也没人调用 `play()`。这是待补的缺口（补一段按 `data-autoplay` 调 `play()` 即可）。
4. **页面切换**：`transition:persist="background-layer"` 保留整棵背景 DOM、类名和内联样式，不重建、不重新请求；`theme-runtime.ts` 额外处理了 iOS WebKit 在 View Transition 快照里丢失 `backdrop-filter` 的问题。
5. **性能模式**：`data-perf="reduced"` 会关掉 aurora / nexttale / spotlight blink / 扫描动画；`prefers-reduced-motion` 同样处理。

### 聚焦模式

`html.focus` 由幻灯片 present 模式（`Slideshow.astro`）设置，导航时 `ThemeInit` 清除，避免黑底泄漏到下一页。生效时：

```css
html.focus #chr-bg-layer .bg-overlay { background: #000 !important; }
html.focus #app .top-fade { opacity: 0; }
```

即整屏压黑、只留内容（导航同时切换到聚焦样式）。

---

## 默认字体与排版

### 字体栈

Chronicle 使用可变字体 Inter 作为主字体，通过 CSS 变量提供三种字体栈供不同场景切换：

| 变量 | 字体 | 用途 |
| --- | --- | --- |
| `--app-font-stack-inter` | `InterVariable`, `Inter` → system fallback | 默认正文（前端） |
| `--app-font-stack-system` | system-ui 原生字体 | 备选（不加载 Inter 时） |
| `--app-font-stack-serif` | `Noto Serif SC`, serif | 文章正文（用户可选） |
| `--app-font-stack-mono` | `SF Mono`, `Consolas`, `Menlo` → monospace fallback | 代码块、等宽场景 |
| `--backend-font-stack` | 默认同 `inter` | 后台管理界面独立控制 |

### 可变字重策略

Inter 是可变字体，允许精确控制字重而不引入额外的字体文件：

| 变量 | 值 | 说明 |
| --- | --- | --- |
| `--app-text-wght` | `400`（暗）/ `430`（亮） | 正文。浅色模式字重略高，补偿白底视觉偏细 |
| `--app-heading-wght` | `570` | 标题。比 `600` 略低，避免过粗导致的视觉闪烁 |

使用 `font-variation-settings: 'wght' ...` 而非 `font-weight`，确保在可变字体不加载时回退到 `font-weight` 声明。

### 字号层级

```
h1 → 2.5em    h2 → 2.1em    h3 → 1.7em
h4 → 1.4em    h5 → 1.2em    h6 → 1em
section-title → 1.8em
```

使用 `em` 相对单位，尊重用户默认字体大小设置。

### 字体加载策略

Inter 字体 CSS 使用 `media="print" onload="this.media='all'"` 模式：

- 首屏立即以系统回退字体渲染，无 FOIT
- 字体文件异步加载，完成后自动切换，用户感知为"字体渐变"
- `noscript` 后备确保禁用 JS 时正常加载

衬线字体（Noto Serif SC）通过 Google Fonts 加载，仅在 `frontendFont: 'serif'` 时引入。

```html
<!-- Inter: 非阻塞 -->
<link rel="stylesheet" href="/fonts/inter.css" media="print"
      onload="this.media='all'" />

<!-- Noto Serif SC: 仅衬线模式加载，preconnect 预热 -->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
```

---

## 总结

Chronicle 的 CSS 设计围绕四个核心决策展开：

**一套公式，两套变量。** 颜色系统完全建立在 `color-mix(in srgb, ...)` 之上。深色模式与浅色模式共用完全相同的混合比例——切换时仅替换 4 个基底变量（`--bg-base`、`--fg-base`、`--bg-offset`、`--hl-offset`），所有派生颜色自动翻转。唯一的例外是品牌强调色，深浅模式各自独立定义。

**六级材质，统一语义。** `background` → `inset` → `container` → `surface` → `overlay` → `content`，按交互优先级与视觉深度递进。每级材质对应固定的 CSS 变量集（背景、文字、边框、状态叠加），组件只需声明层级类名即可获得一致的材质表现。玻璃质感通过 `backdrop-filter` + 半透明背景 + 内侧白色高光 + 投影组合实现，纯 CSS，零额外 DOM。

**内联首屏，异步全量。** Critical CSS 按路由拆分：令牌（5.6 KB）+ 骨架（3.7 KB）+ 页面专用（1–5 KB），全部内联在 `<head>` 中，首屏零网络往返。全局样式和组件样式通过 `media="print"` 技巧异步加载，不阻塞渲染。构建时自动重写 Astro 生成的 `<link>` 标签，无需手动维护。

**背景分离，延迟渲染。** 使用专用 DOM 层 `#chronicle-bg-layer` 承载背景，三层叠放（surface → image → overlay），通过 `transition:persist` 在 SPA 页面切换时完整保留。图片加载延迟至 LCP 之后，首屏仅渲染纯色底板。

最终效果：一个支持深浅模式、具备统一玻璃材质语言、首屏 CSS < 15 KB 的博客主题系统。