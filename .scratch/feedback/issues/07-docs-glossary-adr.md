# 07: 文档、术语、ADR 与验收

**What to build:** 写入三条术语、ADR-0009，更新相关文档，并跑通验收。见 `.scratch/feedback/spec.md`「术语与 ADR」「验收」。

**Blocked by:** 02、03、04、05、06

**Status:** resolved

- [ ] `GLOSSARY.md` 新增：**反馈条目（Feedback Entry）**、**反馈结果（Feedback Result）**、**反馈入口（Feedback Widget）**，各带 `_Avoid_`
- [ ] 新增 `docs/adr/0009-feedback-issue-backend.md`：反馈以 GitHub Issue 为唯一真相源，站点静态生成、Actions 回写结果；记录「预填 URL vs 无服务端代理」「issue 即列表 vs 仓库 JSON」「站点投影 vs 直接读 tools」的取舍
- [ ] 更新 `tools/game-collector/README.md` / `SECRETS.md`（如涉及投影路径与 `COLLECTOR_PUSH_TOKEN` 的新用途）
- [ ] 三个采集器 `npm run check` 全绿；`site` 的 `pnpm check` 0 错误
- [ ] 反馈模块 `npm run check` 全绿
- [ ] 汇总端到端验收步骤与结果（真实测试 issue → feedback.yml → 采集器派发 → 标签/评论 → `/feedback` 重建）

## Comments

- 2026-11-30：按 `/implement-spec` 从 handoff 设计创建。
- 2026-11-30：已实现，提交 `d37788f`；三条术语、ADR-0009 与相关文档落地。
