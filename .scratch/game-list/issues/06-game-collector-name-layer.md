# 06: game-collector 译名层接入

**What to build:** 把 `chineseName()` 的来源顺序改为：Steam `appdetails` 官方名 → 映射（`nameCnSource: 'steam'`）→ 已有条目名 → 映射（`nameCnSource: 'gamersky'`，待核对）→ 维基 → LLM → 翻译。`name-map.json` 降级为纯 pending 区，不再写 `confirmed`；人工确认后写回主映射。

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] 未收录进站内游戏库的游戏也能命中映射里的中文名
- [ ] 游民来源只进待核对区，本轮不当作正式中文名发布
- [ ] `name-map.json` 只写 `pending`，`confirmed` 不再写入
- [ ] 五层降级顺序有测试覆盖，任一层失败不影响后续
- [ ] 已有条目名与映射冲突时以已有条目名为准并记录冲突
- [ ] 全链路 `--dry-run` 不写映射与 `name-map.json`

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。现有五层实现在 `src/index.js` 的 `chineseName()`。