# 01: 内容模型扩展与多页呈现

**What to build:** 一篇带 `series` 与 `page` 的攻略稿件可以被构建、被路由到 `/guides/<series>` 与其下的 `/guides/<series>/<n>`，页与页之间有「上一页 / 下一页」，文末固定一行灰色小字**资料来源行**；栏目页与首页把同一个**攻略系列**折叠成一张卡片并标注「共 N 页」。不带这两个字段的文章必须与今天完全一致地渲染。

**Blocked by:** None (can start immediately)

**Status:** resolved（f99a404；回归比对：16 页构建产物除新增 CSS 规则的文件名外逐字节一致，rss/sitemap md5 未变）

- [ ] `content.config.ts` 新增可选字段 `series`（系列标识）、`page`（页码，正整数）、`sourceLine`（纯文本，不含链接）；旧文章不写即视为单页
- [ ] `/guides/<series>` 渲染第 1 页，`/guides/<series>/<n>` 渲染续页；第 1 页额外给出本系列各页锚点列表充当目录
- [ ] 每页底部有可达的「上一页 / 下一页」导航
- [ ] 文末**资料来源行**以最小字号与灰色呈现，沿用 `.article-body figcaption` 的等宽字体语言，不干扰正文阅读
- [ ] 栏目页与首页把同一 `series` 的多个页面折叠为一张卡片，取第 1 页标题与头图，并标注「共 N 页」
- [ ] `related` 计算与 RSS/sitemap 不被重复分页污染
- [ ] `pnpm check && pnpm lint && pnpm build` 全绿；现有单页文章渲染无任何变化（可用构建产物页数与内容比对）
