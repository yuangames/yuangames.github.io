# 05: 每日增量、每周回补与 workflow 接入

**What to build:** 用「已收录 appid 集合 + 每条 `updatedAt`」做水位线：每日抓 Steam `Released_DESC` 前 2–3 页（可用 `COLLECTOR_LIST_PAGES` 同族变量调整）与游民快照 diff，只处理新增与变化条目；每周对已收录条目回补一次。接入 `.github/workflows/collect.yml`，两个 JSON 随 `state.json` 同一次提交推送，复用现有 PAT 与部署链路。

**Blocked by:** 02、03、04

**Status:** ready-for-agent

- [ ] 每日运行只新增或更新变化条目，重复运行不产生 diff
- [ ] 已收录条目按周回补，回补窗口可配置
- [ ] 映射抓取失败时保留旧文件并记录原因，不阻断现有游戏发布流程
- [ ] 游民快照结构变化时显式失败并留下可复核日志
- [ ] `Collect games` 的提交包含 `game-list.json`、`coming-soon.json` 与 `name-map.json`
- [ ] 水位线、增量、回补有单测覆盖
- [ ] 端到端：一次真实运行后 Pages 部署成功，两个 JSON 在仓库可见

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。Steam 没有可靠的发售日期区间过滤参数，只能排序 + 本地水位线，可能漏掉「补发售」的老游戏，由每周回补兜底。