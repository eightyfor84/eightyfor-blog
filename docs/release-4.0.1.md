# 4.0.1 范围边界

> 状态：筹备中。本文只定义“4.0.1 允许改什么”，不定义“4.1.0 要做什么”。

## 定级

**Patch（4.0.1）**：只修 4.0.0 已发布行为中的缺陷、日志/文案错误、构建或脚本错误。
不改变数据结构，不重命名既有字段，不迁移数据。**唯一例外**是新增 `spotlight`（单点光源）FX 预设：它只增加一个 `preset` 取值与五个参数，不触碰存储结构与既有字段，属于安全增量。

**判据**：如果一项改动需要以下任意一条，它就不属于 4.0.1，转入 4.1.0。

- 修改 `contentModel` 或任何 schema 的字段名/类型；
- 需要 `npm run migrate:v4` 或新的迁移步骤；
- 改变 `entities.json` 的清单结构（`version` 字段随发版变化不算）；
- 让已有用户的 `data/` 或 `.chronicle/workspace.json` 产生不同语义；
- 需要在 Studio 里重新保存一次才能正确显示。

## 4.0.1 包含

### 1. CMS 背景层

- [ ] **新增 `spotlight` 单点光源 FX**：位置 X/Y、颜色、半径、亮度，Astro / CMS / Studio 三处同步（已实现，待截图验证）
- [ ] 通知抽屉版式：空白卡片占位、条目高度异常（不影响功能，纯 CSS 修复）
- [ ] `nexttale` 预设在 CMS 外壳补齐线条子节点，使其与 Astro 渲染一致
- [ ] 删除 `utils/backgroundSettings.ts` 里的死代码：`discoverBackendBgUrlAsync`、`findFirstImage`/`findFirstVideo`（已无人调用）
- [ ] `resolveBackgroundUrl` 的 `scope` 参数已无意义，改为单参数并在调用点更新

### 2. 应用更新

- [ ] 在真实仓库跑一次 `npm run update`（tag 路径 + `--force-latest`），确认无 `.ps1`/记事本、无残留临时目录
- [ ] 迁移链在“确实需要迁移”的数据上验证一次（临时构造 `contentModel: 0` 的下游 clone）
- [ ] 更新通知在真实命令下的阶段文案可读性（当前直接显示命令行输出，必要时过滤前缀）

### 3. 工具链与构建

- [ ] CI 增加 `npm run entities:json && git diff --exit-code packages/shared/entities`，防止清单与注册表漂移
- [ ] `SchemaForm.vue` 中重复定义的 `.sticky-tabs-wrapper` 样式合并为一处
- [ ] `data/background/background.yml` 的 LF/CRLF 噪音（只影响 diff，不改内容）

### 4. 文档与文案

- [ ] `settings.templateUpdate.*` 键名为历史遗留，若只改键名不改结构，可在 4.0.1 做；否则推迟
- [ ] `README` 里 “Use this template + npm run init” 的表述与实际行为复核
- [ ] `docs/entities.md` 中 `capabilities` 与 `chronicleEditor` 的取值表补全

## 4.0.1 不包含（转入 4.1.0）

- **字段重命名**：`preset → fxPreset`、`texture → texturePreset`，含读兼容、写新名、迁移脚本；这属于数据契约变更。
- **PagesManager 接入 `entityStore`**：涉及列表语义（平铺 md / HTML 页面 / 可见性），需要新的抽象，不是修 bug。
- **实体 UI schema 联动**（`x-form`）：新增契约字段。
- **背景描述函数合并**（`describeBackgroundLayer` 下沉到 shared，Astro / CMS / Studio 三处共用）：结构性重构。
- **任何 `contentModel` 升级或插件存储布局调整。**

## 发版步骤（4.0.1）

1. 上述清单全部完成并在 `main` 上验证；
2. 版本号：根 `package.json` 及 `packages/*` 各包 → `4.0.1`；
3. 运行 `npm run entities:json`，确认 `packages/shared/entities/entities.json` 的 `version` 变为 `4.0.1`；
4. `CHANGELOG.md` 新增 `## [4.0.1] — YYYY-MM-DD`，仅 `### Fixed`（如需 `### Changed` 只允许文案/日志级别）；
5. 提交、打 `v4.0.1` tag、推送；
6. 在演示站部署后检查：背景层、CMS 外壳背景、应用更新卡片、语言切换。

## 风险

- 4.0.0 的 tag 已在 `b0fae5d` 上重写过历史；4.0.1 必须基于该提交，不能基于旧的 `dcedd16`。
- 若在 4.0.1 期间改动 `entities.json` 的结构，必须同时更新 `docs/entities.md` 与外部 CMS 的消费说明，否则视为破坏契约。
