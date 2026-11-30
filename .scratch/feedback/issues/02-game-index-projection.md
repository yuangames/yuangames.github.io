# 02: 游戏索引投影（采集器 → `site/src/data/game-index.json`）

**What to build:** game-collector 在 `updateMapping` 后生成站点投影 `site/src/data/game-index.json`，并暴露站点端点 `site/src/pages/game-index.json.js`。契约见 `.scratch/feedback/spec.md`「游戏索引投影」。

**Blocked by:** None

**Status:** resolved

- [ ] `tools/game-collector/src/config.js` 增加 `paths.siteData.gameIndex = <repoRoot>/site/src/data/game-index.json`
- [ ] 新增纯函数模块（如 `tools/game-collector/src/game-index.js`）：输入 `game-list.json` 条目与 `state.json`，输出 `[{ appid, slug, nameCn, nameEn, releaseDate }]`
- [ ] 只取主映射，过滤 `delisted: true`；`slug` 按 appid 从 `state.json` 查已发布条目，无页面为 `""`
- [ ] 按 appid 数值升序；`appid`/`releaseDate` 为字符串，缺失填空串
- [ ] 在 `index.js` 的映射更新后调用投影写入（`--dry-run` 不写）
- [ ] `tools/game-collector/scripts/commit-collection.sh` 的 `git add` 增加 `site/src/data/game-index.json`
- [ ] 新增 `site/src/pages/game-index.json.js`：读取 `../data/game-index.json`，返回 `application/json; charset=utf-8`（参考 `search-index.json.js`）
- [ ] `test/game-index.test.js` 覆盖：过滤 delisted、slug 命中/为空、排序、字段类型
- [ ] `tools/game-collector` 的 `npm run check` 全绿；`site` 的 `pnpm check` 0 错误

## Comments

- 2026-11-30：按 `/implement-spec` 从 handoff 设计创建。站点不读 `tools/`（ADR-0008），只消费本投影。
- 2026-11-30：已实现，提交 `46cf628`；game-collector 193/193、site `pnpm check` 0 错误。
