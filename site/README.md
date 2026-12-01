# 游戏源生 · 站点

`yuangames.github.io` 的 Astro 静态站点：游戏库、攻略、MOD 与修改器四类内容，构建期读取
`src/content/` 下的 Markdown 与 JSON，输出静态 HTML 部署到 GitHub Pages。基于 Halftone 主题
（MIT，见 [LICENSE](LICENSE) 与根仓库的 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)）。

采集器与工作流在仓库根目录：内容由 `tools/` 下的四个采集器写入，排期与运行方式见根
[README](../README.md)。

## 命令

```bash
pnpm install
pnpm dev               # http://localhost:4321，开发时可用 /styleguide
pnpm build             # 构建到 dist/，包含分享卡与头版分辨率检查
pnpm check             # astro check（类型）
pnpm test              # node --test（含两次全站构建，较慢）
pnpm lint
pnpm check:contrast    # 全部颜色 token 的 WCAG AA 对比度
pnpm format
```

构建需要网络：字体在构建期从 Fontsource 拉取并自托管。

## 内容模型

三个集合，schema 在 `src/content.config.ts`：

- `articles`：全部栏目共用。`desk` 引用栏目 id，文件名即 slug，路由 `/<desk>/<slug>/`。
  攻略系列的续页用 `series` + `page` 挂在 `/<desk>/<series>/<n>/`。
- `desks`：栏目注册表，`id` 同时是路由段；`order` 决定首页顺序。
- `authors`：署名与编辑部。`byline` 引用作者 id。

约定：

- `date` 是**本站收录/发布日**，全站一致；来源站日期用 `releaseDate` / `sourceUpdatedAt`。
- 每篇文章必须有 `hero`、`heroAlt`、`heroCredit`；游戏条目另有六图 `images`。
- 栏目是否进入 sitemap 由内容决定：有非草稿文章的栏目才收录。
- 首页头版 lead 需要 ≥1920 宽的封面；低分辨率封面仍可作为普通卡片出现。

新增栏目：`desks.json` 加一行 + `src/config.ts` 的 `nav.header` 加一项；结构化资料型栏目还要
扩展 `content.config.ts` 与对应 meta 组件，参考 `docs/` 下的模板说明。

## 质量门

- `.github/workflows/ci.yml`（仓库根）：类型、lint、对比度、测试、构建、Lighthouse（真实页面）、
  站内链接检查。
- `.github/workflows/deploy.yml`：部署前跑类型、lint 与对比度，构建后再发布 Pages。
- `lighthouserc.cjs`：移动端四类 ≥0.95，页面清单会按 `dist/` 是否存在自动过滤。

## 反馈与搜索

- `/feedback` 构建期读取 GitHub Issues（需要 `GITHUB_TOKEN`），提交入口预填 GitHub Issue。
- `/search-index.json` 在构建期生成；`/game-index.json` 由游戏采集器投影，站点只读。
- `/rss.xml` 输出最近 50 条内容（攻略系列折叠为首个入口）。
