# 采集优化 · 未完成工单交接文档

状态：本地执行已暂停，转交其他会话执行。
基线：`main` = `4d4cd95`（本地领先 `origin/main` 1 个提交，未推送）。
测试基线（2026-11-28 22:2x 实测）：游戏库采集器 17/17、攻略采集器 89/89、站点 `lint`/`check`/`build` 全绿。

本文档把「尚未关闭的工单」改写成可独立执行的说明。每份工单文档自包含，不依赖本对话上下文。

## 一、工作区现状（未提交，执行前必读）

下列改动**尚未提交**，且与工单范围混杂。开始任何一张工单前先确认这些文件的内容，避免误提交或误回退。

| 文件 | 含义 | 归属 |
| --- | --- | --- |
| `tools/game-collector/src/images.js` | 封面候选链逐个尝试（未提交） | T05 |
| `tools/game-collector/src/refresh.js` | 新增：按 state.json 重抓封面的回填脚本 | T05 / T11 |
| `tools/game-collector/package.json` | 新增 `refresh` 脚本 | T05 |
| `tools/game-collector/data/name-map.json` | 补充译名（confirmed 分区） | T08 |
| `tools/guide-collector/src/config.js` | 图片参数同步 1920/q90/500KB/500MB | T05 |
| `workbuddy/src/assets/games/*/cover.webp`（9 张） | 已重抓为 1920×620 高清封面 | T05 |
| `workbuddy/src/content/articles/game-*.md`（9 篇） | 已回填中文主标 / 英文副标题 / heroAlt | T11 |
| `workbuddy/src/assets/games/game-oxygen-not-included{,-2}/`、`game-pixark{,-2}/`、`game-hearts-of-iron-4/` | 未入库采集产物，含重复 | T13 |
| `workbuddy/src/content/articles/game-oxygen-not-included{,-2}.md`、`game-pixark.md` | 未入库采集产物，含重复 | T13 |
| `.scratch/media-quality-and-titles/` | 上一轮同主题规格（已被本文档取代，可归档） | — |
| `.scratch/site-branding-refresh/` | 更早一轮规格（内容已合入，可归档） | — |

已提交（无需重做）：`src/article.js`（subtitle + 符号清洗）、`src/index.js`（五层译名 + appid 主键 + 重试队列）、`src/steam.js`（coverCandidates）、`src/config.js`（1920/q90/500KB/500MB）、`src/sanitize.js`、`src/namemap.js`、`src/wiki.js`、`src/translate.js`、`src/state.js`、`GameMeta.astro`、`test/collector.test.js`。

## 二、工单总览

| 工单 | 标题 | 状态 | 交接文档 |
| --- | --- | --- | --- |
| 05 | 封面与配图高清化 | 部分完成（代码在 HEAD，下载链路与回填未提交） | [T05](T05-hd-cover-pipeline.md) |
| 06 | 游戏资料区改版 | resolved | — |
| 07 | 发布内容符号规范 | resolved | — |
| 08 | 中文译名保障（免密钥三层） | 代码完成，测试与工单状态待收口 | [T08](T08-name-resolution-free.md) |
| 09 | 中文译名保障（机器翻译两层） | resolved | — |
| 10 | 游戏身份改为 appid 与失败重试 | resolved | — |
| 11 | 存量采集稿重新生成 | 未做（旧稿仍带旧格式） | [T11](T11-regenerate-existing-entries.md) |
| 12 | 文档、术语与部署配置 | 部分完成 | [T12](T12-docs-glossary-adr-secrets.md) |
| 13 | 重复与残缺采集产物清理 | 新发现，未做 | [T13](T13-dedupe-orphan-entries.md) |

原工单文件位于 `.scratch/game-collector/issues/`；本目录文档与它们冲突时，以本目录为准。

## 三、执行要点

1. **先跑基线门禁**，确认起点是绿的：
   - `cd tools/game-collector && pnpm check`
   - `cd tools/guide-collector && pnpm check`
   - `cd workbuddy && pnpm lint && pnpm check && pnpm build`
2. 两个采集器是**独立 Node ESM 目录**，各自 `pnpm install`；改动后先跑该目录 `pnpm check`。
3. 提交时**只提交本工单范围**的文件，不要 `git add -A`（工作区长期存在跨工单未提交改动）。
4. 部署由 `.github/workflows/collect.yml` 的 PAT 触发；本机到 GitHub 的 TLS 校验可能被拦，必要时用：
   `git -c http.proxy= -c https.proxy= -c http.sslBackend=schannel push`
5. 内容边界见 `docs/adr/0001-collection-content-boundary.md`；攻略来源口径见 `docs/adr/0003-guide-content-sourcing.md`。
6. frontmatter 由 `pnpm build` 逐字段校验并指名报错文件；`heroCredit`/`desk`/`byline` 为硬引用。

## 四、文档索引

- [T05 · 封面与配图高清化](T05-hd-cover-pipeline.md)
- [T08 · 中文译名保障（免密钥三层）](T08-name-resolution-free.md)
- [T11 · 存量采集稿重新生成](T11-regenerate-existing-entries.md)
- [T12 · 文档、术语与部署配置](T12-docs-glossary-adr-secrets.md)
- [T13 · 重复与残缺采集产物清理](T13-dedupe-orphan-entries.md)
