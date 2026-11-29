# 01: mod 内容模型扩展

**What to build:** 在 `site/src/content.config.ts` 的 articles schema 上新增 mod 专属可选字段，使一篇 `desk: mods` 的稿件能携带所属游戏、作者、来源、版本、下载信息与截图画廊；同步更新 `desks.json` 的 mods blurb，并提供 mod 条目模板组件（如需）。现有 `games` 文章行为必须完全不变。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 新增 `game`（字符串，mod 条目必填）、`modAuthor`、`modVersion`、`sourceUpdatedAt`、`downloadLinks`（数组：`type`/`label`/`url`/`code?`/`size?`/`version?`）、`descriptionParagraphs`、`descriptionSourceUrl`、`images.screenshots` 与 `screenshotAlts`
- [ ] `downloadLinks` 的 `type` 限定为 `netdisk` / `page` / `afdian`
- [ ] `desks.json` 的 mods blurb 更新为「模组推荐与获取：只收有明确来源、可核实的免费改动，附来源与下载信息。」
- [ ] mod 条目模板渲染：所属游戏链接、作者、下载信息分组、版本/更新时间、简介、来源 URL
- [ ] 旧文章（含 games）不写新字段时渲染无任何变化
- [ ] `pnpm check && pnpm build` 全绿
