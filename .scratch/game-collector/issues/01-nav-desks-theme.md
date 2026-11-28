# 01 导航、栏目与主题切换改造

Status: resolved

Type: task

## 内容

- `config.ts` 的 `nav.header` 改为：首页 / 游戏库 / 攻略 / MOD / 关于。
- `desks.json` 新增 `games`、`guides`、`mods`；`authors.json` 新增「游戏数据组」。
- `ThemeToggle` 改为纯图标（去掉 System/Light/Dark 英文单词），补中文文案。
- 修复 `[desk]/[...page].astro] 在空栏目下 `lead.data.hero` 崩溃的问题，改渲染空态。

## 验收

- `pnpm build` 通过；`/guides`、`/mods` 可访问且不崩。
