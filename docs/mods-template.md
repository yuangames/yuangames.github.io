# MOD 内容更新模板规范

状态：已确认，作为 `Collect mods` 定时任务、模组条目生成、页面渲染与质量验收的共同依据。

相关决策：[ADR-0006](adr/0006-mod-content-boundary.md) 记录 mod 下载信息例外；术语见 [GLOSSARY.md](../../GLOSSARY.md) 的**模组条目**与**下载信息**。

## 1. 适用范围

本规范适用于从综合源、懒人源与深度源采集的免费模组，包括新增采集与已有条目更新。

不纳入：磁力/BT 链、破解或激活绕过、捆绑游戏本体的整合包、付费内容或支付入口。**付费/赞助 mod 只记录作者页与说明文字**，不采集付费内容。

## 2. 收录与来源分层

三级来源按定位分层，每源都按「列表页 → 详情页 → 提取字段」处理：

| 层级 | 来源 | 定位 |
| --- | --- | --- |
| 综合查资源 | 3DM MOD 站 → 游侠网 → 游民星空（补充） | 主扫广度 |
| 推荐给懒人玩家 | 魔岛游戏 → 玩家动力 | 补候选 |
| 找深度/原创 | 踩蘑菇 → 骑砍中文站（垂直） → 爱发电（作者动态） | 精选/小众补充 |

规则：

- 每源维护一个候选窗口（默认最新/最热前 20 条，`COLLECTOR_MOD_WINDOW`）；3DM MOD 站另有逐游戏补候选，每款已收录游戏取前 5 条（`COLLECTOR_PER_GAME_WINDOW`），单轮详情抓取上限 80 条（`COLLECTOR_SCAN_LIMIT`）。
- mod 必须能关联到本站已收录的**游戏条目**，否则不进候选；名称精确匹配失败时用别名表与基础名（允许重制 / 年度等后缀）兜底。
- 骑砍中文站只收骑马与砍杀系列；踩蘑菇按热门/最新收全品类，但仍需关联已收录游戏。
- 爱发电只提取明确的 mod 发布/更新条目，纯聊天/预告跳过。
- `--limit` / `COLLECTOR_LIMIT` 控制**整轮**最多发布或更新的条数，默认 10，跨所有启用源累计；达到上限即停止后续源，剩余额度依次传给每个源。
- 源注册表 `tools/mod-collector/data/sources.json` 统一维护层级、入口 URL、窗口大小与 `enabled`。禁用源不参与整轮采集，适配器保留在 `src/channels/`，恢复时只需改回开关。

当前启用状态（2026-11-29 实测）：

| 层级 | 源 | 状态 |
| --- | --- | --- |
| 综合查资源 | 3DM MOD 站 / 游侠网 / 游民星空 | 启用 |
| 推荐给懒人玩家 | 魔岛游戏 | **禁用**：域名已改版为 ThinkAI 资讯站，旧列表/详情入口全部 307 跳首页，旧 API 主机不可达 |
| 推荐给懒人玩家 | 玩家动力 | 启用 |
| 找深度/原创 | 踩蘑菇 | **禁用**：公开页可抓，但附件需「影响力」或打赏解锁，无匿名免费直链；按 ADR-0006 不绕过验证、不采付费内容 |
| 找深度/原创 | 骑砍中文站 | 启用，但游戏库尚未收录骑马与砍杀系列，候选暂时无法关联 |
| 找深度/原创 | 爱发电 | 启用，按 `authors` 白名单扫描作者动态 |

## 3. 字段来源矩阵

| 字段 | 主来源 | 冲突或缺失规则 |
| --- | --- | --- |
| `title` | 来源详情页 | mod 名称，必填 |
| `game` | 来源页对应游戏 | 存游戏条目 slug 文本；缺失或无法关联则跳过 |
| `steamAppid` | 关联游戏条目 | 该游戏的 Steam appid；同游戏导航大纲用它按游戏聚合 |
| `modAuthor` | 来源详情页 | 必填；缺失即质量门不过，计入重试 |
| `sourceName` / `sourceUrl` | 来源站 | 必填，页面可见；跨源合并时保持主来源不变 |
| `sources` | 跨源合并 | 可选；同一 mod 的多个来源站 `{name, url}`，仅合并条目出现 |
| `downloadLinks` | 来源详情页 | 至少 1 条；只收免费入口 |
| `modVersion` | 来源详情页 | 可选，保留原始字符串 |
| `sourceUpdatedAt` | 来源详情页 | 可选，页面展示 |
| `descriptionParagraphs` | 来源详情页 | 中文源清洗后采用；当前未接入外文源 |
| `descriptionSourceUrl` | 来源详情页 | 必填，记录简介来源页，便于复核 |
| 封面、截图 | 来源详情页 | 封面必填，截图 0–4 张 |

## 4. 页面模板顺序

1. 封面头图。
2. mod 名称。
3. 所属游戏（链接到游戏条目）。
4. 作者与来源站名。
5. 下载信息（按类型分组：网盘 / 页面 / 赞助）。
6. 版本与更新时间。
7. 中文简介。
8. 来源 URL。

## 5. 字段规范

### 5.1 标题与归属

- `title`：mod 名称，保留来源站原始命名，不自行改写。
- `game`：所属**游戏条目**的 slug（如 `game-the-witcher-3-wild-hunt-remastered`），采集器校验其存在。
- `steamAppid`：关联游戏条目的 Steam appid，采集器从游戏条目写入，用于跨栏目同游戏导航。
- `modAuthor`：mod 作者/发布者名。

### 5.2 下载信息

`downloadLinks` 是数组，每项：

