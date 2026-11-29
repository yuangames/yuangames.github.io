# 02 内容模型扩展与游戏信息表

Status: resolved

Type: task

## 内容

- `content.config.ts` 增加可选字段：`subtitle`、`developer`、`publisher`、`releaseDate`、`platforms`、`genres`、`storeLinks`、`pcMinimum`、`pcRecommended`、`sourceName`、`sourceUrl`。
- 新增 `GameMeta.astro`，在文章页正文顶部渲染信息表与配置表。
- `[desk]/[slug].astro` 挂载该组件；卡片与头版不变。

## 验收

- 现有 7 篇文章不受影响；新字段缺省时组件不渲染对应行。
