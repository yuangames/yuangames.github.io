# 03: 游民星空快照与匹配

**What to build:** 抓取 `https://www.gamersky.com/z/list_hot/`，解析中文名与专题 slug；先按中文名在映射内匹配，查不到再用 `storesearch(cc=CN)` 反查 Steam。命中一律进待核对区（`nameCnSource: 'gamersky'`，写 `name-map.json` 的 `pending`）；匹配不到标 `matchStatus: 'unmatched'`，不猜。未在 Steam 正式发售的条目写入 `coming-soon.json`。

**Blocked by:** 01

**Status:** resolved

- [x] 页面解析出中文名与 `gamerskyUrl`，条数与页面一致
- [x] 映射内命中时不再发起 `storesearch`
- [x] `storesearch` 命中 → 写 appid、`matchStatus: 'matched'`、中文名进 `pending`
- [x] 匹配不到 → `appid: null`、`matchStatus: 'unmatched'`，不写 `pending`
- [x] 已发售条目进主映射，未发售进 `coming-soon.json`
- [x] 页面结构变化导致解析为空时显式失败
- [x] 解析与匹配路径有测试（固定页面快照）

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。游民中文名可能为媒体自起（如「渊舟蚀影」「深馅地牢」），自动反查误命中率需人工核对兜底。
- 2026-11-30：已实现 `src/gamersky.js` + `test/gamersky.test.js`（8 项），提交 `facb4c4`。同名多条映射判 `ambiguous-mapping`，不反查；英文名缺失由 05 的编排层补齐。