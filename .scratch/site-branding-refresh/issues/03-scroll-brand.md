# 03 · 首页滚动时导航左端显示品牌块

Status: resolved（提交 3578121 + 修复 7489c59，集成于 d0fec4c）
Type: task
Blocked by: —

## 动作

- 新增 `src/components/common/BrandMark.astro`（主标 `text-lg` + 副题 `text-sm text-muted`，baseline 对齐）。
- `src/layouts/Base.astro`：header 左端支持「静态」与「滚动触发」两种品牌块；末尾加内联 `IntersectionObserver` 脚本。
- `src/pages/index.astro`：`<main>` 起始处插入 `#plate-top` 哨兵；首页传参启用滚动品牌块。
- `src/styles/global.css`：`data-scrolled` 状态样式，含 `prefers-reduced-motion` 降级。

## 验收

- 首页顶部左端无品牌块；下滚越过刊头后淡入「游戏源生 YuanGames」；回顶隐藏。
- 非首页行为与现状一致；空站首页降级为常驻显示；无 JS 时不报错。

## Answer

已完成并经评审修复。新增 BrandMark.astro（主标 text-lg + 副题 text-sm text-muted，baseline 对齐）；Base.astro 支持 brand='static'|'scroll'；index.astro 加 #plate-top 哨兵并启用滚动品牌块；global.css 三态样式（默认可见、html.js 下隐藏未滚动态、data-scrolled 显示），含 reduced-motion 降级与无 JS/无 IO 兜底。门禁全绿。
