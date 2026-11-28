# 06 去重主键迁移到 appid 与失败重试队列

Status: open

Type: task

批次：A

## 内容

- `state.games` 的键由源站 `sourceId` 改为 Steam `appid`；旧数据迁移写入 `state.aliases`（sourceId 到 appid），保证既有 6 篇不因换键被重复发布。
- 保留 `slug`、内容哈希与首次发布日期；哈希变化时原地重写 frontmatter 与正文，不新增文章、不改写 URL。
- 新增 `state.retry`：解析失败的 `sourceId` 记入并下一轮优先补偿；连续失败 3 次转入 `state.abandoned` 并记录原因。
- 发布前的文件名占用扫描范围从 `articles/` 扩展到同时考虑 `assets/games/<slug>/`，避免同名重建。

## 影响文件

- `tools/game-collector/src/state.js`、`src/index.js`
- `tools/game-collector/state.json`

## 验收

- 以现有 `state.json` 直接运行，不产生重复文章。
- 同一 appid 的第二次运行不新增文件；资料变化后原地更新且 URL 不变。
- 重试队列的行为有单测：首次失败入队、第三次失败转 abandoned。
