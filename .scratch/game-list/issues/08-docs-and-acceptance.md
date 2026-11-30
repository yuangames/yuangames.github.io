# 08: 文档、术语与验收收口

**What to build:** 同步 README、`tools/game-collector/README.md`、`SECRETS.md` 与术语/ADR：说明两个 JSON 的用途、更新节奏、水位线与失败语义。完成端到端验收：dry-run 报告、真实运行、Pages 部署与线上核对。

**Blocked by:** 05、06、07

**Status:** resolved

- [x] `GLOSSARY.md` 增补「游戏基础映射」「新游观察名单」「名称来源」
- [x] `docs/adr/0008-game-mapping-source-and-identity.md` 落地
- [x] README 说明 `game-list.json` / `coming-soon.json` 的作用与更新节奏
- [x] `SECRETS.md` 说明无需新增密钥、Steam 限速要求
- [ ] `pnpm check && pnpm build` 通过（`pnpm check` 已通过；`pnpm build` 本机受网络限制待 CI 复核）
- [ ] 首次真实运行的报告可复核：新增/更新/未匹配/失败数量与原因
- [ ] 端到端验收：Collect 提交 HEAD、同 HEAD 的 Pages run、线上页面均可核对

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。
- 2026-11-30：文档与术语已落地，提交 `85af837`。`pnpm check` 0 错误；`pnpm build` 在本机被网络拦截 `cdn.jsdelivr.net`（字体文件）而失败，属环境限制，与本次改动无关（改动只在 `tools/` 与文档），需在 CI 或联网环境复核。
- 2026-11-30：后两项为运维验收，需首次定时运行后在 Actions 日志与仓库中核对，本票保留为「代码与文档完成、待线上确认」。