# 攻略内容规范（模板与质量门）

本文件是「攻略」栏目所有稿件的**唯一模板来源**：frontmatter 字段、正文章节骨架、图片与来源行口径、质量门阈值与 `--force` 旁路规则，均以这里为准。采集器（`tools/guide-collector/`）与手动补录都按此执行。

内容来源口径见 [ADR-0003](adr/0003-guide-content-sourcing.md)：正文搬运源站图文、保留原文句子，仅做 HTML→Markdown 清洗；图片不使用源站图，统一改用 Steam 官方素材；文末固定一行灰色小字标注来源站名。

> 字段名以 `site/src/content.config.ts` 的实际 schema 为准。`series` / `page` / `sourceLine` 三个增量字段由工单 01 落地，**当前该分支尚未合并**，本文按这三个字段名书写，待 01 合并后以 schema 为准。

## 适用范围

- `desk` 固定为 `guides`，`byline` 固定为 `['yuangames-games']`。
- **一个游戏 = 一个多页系列**：同一款游戏的全流程攻略拆成多页，由 `series` 聚合、由 `page` 排序。
- 不带 `series` / `page` 的文章视为单页文章，行为与今天完全一致。

## frontmatter 模板

```yaml
---
title: '艾尔登法环 全流程攻略'
deck: '从宁姆格福到王城的完整路线，含 BOSS 打法、支线触发与 Build 思路。'
standfirst: '本站整理的全流程图文攻略，按源站原始分页呈现。'
desk: 'guides'                 # 固定
kicker: '全流程攻略'
byline: ['yuangames-games']
date: 2026-12-01               # YYYY-MM-DD
hero: '../../assets/guides/elden-ring-cover.avif'
heroAlt: '艾尔登法环实机封面图'
heroCaption: '封面图'
heroCredit: '实机画面 · 本站整理'   # 中性文案，不含站名与链接
heroFocus: 'center'
format: 'report'
featured: true
tags: ['艾尔登法环', '开放世界', '魂系']

# —— 攻略增量字段（工单 01 落地）——
series: 'elden-ring'           # 系列标识，同时是路由段与文件名前缀
page: 1                        # 页码，从 1 起
sourceLine: '资料来源：游民星空'  # 文末灰色小字，纯文本、无链接

# —— 复用游戏信息区字段（可选，与游戏库条目一致）——
subtitle: 'Elden Ring'
developer: 'FromSoftware'
publisher: 'Bandai Namco'
releaseDate: 2022-02-25
genres: ['动作', '角色扮演']
platforms: ['PC', 'PS5', 'Xbox Series X|S']
storeLinks:
  - { label: 'Steam', href: 'https://store.steampowered.com/app/1245620' }
---
```

| 字段 | 必填 | 规范 |
| --- | --- | --- |
| `series` | 多页必填 | 小写 kebab-case（正则 `^[a-z0-9]+(?:-[a-z0-9]+)*$`），与 `picks.json` 的 `series` 一致；缺省即单页文章 |
| `page` | 多页必填 | 正整数，从 1 起；同系列连续编号 |
| `sourceLine` | 多页必填 | 纯文本站名，如「资料来源：游民星空」；**不含 URL、不含可点击链接**（schema 有正则约束） |
| `game` | 否 | 已收录游戏条目的 slug（如 `game-baldurs-gate-3`）；该游戏在游戏库无条目时省略 |
| `steamAppid` | 否 | 该游戏的 Steam appid，取 `picks.json`；同游戏导航大纲用它按游戏聚合 |
| `developer` / `publisher` / `releaseDate` / `genres` / `platforms` / `storeLinks` | 否 | 复用游戏信息区，与该游戏库条目保持同名同值，便于互链 |
| `heroCredit` | 是 | 中性文案（如「实机画面 · 本站整理」），**不出现任何源站站名与链接** |

> `storeLinks[].href` 必须是合法绝对 URL，否则 schema 校验失败。攻略不设 `sourceUrl`：来源信息只走文末纯文本来源行，避免出现第二个出处入口。

## 正文章节骨架

固定 h2 顺序如下；`主线流程分节` 下用 h3 拆分子节（每章 / 每个区域一节）。**全系列 h2 合计不得少于 5 个**，骨架即保证下限：

```markdown
（导语：两到三段，交代覆盖范围与适用版本，不设标题）

## 游戏信息与版本说明
版本号、平台差异、所需 DLC、是否含剧透说明。

## 前期准备与系统要点
开局职业 / 初始装备、核心系统、键位与设置建议。

## 主线流程分节
### 第一幕 …
### 第二幕 …

## 收集要素与支线
地图点位、支线触发条件、收集品清单。

## 常见问题
BOSS 卡关、机制疑问、常见报错。

（文末由 sourceLine 字段渲染为灰色小字来源行，正文不再手写一行）
```

- 正文措辞保留源站原文句子，清洗阶段去掉站名、外链与水印文本。
- LLM 只生成 `deck` / `tags` / `heroAlt` 与分节标题规范化，**不改动正文措辞**。

## 图片来源与来源行口径

| 项 | 口径 |
| --- | --- |
| 图片来源 | **仅限 Steam 官方素材**（capsule / header / library 与实机截图）；**不使用源站图** |
| 入库路径 | `site/src/assets/guides/`，下载后压缩 |
| 数量 | 全系列 ≥ 8 张，且**第 1 页必须有封面** |
| 图注 / `heroCredit` | 中性文案，不出现站名、外链或水印文字 |
| 资料来源行 | **纯文本站名**，无可点击链接、不含导流；写入 `sourceLine`，由模板在文末渲染 |

## 质量门

命中任一项即跳过该系列并记录原因（不影响整轮）：

| 指标 | 阈值 |
| --- | --- |
| 全系列正文合计 | ≥ 3000 字 |
| 单页正文 | ≥ 400 字（不足则先并入相邻页，合并后仍不足才拒发并记录原因） |
| 全系列 h2 分节 | ≥ 5（源站分页优先时按源页计数） |
| 全系列配图 | ≥ 8 张，且第 1 页必有封面 |
| 残留检查 | 正文无第三方站名、外链、水印文本 |
| frontmatter | 逐字段通过 schema（由 `pnpm build` 兜底） |

**`--force <series>` 旁路规则**：命中时绕过以上全部门槛（含幂等去重——已发布过的系列也会被重新点名发布），仅在 `state.json` 标记 `forced: true`，并在提交信息中标注 forced；用于人工指定的补发场景，不作为常规通道。官方素材整体不可用时以占位图降级通过：第 1 页封面为中性占位图，`heroAlt` 与正文注明「本系列暂无官方素材」，正文照常发布。

## slug 命名与多页路由

- 系列标识 `series` 即路由段，取值与 `picks.json` 一致，采用 kebab-case，与游戏库 `game-<slug>` 同为「前缀 + 名称」纪律。
- 仓库内文件名与路由一致：**第 1 页 `<series>.md`**，续页 `<series>-<n>.md`（`n` ≥ 2）。`<series>-p<n>.md` 是早期草稿写法，已废弃——它会让第 2 页文件名变成 `<series>-p2.md`，与 `[page].astro` 的 `/guides/<series>/2` 路由不一致。
- 路由（由工单 01 实现）：第 1 页 `/guides/<series>`，续页 `/guides/<series>/<n>`；页间有可达的「上一页 / 下一页」，不设独立目录页。
- 栏目页与首页把同一 `series` 折叠为一张卡片，取第 1 页标题与头图，标注「共 N 页」。
