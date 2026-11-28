# 05: 定时工作流

**What to build:** 一条 GitHub Actions 工作流，每日定时执行采集器并把成品推送到 main 以触发部署；提交前先验证站点构建；补库期与维持期的发文节奏可切换。

**Blocked by:** 04

**Status:** resolved（348a4a2；YAML 经 js-yaml 校验，cron = UTC 17:03）

- [ ] `.github/workflows/collect-guides.yml`，cron 排在 UTC 17:03（北京次日 01:03），错开游戏库的 16:17
- [ ] `workflow_dispatch` 输入 `dry_run`（布尔）与 `force_slug`（逗号分隔）
- [ ] 复用 `COLLECTOR_LLM_*` Secrets；不新增密钥
- [ ] 提交前跑一次 `pnpm build`，frontmatter 有问题当场失败
- [ ] 推送复用 `COLLECTOR_PUSH_TOKEN`（清理空白 + Authorization 头），失败回退普通 push 且不丢内容
- [ ] `GUIDES_LIMIT` 支持 3（补库期）与 1（库存 <30 篇时回落），回落逻辑由脚本判定
- [ ] 无变更时不产生提交；forced 发布在提交信息中标注
- [ ] 缓存路径同时覆盖 `workbuddy/` 与 `tools/guide-collector/` 的锁文件
