# 07: collect-mods 自动化

**What to build:** 新增 `.github/workflows/collect-mods.yml`，每日自动采集、验证并推送，支持手动触发与 dry-run。

**Blocked by:** 06

**Status:** resolved（05a2984；113 测试全绿，`bash -n` 通过，构建 52 页）

- [ ] cron `17 18 * * *` + `workflow_dispatch`（`dry_run`、`limit`）
- [ ] 安装 mod-collector 与站点依赖，运行采集器测试
- [ ] env 复用 `COLLECTOR_LLM_*` 与 `COLLECTOR_PUSH_TOKEN`
- [ ] 非 dry-run 时 `pnpm check && pnpm build` 验证
- [ ] PAT 校验 + 定点 `git add` + 推送 main，失败显式退出
- [ ] concurrency 分组，`cancel-in-progress: false`
