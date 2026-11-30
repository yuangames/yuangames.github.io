# 08: 文档、术语与验收收口

**What to build:** 同步 README、`tools/game-collector/README.md`、`SECRETS.md` 与术语/ADR：说明两个 JSON 的用途、更新节奏、水位线与失败语义。完成端到端验收：dry-run 报告、真实运行、Pages 部署与线上核对。

**Blocked by:** 05、06、07

**Status:** ready-for-agent

- [ ] `GLOSSARY.md` 增补「游戏基础映射」「新游观察名单」「名称来源」
- [ ] `docs/adr/0008-game-mapping-source-and-identity.md` 落地
- [ ] README 说明 `game-list.json` / `coming-soon.json` 的作用与更新节奏
- [ ] `SECRETS.md` 说明无需新增密钥、Steam 限速要求
- [ ] `pnpm check && pnpm build` 通过
- [ ] 首次真实运行的报告可复核：新增/更新/未匹配/失败数量与原因
- [ ] 端到端验收：Collect 提交 HEAD、同 HEAD 的 Pages run、线上页面均可核对

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。