# 01: mod 内容模型与模板

**What to build:** 一篇手写 `desk: mods` 的 mod 文章能在 `/mods/<slug>` 渲染出所属游戏链接、作者、下载信息分组（网盘/页面/赞助）、版本与更新时间、中文简介与来源 URL；现有 `games` 与其它栏目渲染完全不变。

**Blocked by:** None (can start immediately)

**Status:** resolved（970a779；`pnpm check && pnpm build` 0 错误、26 页，`pnpm test` 17 通过）

- [ ] articles schema 新增可选字段：`game`（字符串）、`modAuthor`、`modVersion`、`sourceUpdatedAt`、`downloadLinks`（数组：`type`/`label`/`url`/`code?`/`size?`/`version?`）、`descriptionParagraphs`、`descriptionSourceUrl`、截图画廊字段
- [ ] `downloadLinks.type` 限定为 `netdisk` / `page` / `afdian`
- [ ] `desks.json` 的 mods blurb 更新为「模组推荐与获取：只收有明确来源、可核实的免费改动，附来源与下载信息。」
- [ ] mod 条目模板渲染：所属游戏链接、作者、下载信息分组、版本/更新时间、简介、来源 URL
- [ ] 旧文章不写新字段时渲染无任何变化
- [ ] `pnpm check && pnpm build` 全绿
