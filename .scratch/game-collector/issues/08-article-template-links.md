# 08 文章模板调整：副标题、双获取途径、删减冗余块

Status: open

Type: task

批次：B（依赖 05、07）

## 内容

- `title` 恒为中文名；`deck` 不再拼接英文名前缀，英文名改由 `subtitle` 承载（副标题位置固定展示）。
- `storeLinks` 固定两项：`Steam 商店页` 在左，`源站页面` 在右，指向 byrutgame 详情页。
- `GameMeta.astro` 删除末尾的资料来源小字段渲染块（`sourceName` / `sourceUrl`），资料出处由获取途径的源站按钮承担。
- 兜底正文模板删除「获取方式」小节，只保留一句话概览、这是什么游戏、配置需求。
- LLM 提示词同步删除获取方式节要求。

## 影响文件

- `tools/game-collector/src/article.js`、`src/config.js`、`src/llm.js`
- `workbuddy/src/components/article/GameMeta.astro`
- `workbuddy/src/content.config.ts`（如字段语义调整）

## 验收

- 构建通过；文章页获取途径出现两个按钮且顺序为 Steam 在左、源站在右。
- 页面底部不再出现资料来源行。
- 正文不再包含获取方式小节。
