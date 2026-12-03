# ADR-0011：页脚访问量用 Busuanzi，口径按天去重累加

## Context

读者希望在页脚看到全站 PV 与 UV。站点纯静态，没有服务器；主题已有的 `analytics` 配置（Plausible / Umami / GA4）只提供看板，无法把数字直接渲染到页脚。候选方案需要在「零后端、快速上线」与「数据自持、可扩展单篇统计」之间取舍。

## Decision

- v1 使用 **Busuanzi**（不蒜子）：页脚显示全站累计 `访问 PV` 与 `访客 UV`。
- 封装在 `Stats.astro`，由 `config.stats.provider` 控制；`provider: null` 时不发任何请求。
- 脚本在 `load` 之后空闲时注入；数字出现前整行隐藏，加载失败或被拦截时保持隐藏，不留 `0`、不占位。
- 不展示单篇阅读数、不展示今日数据、不做热门榜。
- UV 定义为「按天去重的浏览器标识累加」，不等于严格独立访客；口径写入 `GLOSSARY.md` 与关于页。
- 第三方脚本例外：Busuanzi 是除 Analytics 与 giscus 外唯一允许的第三方脚本，且必须延迟加载。
- 未来需要单篇阅读数或热门榜时，用自建 Cloudflare Worker + KV 替换 `Stats.astro`，config 接口不变。

## Considered Options

- Busuanzi：采用。约 2KB、无需账号、直接满足页脚展示；代价是数据不归本站、口径固定、服务可用性不可控。
- 自建 Cloudflare Worker + KV：暂缓。可控、可扩展单篇与热门榜，但要新增服务、CORS 与防滥用，超出本轮范围。
- Umami / Plausible：可作为分析看板另行启用（`analytics` 已有接口），但不能把数字渲染到页脚，不能替代本需求。
- GoatCounter：淘汰。公开计数接口只给 PV，没有 UV。
- GitHub 仓库 traffic 接口：淘汰。统计的是仓库页访问，不是 GitHub Pages 站点访问。

## Consequences

- 页脚数字依赖第三方服务；服务不可用或被拦截时整行隐藏，不影响页面其他部分。
- 数字为全站累计，包含爬虫等非人类访问；UV 是近似值。
- Busuanzi 会在浏览器写入匿名标识并发起跨域请求；本站面向中文读者，不引入 Cookie 弹窗，改为在关于页增加一行说明。
- 换用自建服务时历史数据不迁移，计数从零开始。
