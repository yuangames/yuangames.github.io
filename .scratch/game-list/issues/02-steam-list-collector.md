# 02: Steam 列表采集与字段补齐

**What to build:** 从 Steam 搜索无限加载接口按 `Released_DESC` 抓取列表，解析 `data-ds-appid`、中文名与 `.search_released`；对每个新 appid 调 `appdetails` 补齐英文名、平台、类型、分类与发售状态。请求约 1 req/s，指数退避，失败有上限；单条失败不阻断整轮。

**Blocked by:** 01

**Status:** resolved

- [x] `search/results?sort_by=Released_DESC&category1=998&infinite=1` 前 2 页可解析出 appid、`l=schinese` 中文名、发售日期
- [x] 英文名取自 `appdetails?l=english`；中文名取自 `l=schinese`，缺失时回落英文并标记
- [x] `singlePlayer` 由 `categories` 是否含 `id: 2` 推导
- [x] 非 Windows、未发售、非游戏条目被排除；排除原因可追溯
- [x] 限速与退避有测试（mock fetch），失败重试不超过上限
- [x] 页面结构变化导致解析为空时显式失败，不静默产出空列表

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。注意 `appdetails` 不支持一次传多个 appid（实测只返回一个），需逐个请求。
- 2026-11-30：已实现 `src/steam-list.js` + `test/steam-list.test.js`（19 项），提交 `0783d1a`。排除原因码：`not-a-game`、`not-windows`、`coming-soon`、`missing-release-date`、`unparseable-release-date`、`details-failed`、`no-data`、`missing-name`。