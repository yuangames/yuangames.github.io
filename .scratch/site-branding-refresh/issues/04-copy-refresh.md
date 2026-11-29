# 04 · 关于本站与站点描述文案重生成

Status: resolved（提交 465b04a + meta 修正 7489c59，集成于 d0fec4c）
Type: task
Blocked by: —

## 动作

- `src/config.ts` 的 `site.description` 换成短版（见 spec 批次 B3）。
- `src/pages/colophon.astro`：lede 换长版；「采写方式」段落改为「内容边界」；「配图说明」按 spec 微调。
- 逐字审校后再落地。

## 验收

- 三处描述口径一致（资料站定位、不宣称评测 / 电竞原创）；无与 ADR-0001 冲突的表述。

## Answer

已完成并经评审补正。site.description 换短版；colophon lede 换长版、「采写方式」改为「内容边界」、「配图说明」微调；评审后同步修正页面级 meta/og description 为「游戏源生（YuanGames）的定位、内容边界与联系方式。」。check:contrast 全部 ≥4.5:1。