| 字段 | 要求 |
| --- | --- |
| `type` | `netdisk` / `page` / `afdian` 之一 |
| `label` | 展示名（如「百度网盘」「游侠下载页」） |
| `url` | 入口 URL |
| `code` | 提取码，仅网盘可有 |
| `size` | 文件大小/格式，可选 |
| `version` | 版本号，可选 |

规则：

- 至少 1 条；只收免费入口。
- 网盘只记录链接与提取码，不解析网盘页面、不绕过验证。
- 禁止写入磁力/BT 链、破解、激活或捆绑本体的整合包。
- 爱发电只记录作者页与说明，不放支付入口或付费内容。

### 5.3 简介

- 中文源：清洗后直接采用，保留段落结构，不逐字翻译。
- 当前接入源均为中文站，采集器只做上述清洗，尚无 LLM 翻译链路；后续若接入外文源，必须先补完整翻译，并在页面标注「自动翻译」与来源 URL。
- 仅清理广告、按钮与下载引导文字；命中违禁词（磁力 / BT / 破解 / 激活 / 付费）的段落整段丢弃，清洗后为空即质量门不过、跳过该 mod，不静默截断。

## 6. 图片规范

- `hero`（封面）必填，截图 0–4 张；不足 4 张按实际数量入库。
- 素材下载到仓库并转 WebP，落盘 `site/src/assets/mods/<slug>/`，不外链图床；最大宽度 1920px、单张压缩后不超过 500KB。
- 来源站的「封面」常是裁剪小 logo，故在封面与全部截图中挑最清晰的一张当头图；都低于宽度下限时跳过该 mod。
- 宽度下限：封面 1024px、截图 800px；低于下限的候选淘汰。
- 含可解出内容的第三方二维码的图片淘汰（见 [ADR-0007](adr/0007-no-third-party-qr-codes.md)）。
- 每张图片填写中文 alt 文本（采集器按游戏名与 mod 名自动生成）。
- 无可用封面或图片处理失败时**跳过该 mod**，不落盘半成品；截图失败只丢那张，其余顺序重排。
- 图床目录累计上限 200MB。

## 7. 去重、更新与失败处理

- 主键 =（`game` + 来源站 mod id）；跨源同一 mod 按「游戏 + 归一化 mod 名 + 归一化作者」匹配合并，名称与作者缺任一项都不合并。
- 合并时新来源追加到 `sources`，下载入口按 URL 去重、同 URL 保留较新版本；`sourceName` / `sourceUrl` 与首次发布日期保持主来源不变。
- 每轮把合并组写入人工复核清单 `tools/mod-collector/data/merge-review.json`（含匹配依据、归一化名称 / 作者、追加与被替换的来源及下载入口）。误匹配可执行 `node tools/mod-collector/src/index.js --rollback-merge <mergeId>` 回退：主条目只保留主来源、标记不再自动合并，下一轮原地刷新文章；合并档案保留供审计。
- 内容哈希变化时原地更新，URL 与首次发布日期不变；图片文件名变化不算内容变化。
- 已有条目缺字段或图片失败时保留旧内容并重试，不覆盖为空。
- 文章与图片原子发布；`state.json` 原子写入并与文章、图片同批提交。
- 连续三次失败后转入放弃清单并记录原因。

## 8. 模板骨架

```yaml
title: "<mod 名称>"
deck: "<中文导语>"
desk: 'mods'
kicker: '模组条目'
byline: ['yuangames-mods']
date: '<首次发布日期>'
hero: '../../assets/mods/<slug>/cover.webp'
heroAlt: "<中文封面 alt>"
heroCredit: "封面来源：<来源站>"
heroFocus: 'center'
format: 'brief'
featured: false
game: game-<slug>
modAuthor: "<作者>"
sourceName: "<主来源站>"
sourceUrl: "<主来源详情页 URL>"
sources: [{ name: "<来源站>", url: "https://…" }]  # 仅跨源合并条目
modVersion: "<版本>"
sourceUpdatedAt: "<更新时间>"
downloadLinks:
  - { type: "netdisk", label: "百度网盘", url: "https://…", code: "abcd", size: "1.2GB", version: "v1.3" }
  - { type: "page", label: "游侠下载页", url: "https://…" }
  - { type: "afdian", label: "作者主页", url: "https://afdian.com/a/…" }
descriptionParagraphs: ["<中文简介段落>"]
descriptionSourceUrl: "<来源详情页 URL>"
images:
  screenshots: ["../../assets/mods/<slug>/shot-1.webp"]
  screenshotAlts: ["<中文截图 alt>"]
```

`sources` 只在这条 mod 被跨源合并时出现；`sourceName` / `sourceUrl` 始终表示主来源。

## 9. 验收清单

- [ ] mod 为免费改动，关联到已收录的**游戏条目**。
- [ ] `title` / `game` / `modAuthor` / `sourceName` / `sourceUrl` / `downloadLinks` 齐全。
- [ ] `downloadLinks` 至少 1 条，类型正确，无磁力/BT/破解/激活/捆绑本体/付费内容。
- [ ] 简介非空且来自中文源清洗，`descriptionSourceUrl` 记录来源页；当前无外文源，接入后需补自动翻译标注。
- [ ] 封面 1 张、截图 0–4 张均为本地 WebP，alt 齐全。
- [ ] 页面顺序符合第 4 节。
- [ ] 去重合并正确，重复运行不重复发布；合并组写入 `data/merge-review.json`，误匹配可 `--rollback-merge` 回退。
- [ ] 禁用源不参与采集，恢复条件与适配器保留情况明确。
- [ ] 新增、更新与失败重试均有测试覆盖。
- [ ] `pnpm check && pnpm build` 通过。
