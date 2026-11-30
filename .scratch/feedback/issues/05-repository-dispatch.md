# 05: 采集器与部署的 `repository_dispatch` 接入

**What to build:** 让 `deploy.yml` 与四个采集器响应 `repository_dispatch` 的 `feedback` 事件，且不被空 `inputs` 破坏。见 `.scratch/feedback/spec.md`「架构」。

**Blocked by:** None

**Status:** resolved

- [ ] `.github/workflows/deploy.yml` 增加 `on.repository_dispatch.types: [feedback]`
- [ ] `.github/workflows/collect.yml`、`collect-guides.yml`、`collect-mods.yml`、`collect-modifiers.yml` 均增加 `on.repository_dispatch.types: [feedback]`
- [ ] 确认 `repository_dispatch` 触发时 `inputs` 为空，现有 `${{ inputs.dry_run ... }}` / `${{ inputs.limit ... }}` 表达式不报错、按默认执行
- [ ] 不引入 `workflow_dispatch` 之外的 scope 需求；不改动 PAT 用法
- [ ] 校验 YAML 语法（可用 `node` 或 `python` 解析，或 `gh workflow view` 之类），确认五个文件均可被 Actions 解析

## Comments

- 2026-11-30：按 `/implement-spec` 从 handoff 设计创建。工单 06 的反馈 workflow 将用 PAT 派发这些事件。
- 2026-11-30：已实现，提交 `81575db`；五个 workflow 均加 `repository_dispatch`，YAML 校验通过。
- 2026-11-30（端到端后修正）：单一 `types: [feedback]` 会触发全部采集器（`repository_dispatch` 只按 event_type 过滤）。改为四个采集器各自订阅 `feedback-collect` / `feedback-guides` / `feedback-mods` / `feedback-modifiers`，`deploy.yml` 仍订阅 `feedback`。
