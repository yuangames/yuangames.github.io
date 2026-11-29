# 04: 定时工作流与提交脚本

**What to build:** `.github/workflows/collect-modifiers.yml`，每日 cron，dry-run 可用，校验后提交 main。

**Blocked by:** 02, 03

**Status:** open

- [ ] workflow：cron、workflow_dispatch、concurrency、pnpm、check、build、提交
- [ ] `scripts/commit-collection.sh`
- [ ] 先 `workflow_dispatch` dry-run 人工验收
- [ ] 验收后再开 cron
