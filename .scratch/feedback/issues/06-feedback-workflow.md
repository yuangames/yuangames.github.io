# 06: 反馈处理 workflow（解析/配额/派发/等待/回写）

**What to build:** 新增 `.github/workflows/feedback.yml` 与可单测的处理模块 `tools/feedback/src/{quota,result}.js`（解析复用 `parse.js`）。见 `.scratch/feedback/spec.md`「处理流程」。

**Blocked by:** 01、05

**Status:** resolved

- [ ] `tools/feedback/src/quota.js`：读写 `tools/feedback/state.json`，判定每日最多 3 次、30 分钟冷却；跨天重置；纯函数 + `node --test`
- [ ] `tools/feedback/src/result.js`：给定快照与 `origin/main` 的页面文件/映射条目，输出 `page-updated` / `mapping-updated` / `none`；pending 写入函数把 `suggestedNameCn` 写进 `name-map.json` 的 `pending[nameKey(nameEn)]`
- [ ] `.github/workflows/feedback.yml`：`issues.opened` / `issues.labeled`，条件含 `feedback` 标签，`concurrency: feedback`
- [ ] 幂等：已有状态标签或结果评论 → 退出
- [ ] 无 marker → `feedback:skipped` + 评论；配额超限 → `feedback:skipped` + 评论「已登记，将在下一轮定时采集后更新」
- [ ] 打 `feedback:processing`，记录配额；`站点问题/其他` 不触发采集，直接 `feedback:done`
- [ ] 快照目标（页面文件 + 映射条目）→ PAT 调 `POST /repos/{owner}/{repo}/dispatches`（`event_type: feedback`，payload 带 issue/appid/slug/type）
- [ ] 轮询 `gh run list --workflow <file> --event repository_dispatch` + `gh run watch`，超时 60 分钟；失败 → `feedback:failed`
- [ ] 结果判定后写 pending（如有建议）并推送；打 `feedback:done` + 结果评论（含 `<!-- feedback-result:v1 -->`）
- [ ] 触发 `deploy.yml`（`repository_dispatch`，event_type `feedback`）
- [ ] `test/quota.test.js`、`test/result.test.js` 覆盖判定与写入
- [ ] `npm run check` 全绿

## Comments

- 2026-11-30：按 `/implement-spec` 从 handoff 设计创建。解析契约来自工单 01，采集器接入来自工单 05。
- 2026-11-30：已实现，提交 `d06a90f`；`tools/feedback` 40/40 通过。
- 2026-11-30（端到端后修正）：`Decide` 增加 `event` 输出，派发按 `TYPE_TO_EVENT` 选择 event_type；workflow 注入 `GH_TOKEN`。
