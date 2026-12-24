// ── 皮肤清单（ui-runtime/aurora）────────────────────────────────
// 皮肤 = 一套可整体更换的样式包。框架代码不硬编码样式文件名：
// 页型 → critical CSS 的映射由皮肤声明，Layout 按页型自动识别（manifest 驱动）。
//
// 换皮肤 = 提供一个新的 ui-runtime/<name>/ 目录（manifest + styles），
// 框架代码零改动。默认皮肤 aurora = 现有玻璃拟态设计。
export const uiRuntime = {
  name: 'aurora',

  // 页型 → critical CSS 文件（相对本目录 styles/）
  // 缺省的页型会自动跳过（uiRuntimeCss 返回 ''），允许主题只声明部分页型。
  critical: {
    base: 'critical-base.css',
    home: 'critical-home.css',
    post: 'critical-post.css',
    blogs: 'critical-blogs.css',
    // 模块页型（search/collection/friends）的 critical 随插件（plugins/<id>/styles/critical.css），
    // 不在主题 manifest——主题只管主板预设页型与全站首帧
  },

  // 首屏令牌：内联 <head>，先于其它 critical 注入
  tokens: 'critical-tokens.css',

  // 全量样式（异步加载，随 bundle）
  global: ['global.css'],
}

// 皮肤接口约定：manifest 默认导出皮肤对象（Layout 经 glob 发现皮肤时取 default）。
// 命名导出 ui-runtime 保留兼容（Layout 后备静态 import 用）。
export default uiRuntime;
