# yuangames.github.io

游戏资讯站，基于 [Astro](https://astro.build) 与 [Halftone](https://github.com/ondelva/astro-theme-halftone)（MIT）主题构建，部署到 <https://yuangames.github.io>。

## 结构

站点源码位于 `workbuddy/`，与仓库根的 agent 文档分离：

```
.
├── workbuddy/            # Astro 站点源码
│   ├── src/
│   │   ├── config.ts     # 站点身份、栏目导航、SEO（唯一配置入口）
│   │   ├── content/      # desks.json / authors.json / articles/*.md
│   │   ├── i18n/         # 界面文案字典（en、ko、zh-CN）
│   │   └── pages/        # 首页、栏目页、文章页、colophon、404
│   ├── astro.config.mjs
│   └── lighthouserc.cjs
├── .github/workflows/
│   ├── deploy.yml        # 构建并部署到 GitHub Pages
│   └── ci.yml            # 类型检查、lint、对比度、构建与链接检查
└── docs/agents/          # 仓库的 agent 约定文档
```

## 内容模型

三个集合，栏目（desk）是站点主轴：

| 集合 | 位置 | 说明 |
| --- | --- | --- |
| `desks` | `src/content/desks.json` | `id` 即路由段，现有 `news` / `reviews` / `esports` |
| `articles` | `src/content/articles/*.md` | 文件名即 slug，路由为 `/<desk>/<slug>` |
| `authors` | `src/content/authors.json` | 署名条目 |

文章 frontmatter 必填项：`title`、`deck`、`desk`、`byline`、`date`、`hero`、`heroAlt`、`heroCredit`；`format` 取 `report` / `brief` / `photoessay`。

## 本地开发

需要 Node.js 22.12+ 与 pnpm（`package.json` 的 `packageManager` 锁定版本）。

```bash
cd workbuddy
pnpm install
pnpm dev        # http://localhost:4321，/styleguide 仅在开发环境可用
```

校验命令：

```bash
pnpm check          # 类型检查
pnpm lint           # ESLint
pnpm check:contrast # WCAG AA 配色检查
pnpm build          # 产物在 dist/
```

构建前设置 `SITE_URL=https://yuangames.github.io`，canonical、RSS、sitemap 与分享卡片均按该地址生成绝对 URL。

## 部署

仓库为用户站点仓库（`.github.io`），构建产物落在根路径：`astro.config.mjs` **不设置 `base`**，误加会导致资源 404。

部署流程：

1. 在仓库 `Settings → Pages → Build and deployment → Source` 选择 **GitHub Actions**。
2. 推送到 `main` 触发 `.github/workflows/deploy.yml`。

## 已知限制

- 评测栏目暂无评分字段。Halftone 原生不提供 score / pros / cons，如需结构化评分需在 `src/content.config.ts` 扩展 schema 并在组件中渲染。
- `src/assets/sample/` 下为主题自带的程序生成占位图，正式内容上线前应替换为实际截图。
