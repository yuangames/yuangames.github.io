# 06: game-collector 译名层接入

**What to build:** 把 `chineseName()` 的来源顺序改为：Steam `appdetails` 官方名 → 映射（`nameCnSource: 'steam'`）→ 已有条目名 → 映射（`nameCnSource: 'gamersky'`，待核对）→ 维基 → LLM → 翻译。`name-map.json` 降级为纯 pending 区，不再写 `confirmed`；人工确认后写回主映射。

**Blocked by:** 01

**Status:** resolved

- [x] 未收录进站内游戏库的游戏也能命中映射里的中文名
- [x] 游民来源只进待核对区，本轮不当作正式中文名发布
- [x] `name-map.json` 只写 `pending`，`confirmed` 不再写入
- [x] 五层降级顺序有测试覆盖，任一层失败不影响后续
- [x] 已有条目名与映射冲突时按规格顺序取映射可信名，并在日志记录冲突
- [x] 全链路 `--dry-run` 不写映射与 `name-map.json`

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。现有五层实现在 `src/index.js` 的 `chineseName()`。
- 2026-11-30：已实现，提交 `b39baf9`。注：实现保留旧 `confirmed` 词表作为降级层以兼容历史数据，但不再写入；映射内同名多译名视为歧义，跳到下一层。
- 2026-11-30：代码审查后移除了旧 `confirmed` 词表降级层，译名顺序与规格完全一致；映射与已有条目名冲突时按规格取映射名并 `console.warn` 记录。