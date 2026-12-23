// ── 插件注册入口 ─────────────────────────────────────────
// 注册由构建期生成的 generated-registry.ts 执行（astro.config buildStart 读 site.yml
// featureFlags，只 import 启用的插件 manifest）——禁用/删除的插件 manifest 不被 import，
// 其组件与样式完全不进 bundle（样式严格跟插件走）。
import { registerPlugin } from './registry';
import { coreToc } from '../components/toc/contribution';

// Core-owned contributions use the same registration contract as plugins, but
// are registered unconditionally and never appear in the generated plugin list.
registerPlugin(coreToc);

export * from './generated-registry';
export * from './registry';
export * from './types';
