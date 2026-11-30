# 04: `/feedback` 列表页（构建期读取 + 降级）

**What to build:** 新增 `site/src/pages/feedback.astro`（路由 `/feedback`），构建期用 `GITHUB_TOKEN` 读取 `feedback` 标签 issue 与最新结果评论，静态渲染列表；读取失败渲染空列表 + 提示，不阻断构建。见 `.scratch/feedback/spec.md`「/feedback 列表页」。

**Blocked by:** 01

**Status:** resolved

- [ ] `site/src/pages/feedback.astro`：使用 `Base` + `PageHead`，标题/描述走 `site.config`
- [ ] 构建期请求 `GET https://api.github.com/repos/yuangames/yuangames.github.io/issues?labels=feedback&state=all&sort=created&direction=desc&per_page=100`，带 `Authorization: Bearer <token>`（env `GITHUB_TOKEN` 或 `FEEDBACK_GITHUB_TOKEN`）
- [ ] 对每个 issue 取评论 `GET .../issues/{n}/comments?per_page=100`，取最新含 `<!-- feedback-result:v1 -->` 的评论作结果摘要
- [ ] 展示：状态（由 `feedback:processing|done|failed|skipped` 标签映射）、游戏名（正文 `### 游戏` 或标题）、类型、提交时间、结果摘要、GitHub 链接
- [ ] 无 token / 网络错误 / 非 200 → 空列表 + 提示，不抛错（`try/catch` 包住整个数据获取）
- [ ] `src/config.ts` 的 `nav.footer` 增加「反馈」链接（`/feedback`）
- [ ] i18n 键齐全
- [ ] `pnpm check` 0 错误

## Comments

- 2026-11-30：按 `/implement-spec` 从 handoff 设计创建。结果前缀口径见工单 01 的 `RESULT_MARKER`。
- 2026-11-30：已实现，提交 `ff6d698`；与工单 03 的 `lib/feedback.ts` 同名冲突已拆分为 `feedback-widget.ts` / `feedback-list.ts`（合并 `76441a7`）。
