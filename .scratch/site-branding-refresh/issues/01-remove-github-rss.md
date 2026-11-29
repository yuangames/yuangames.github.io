# 01 · 移除全站 GitHub 与 RSS 入口

Status: resolved（提交 fc4a39cb，集成于 b48061bd）
Type: task
Blocked by: —

## 动作

- `src/config.ts`：删除 `nav.social` 键；`nav.footer[0].links` 移除「RSS 订阅」。
- `src/components/common/SEO.astro`：删除 `<link rel="alternate" type="application/rss+xml" .../>`。
- 删除 `src/pages/rss.xml.ts`。
- 同步修正 `src/layouts/Base.astro`、`src/pages/colophon.astro` 中对 `nav.social` 的引用。
- 保留 `package.json` 的 `@astrojs/rss` 依赖。

## 验收

- `pnpm build` 通过；线上无 `/rss.xml`；页面 `<head>` 无 RSS 声明；页脚无 GitHub / RSS 图标。

## Answer

已完成。改动：config.ts 删 `nav.social`、footer 去 RSS；SEO.astro 删 RSS link；删除 pages/rss.xml.ts；Base.astro 与 colophon.astro 同步去除引用与失效 import。门禁：check 0 error、lint 通过、build 16 页、dist 无 rss.xml 与 RSS/GitHub 残留。@astrojs/rss 依赖按规格保留。
