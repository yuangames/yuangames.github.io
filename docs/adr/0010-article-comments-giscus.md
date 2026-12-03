# ADR-0010：文章评论以 giscus + GitHub Discussions 承载，点击后加载

## Context

站点是纯静态 Astro 站，部署在 GitHub Pages，没有可承载写入的后端；反馈已经以 Issue 为真相源（[ADR-0009](0009-feedback-issue-backend.md)）。读者希望在每篇文章末尾看到评论框与评论列表，并要求使用 GitHub 账号登录后才能评论。

文章有三种形态：单篇稿件、攻略系列（一个系列由多个分页文件组成）、采集器生成的游戏 / MOD / 修改器条目。站点面向中文读者，giscus.app 与 GitHub 的可达性并不稳定；主题要求 Lighthouse 四类评分 ≥95，并默认不在页面里引入第三方脚本。

## Decision

- 评论使用 **giscus**，数据存 GitHub Discussions。仓库 public；分类名 `Comments`，类型为 `Announcements`，只有 App 与维护者能创建讨论，读者只能评论。
- 评论区只出现在文章页（`ArticleView`），位置在作者署名之后、相关阅读之前；列表页、关于页、反馈页不出现。
- 映射使用 `specific` + `term`：单篇为 `<desk>/<slug>`，攻略系列为 `<desk>/<series>`；同系列所有续页共用一条讨论串。
- **点击后才注入** giscus 脚本与 iframe；未点击时页面不发出任何第三方请求。加载失败只显示一行提示，不阻断正文。
- 明暗主题跟随站点：`light` / `dark` / `system → preferred_color_scheme`；切换时通过 `postMessage` 同步。
- 界面语言取 `site.locale`；启用 reaction；v1 不在卡片或列表显示评论数，避免构建期再引入 Discussions GraphQL 依赖。
- 反馈与评论分属两套数据：反馈是 Issue（可触发采集并回写结果），评论是 Discussion（讨论）。二者不合并。
- 主题「禁止 CDN 脚本」的规则在此开一个显式例外：giscus 是唯一允许按交互加载的第三方评论脚本。

## Considered Options

- giscus：采用。零后端，GitHub 登录天然满足要求，支持 `zh-CN` 与主题同步；代价是数据存放在 GitHub，并依赖 giscus.app 与 GitHub 的可达性。
- utterances：淘汰。Issues 存储会与反馈条目混在同一空间，功能与维护活跃度也不如 giscus。
- Waline / Twikoo：淘汰。需要 Vercel / CloudBase 与数据库，引入后端与运维，违背静态边界。若未来大陆直连成为硬约束，另立 ADR 重新评估。
- Gitalk：淘汰。维护停滞，认证代理与限流问题多。
- 自建 OAuth 代理 + 自存评论：淘汰。GitHub OAuth 需要 client secret，必须新增服务端与数据库。

## Consequences

- 上线前需要仓库管理员完成三步：开启 Discussions、安装 giscus GitHub App、创建 `Comments` 分类并把 `categoryId` 填入 `config.ts`。未填时评论区整块不渲染。
- 评论依赖 GitHub 账号与网络可达性；giscus.app 或 GitHub 不可达时评论不可用，但文章页仍完整可用。
- 评论内容与审核都在 GitHub，站点没有本地评论表；删除仓库或卸载 App 会一并失去评论。
- 攻略系列的续页共用一条讨论串，读者在任一页评论都会出现在系列首页（同一条 Discussion）。
- 不展示评论数，卡片与列表不会出现「N 条评论」。
