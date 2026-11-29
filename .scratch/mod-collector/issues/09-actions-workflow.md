# 09: collect-mods 自动化

**What to build:** 新增 `.github/workflows/collect-mods.yml`，每日 UTC 18:17 采集并推送，复用现有 LLM/PAT 约定。

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] cron `17 18 * * *` + `workflow_dispatch`（`dry_run`、`limit`）
- [ ] 安装 mod-collector 与站点依赖，`pnpm check` 采集器测试
- [ ] env 复用 `COLLECTOR_LLM_*` 与 `COLLECTOR_PUSH_TOKEN`
- [ ] 非 dry-run 时 `pnpm check && pnpm build` 验证
- [ ] PAT 校验 + 定点 `git add` + 推送 main，失败显式退出
- [ ] concurrency 分组，`cancel-in-progress: false`
