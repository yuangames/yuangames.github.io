# MOD 采集定时任务 · 规格与实施草案

状态：设计已定稿（19 项决策全部确认），待审批后进入编码。

## 目标

新增一条与游戏库、攻略平行的定时采集链路：从综合源、懒人源与深度源采集免费 mod 的信息与获取入口，按「一个 mod = 一篇模组条目」发布到本站「MOD」栏目（`/mods`），日更维持。

## 决策记录（访谈定稿）

| # | 决策 |
| --- | --- |
| Q1 | 内容边界：免费开放 mod 的来源与下载信息可采集展示，作为 [ADR-0006](../../docs/adr/0006-mod-content-boundary.md) 的明示例外 |
| Q2 | 载体：**模组条目** = `mods` 栏目下的一篇 Article，含所属游戏、作者、来源与下载信息 |
| Q3 | 架构：新建独立 `tools/mod-collector/` 与 `collect-mods.yml`，与 game-collector 平行 |
| Q4 | 来源：三级分层——综合查资源 / 懒人推荐 / 深度原创，各源独立策略 |
| Q5 | 下载白名单：来源页 URL、网盘+提取码、大小/格式、版本、爱发电页；禁磁力/BT、破解/激活、捆绑本体、付费内容 |
| Q6 | 去重：主键 = 游戏 + 来源站 mod id；跨源按「游戏 + mod 名 + 作者」合并，多来源并存 |
| Q7 | 范围：每源候选窗口，mod 必须关联已收录游戏条目；每轮上限 10 |
| Q8 | 频率：每日一次，UTC 18:17，默认上限 10，可环境变量覆盖 |
| Q9 | 爱发电：只提取明确的 mod 发布/更新条目，纯动态跳过 |
| Q10 | 垂直站：骑砍中文站只收骑砍系列；踩蘑菇全品类但需关联已收录游戏 |
| Q11 | schema：新增 `game`（文本 slug）、`modAuthor`、`downloadLinks`（带 `type`）等字段 |
| Q12 | 合规：新增 ADR-0006，不修订 ADR-0001 |
| Q13 | 文案：更新 `desks.json` 的 mods blurb |
| Q14 | 图片：封面必填、截图 0–4，素材入库 `assets/mods/`，无图跳过，预算 200MB |
| Q15 | 简介：中文源直接采用，外文源 LLM 翻译并标注来源 |
| Q16 | 落地：独立 package + `collect-mods.yml`，复用 LLM/PAT/重试/build 验证模式 |
| Q17 | 分期：先做综合源端到端，再扩展懒人源与深度源 |
| Q18 | 范围控制：本轮不做游戏条目页的反向 mod 列表 |
| Q19 | 交付：GLOSSARY 术语、ADR-0006、`docs/mods-template.md`、README、`.scratch` 工单 |

## 目录结构（新增）

```
tools/mod-collector/
├── package.json            # 独立依赖：cheerio + sharp
├── src/
│   ├── index.js            # 入口：dry-run / --limit / 正常
│   ├── config.js           # 环境变量与路径
│   ├── channels/           # 每源适配器（列表页 + 详情页）
│   ├── source.js           # 候选窗口编排与调度
│   ├── download.js         # 下载信息提取与白名单过滤
│   ├── description.js      # 中文清洗 / 外文翻译
│   ├── images.js           # 封面与截图下载压缩
│   ├── article.js          # frontmatter 组装与写盘
│   ├── state.js            # 幂等、去重与队列
│   └── quality.js          # 质量门
├── scripts/
│   └── commit-collection.sh
├── data/
│   └── sources.json        # 源注册表（层级、入口 URL、窗口大小）
└── state.json
```

站点源码改动：`site/src/content.config.ts`（mod 字段）、`site/src/content/desks.json`（mods blurb）、mod 条目模板组件（如需）。

## 数据模型

### frontmatter 增量

