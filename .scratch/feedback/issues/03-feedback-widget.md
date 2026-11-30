# 03: 站点反馈入口（悬浮按钮 + ARIA combobox + `/game-index.json` 端点）

**What to build:** 在 `src/layouts/Base.astro` 挂入全站反馈入口：悬浮按钮 + 原生 `<dialog>` 抽屉 + ARIA combobox 游戏选择器，懒加载 `/game-index.json`，提交跳转预填 URL。设计与约束见 `.scratch/feedback/spec.md`「站点反馈入口」，并遵守 `site/AGENTS.md`。

**Blocked by:** 02

**Status:** resolved

- [ ] `src/components/common/FeedbackWidget.astro`：右下角方形悬浮按钮，实底强调色、无阴影、`--radius: 0`、`z-30`（低于 header `z-40`）
- [ ] 点击打开原生 `<dialog>`；Esc 关闭；关闭后焦点回到按钮
- [ ] 游戏字段为 ARIA combobox：`role="combobox"` + `aria-expanded` + `aria-controls` + `aria-activedescendant`，列表 `role="listbox"` / 选项 `role="option"`
- [ ] 匹配中文名/英文名/appid，归一化忽略大小写与标点；选项显示「中文名 · 英文名」+ appid + 有页面/无页面；最多渲染 50 条；↑↓/Enter/Esc；允许自由输入
- [ ] 打开时懒加载 `/game-index.json`；加载失败时仍可自由输入并给出提示
- [ ] 字段：游戏（combobox）、反馈类型（select，6 项）、建议中文名、建议英文名、反馈内容（textarea）
- [ ] 提交前提示内容会公开在 GitHub Issues 与本站；提交构造预填 URL 并跳转（标题/正文口径与工单 01 的 `buildIssueTitle` / `buildIssueBody` 一致）
- [ ] `src/i18n/{zh-CN,en,ko}.ts` 增加反馈文案键（四个语言键齐全，`ko.ts` 与 `en.ts` 对齐）
- [ ] 360px 不破版；focus ring、对比度、aria 合规
- [ ] `pnpm check` 0 错误；如可行，`pnpm dev` 在浏览器验证打开/选择/键盘流程

## Comments

- 2026-11-30：按 `/implement-spec` 从 handoff 设计创建。端点 `/game-index.json` 由工单 02 提供。
- 2026-11-30：已实现，提交 `bdbeb76`；site `pnpm check` 0 错误，feedback-widget 测试 9/9。
