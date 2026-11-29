# 图片质量与游戏命名优化 · 规格

状态：已确认，待实施（grill 三问已答复）

## 事实基础

- **图片根因**：9 篇游戏条目的 `cover.webp` 全部是 231×87 的 Steam 胶囊图（`capsule_image`），而 `Plate.astro` 按 `[640,960,1400,1800]` 宽度渲染，放大数倍导致发虚；配图本身为 1600×900、质量正常。压缩参数：maxWidth 1600 / quality 80 / 单张 ≤300KB。
- **本环境可直连 Steam CDN**（实测 9 款 appid 的 `library_hero.jpg` 均返回 200），无需等 CI 即可重抓。
- **命名现状**：`title = nameCn`，但 nameCn 常含拼接英文（如 `No Man's Sky 无人深空`、`边缘世界 RimWorld`）；无官方中文名时回退英文；`subtitle` 字段因条件写错（`game.subtitle ? ... : null`，而 resolveGame 从不设该字段）从未输出。

## 已确认决策

| # | 决策 | 结论 |
| --- | --- | --- |
| Q1 | 封面图源 | 改用 Steam 高清图库：按 appid 直取 `library_hero.jpg`（1920×620）→ `header.jpg` → `capsule_616x353.jpg` → API capsule；预算放宽为 quality 90 / 单张 ≤500KB / maxWidth 1920 |
| Q2 | 存量处理 | 立即重抓 9 篇封面并回填标题 |
| Q3 | 译名来源 | LLM 生成候选译名（我给出），落地前在报告中列出供审阅 |

## 实施批次

### B1 · 采集器图源升级（tools/game-collector）

- `steam.js`：normalize 增加 `coverCandidates`（由 appid 构造上述四级 URL）。
- `images.js`：封面按候选链逐个尝试下载，首个成功即用；`config.image` 更新为 maxWidth 1920 / quality 90 / maxBytes 500KB。
- `guide-collector/src/{images,config}.js` 同步质量参数（maxWidth 1920 / q90 / 500KB），保持两线一致。

### B2 · 命名规范化

- `article.js`：无条件输出 `subtitle: ${nameEn}`；`title: ${nameCn}` 保持。
- `index.js`：新增 `pureChinese()`——当 nameCn 同时含 CJK 与等于/包含于 nameEn 的拉丁词时，剥离拉丁部分（清理 `No Man's Sky 无人深空` 类拼接）。
- `data/name-map.json`：补充缺中文名条目（LLM 候选）：factorio→异星工厂、grim dawn→邪恶黎明、kingdoms and castles→王国与城堡、mindustry→心智工业、pillars of eternity ii: deadfire→永恒之柱2：亡焰、baldi's basics plus→巴迪的基础教育 Plus，及池内高置信项（company of heroes 3→英雄连3、slay the spire 2→杀戮尖塔2、knights of honor 2: sovereign→荣誉骑士2：君主、silent hill f→寂静岭f、hellraiser: revival→猛鬼追魂：复活）。不确定者（gears e-day、universim、zero sievert、field of glory）暂不加，维持现有逻辑。

### B3 · 存量回填（本地执行）

- 新增 `tools/game-collector/src/refresh.js` + `pnpm refresh`：从 state.json 读已发布条目，按新候选链重抓 cover 覆盖 `src/assets/games/<slug>/cover.webp`。
- 执行后核对 9 张封面尺寸应为 1920×620（或回退源尺寸），体积 ≤500KB。
- 逐篇更新 frontmatter：`title`=纯中文、`subtitle`=英文原名、`heroAlt` 同步；正文首段英文原名保留不变。

## 验收

- 9 篇 title 全为中文、subtitle 全为英文；无拼接英文标题。
- 封面为高清源，尺寸 ≥1920 宽（或回退源原尺寸），肉眼不可见放大失真。
- 两条采集器 `pnpm check` 通过；站点 `check / lint / build` 通过。
- 未来采集的新条目自动走高清图源与规范命名。
