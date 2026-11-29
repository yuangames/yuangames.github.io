# 03: 文章模型与渲染

**What to build:** trainers 文章可渲染；`game` 作为游戏名文本，命中站内游戏时才链接；复用下载信息展示。

**Blocked by:** 01

**Status:** resolved（21a3928、f28e842）

- [ ] `site/src/content.config.ts` 明确 trainers 的 `game` 语义与校验
- [ ] `site/src/pages/[desk]/[slug].astro` 支持 trainers 无站内游戏
- [ ] `ModMeta` / i18n 文案兼容 trainers
- [ ] 手写样例文章验证构建
- [ ] `pnpm check && pnpm build`
