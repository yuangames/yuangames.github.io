# 01: 反馈数据契约、issue 模板与标签

**What to build:** 定义反馈条目的数据契约，落地 `.github/ISSUE_TEMPLATE/feedback.md`、标签保障脚本与可单测的解析模块 `tools/feedback/src/parse.js`。契约见 `.scratch/feedback/spec.md`「反馈条目数据契约」。

**Blocked by:** None

**Status:** resolved

- [ ] `.github/ISSUE_TEMPLATE/feedback.md`：首行 `<!-- feedback-form:v1 -->`，固定字段 `### 游戏 / 游戏 appid / 游戏页面 / 游戏英文名 / 反馈类型 / 建议中文名 / 建议英文名 / 反馈内容`，含 `labels: [feedback]` 的 frontmatter
- [ ] `tools/feedback/src/parse.js`：`MARKER` / `RESULT_MARKER`、`hasMarker`、`parseFeedbackBody`、`TYPE_TO_WORKFLOW`、`buildIssueTitle`、`buildIssueBody`
- [ ] `parseFeedbackBody` 无 marker 返回 `null`；字段值 trim；`游戏 appid` / `游戏页面` 允许空串；`反馈类型` 非法时抛出带字段名的错误
- [ ] `TYPE_TO_WORKFLOW` 覆盖 6 种类型，`站点问题` / `其他` 映射为 `null`
- [ ] `buildIssueBody` 输出与模板逐字段对齐（站点组件将复用同一口径）
- [ ] `tools/feedback/scripts/ensure-labels.sh`：幂等创建 `feedback`、`feedback:processing`、`feedback:done`、`feedback:failed`、`feedback:skipped`（用 `gh label create`，已存在不报错）
- [ ] `tools/feedback/package.json`（`type: module`，`npm run check` = `node --test`）与 `test/parse.test.js` 覆盖：marker 命中/未命中、字段提取、空 appid/slug、非法类型、标题与正文渲染
- [ ] 运行 `npm run check` 全绿

## Comments

- 2026-11-30：按 `/implement-spec` 从 handoff 设计创建。设计已定，不要重新 grill。
- 2026-11-30：已实现，提交 `d9ebbf7`；`tools/feedback` 11/11 通过。