```yaml
game: game-<slug>                  # 所属游戏条目 slug，采集器校验存在
modAuthor: "<作者>"
modVersion: "<版本>"
sourceName: "<来源站>"
sourceUrl: "<来源详情页 URL>"
sourceUpdatedAt: "<更新时间>"
downloadLinks:
  - { type: "netdisk", label: "百度网盘", url: "https://…", code: "abcd", size: "1.2GB", version: "v1.3" }
  - { type: "page", label: "游侠下载页", url: "https://…" }
  - { type: "afdian", label: "作者主页", url: "https://afdian.com/…" }
descriptionParagraphs: ["<中文简介段落>"]
descriptionSourceUrl: "<来源详情页 URL>"
images:
  screenshots: ["<shot-1.webp>"]
  screenshotAlts: ["<中文截图 alt>"]
```

其余复用现有 schema（`desk: mods`、`byline`、`hero`/`heroAlt`/`heroCredit`）。

### state.json（幂等）

```json
{
  "version": 1,
  "mods": {
    "<game>|<sourceId>": {
      "slug": "mod-<game>-<name>",
      "sources": [{ "name": "3dmgame", "url": "https://…" }],
      "hash": "sha256…",
      "publishedAt": "2026-12-01",
      "retries": 0,
      "abandonedReason": null
    }
  }
}
```

去重键：`game + 来源站 mod id`；跨源合并时把新来源追加到 `sources`。

## 采集流水线

候选窗口（按层级扫列表页）→ 过滤未关联游戏 → 抓详情页 → 提取字段与下载信息（白名单过滤）→ 图片下载压缩入库 → 简介清洗/翻译 → 去重合并 → 质量门 → 组装 Markdown 原子写盘 + 原子写 state.json → `pnpm check && pnpm build` 验证 → PAT 推送。

任一源或任一条失败只记录并跳过，不影响整轮。连续 3 次失败转放弃清单。

## 质量门（命中任一则跳过并记录）

- 必填字段齐全：`title` / `game` / `modAuthor` / `sourceName` / `sourceUrl` / `downloadLinks`。
- `game` 指向的游戏条目存在。
- `downloadLinks` 至少 1 条，且不含磁力/BT/破解/激活/捆绑本体/付费入口。
- 封面存在且为本地 WebP；截图 0–4 张。
- 简介非空，且标注来源（翻译时标注自动翻译）。
- frontmatter 逐字段通过 schema 校验（由 `pnpm build` 兜底）。

## 实施计划（分批）

| 批次 | 内容 | 交付物 |
| --- | --- | --- |
| 1 | 站点侧：schema 加 mod 字段、mods blurb、mod 条目模板 | 构建通过，现有页面无变化 |
| 2 | 采集器骨架：目录、config、state、dry-run、质量门 | `node src/index.js --dry-run` 可演算 |
| 3 | 综合源：3DM MOD 站 → 游侠 → 游民（补充），字段/下载信息/图片/简介 | 端到端产出候选报告 |
| 4 | 去重合并与增量更新 | 重复运行不重复发布 |
| 5 | 自动化：`collect-mods.yml`、cron、dry-run、build 验证、PAT 推送 | Actions 手动触发跑通 |
| 6 | 首篇联调与规范落档：`docs/mods-template.md`、GLOSSARY、README | `/mods` 出现首批条目 |
| 7 | 扩展源：魔岛/玩家动力 → 踩蘑菇/骑砍中文站/爱发电 | 源注册表逐项接入 |

## 验收标准

- `pnpm check && pnpm build` 通过，现有栏目渲染无变化。
- 手动触发产出至少一条 mod 条目，重复运行不重复发布。
- 下载信息分组展示，无违禁入口。
- 跨源同一 mod 合并为一条，多来源并存。
- 无图 mod 被跳过，不落盘半成品。
- 新增、更新、失败重试均有测试覆盖。

## 假设与待确认

1. 综合源列表页与详情页的选择器由实现时实地探测，可能需按源分别适配。
2. 爱发电可能需要登录或反爬，若不可稳定抓取则降级为「仅作者页链接」或延后。
3. 源站若只能给出磁力/破解入口，则该 mod 不收录（ADR-0006）。
