# 攻略采集定时任务 · 规格与实施草案

状态：设计已定稿（18 项决策全部确认），待审批后进入编码。

## 目标

新增一条与游戏库平行的定时采集链路：从游民星空、3DMGAME、游侠网 & 17173、电玩巴士、TapTap 社区采集主流 3A 的全流程通关图文攻略，按「一个游戏 = 一个多页系列」发布到本站「攻略」栏目（`/guides`），日更维持、冷启动期加速补库。

## 决策记录（访谈定稿）

| # | 决策 |
| --- | --- |
| Q1 | 采集方式：搬运源站全文，正文不改写，仅 HTML→Markdown 清洗；LLM 只生成元数据 |
| Q2 | 选品：`picks.json` 选品池，权重 = 媒体评分 × 热度 × 是否已入库游戏库 |
| Q3 | 频率：补库期每日 3 篇，系列库存 < 30 时回落至每日 1 篇 |
| Q4 | 载体：新建独立 `tools/guide-collector/` 与 `collect-guides.yml`，复用游戏库管线骨架 |
| Q5 | 风险：已在知悉著作权风险下选择该路线，见 [ADR-0003](../../docs/adr/0003-guide-content-sourcing.md) |
| Q6 | 来源：文末固定一行灰色小字「资料来源」，字号最小、不影响阅读 |
| Q7/Q10 | 形态：统一模板，一个游戏一个多页系列；分页沿用源站原始分页 |
| Q11 | 规范：新增《攻略内容规范》并沉淀模板，后续自动遵循 |
| Q12 | 质量门：硬指标见下；`--force` 可绕过全部门槛发布指定游戏 |
| Q13 | 关联：复用 GameMeta 字段与游戏库互链；LLM 只做元数据与清洗 |
| Q14 | 切分：优先沿用源站原始页码；源站为单页长文时按 h2 切页 |
| Q15 | URL：`/guides/<series>` 第 1 页，`/guides/<series>/<n>` 续页；页间「上一页/下一页」；不设独立目录页 |
| Q16 | schema：新增可选字段 `series`、`page`，向后兼容 |
| Q17 | 展示：栏目页与首页按 series 折叠为一张卡片，标注「共 N 页」 |
| Q18 | 触发：UTC 17:03（北京次日 01:03），`force_slug` 支持多个 |

## 目录结构（新增）

```
tools/guide-collector/
├── package.json            # 独立依赖：cheerio + sharp
├── src/
│   ├── index.js            # 入口：dry-run / --force / 正常
│   ├── config.js           # 环境变量与路径
│   ├── source.js           # 渠道列表页与详情页抓取、多页发现
│   ├── split.js            # 源页映射或 h2 切页
│   ├── clean.js            # HTML→Markdown 清洗、去站名/去水印文本
│   ├── images.js           # Steam 官方图下载与压缩
│   ├── llm.js              # deck/tags/heroAlt/分节标题规范化
│   ├── article.js          # frontmatter + 正文组装（含资料来源行）
│   └── state.js            # 幂等与队列
├── data/
│   └── picks.json          # 选品池（人工维护种子 + 游戏库回填）
└── state.json              # 随仓库提交
.scratch/guide-collector/spec.md
docs/guides-template.md     # 攻略内容规范（模板 + 质量门）
```

站点源码改动仅限三处：`src/content.config.ts`（+`series`/`page`/`sourceLine`）、`src/lib/content.ts`（系列聚合与导航查询）、`src/pages/[desk]/[slug]/[page].astro`（新增）及对 `[slug].astro` 的小幅调整。

## 数据模型

### picks.json（选品池）

```json
[{
  "title": "艾尔登法环",
  "series": "elden-ring",
  "steamAppid": 1245620,
  "gameSlug": "game-elden-ring",
  "priority": 95,
  "status": "pending"
}]
```

`status` 取值 `pending | published | skipped`；`series` 同时是路由段与文件名前缀。

### state.json（幂等）

```json
{
  "version": 1,
  "series": {
    "elden-ring": {
      "sourceUrl": "https://…",
      "contentHash": "sha256…",
      "pages": 6,
      "publishedAt": "2026-12-01",
      "forced": false,
      "skippedReason": null
    }
  }
}
```

去重键：`sourceUrl` 归一化 + `series` 双重判定；文件名占用同样参与去重。

### frontmatter 增量

```yaml
series: 'elden-ring'        # 系列标识；缺省即单页文章
page: 1                     # 页码，从 1 起
sourceLine: '资料来源：游民星空'   # 文末灰色小字，纯文本、无链接
```

其余字段复用现有 schema（`desk: guides`、`byline: ['yuangames-games']`，游戏信息字段与 `games` 条目一致）。`heroCredit` 填中性文案，如「实机画面 · 本站整理」。

## 采集流水线

选品（picks.json 取优先级最高且 `pending`）→ 抓系列列表与分页结构 → 逐页抓取 → 切分/映射 → 清洗（保留原文句子，去站名、去外链、去水印）→ 取 Steam 官方图（封面 1 + 正文截图，压缩入库 `assets/guides/`）→ LLM 生成 deck/tags/heroAlt → 组装各页 Markdown → 质量门校验 → 写文件 + 更新 state.json → `pnpm build` 验证 → 提交推送（PAT 触发部署）。

任一页失败只跳过该系列并记录原因，不影响整轮。

## 质量门（硬指标，命中任一则跳过并记录）

- 全系列正文合计 ≥ 3000 字，且单页 ≥ 400 字（否则并入相邻页）；
- 全系列 h2 分节 ≥ 5（源站分页优先时按源页计数）；
- 全系列配图 ≥ 8 张，且第 1 页必有封面；
- 正文无残留第三方站名、外链、水印文本；
- frontmatter 逐字段通过 schema 校验（由 `pnpm build` 兜底）；
- `--force <series>` 命中时绕过以上全部门槛，仅在 state.json 标记 `forced: true`。

## 分批实施计划

| 批次 | 内容 | 交付物 |
| --- | --- | --- |
| 1 | 站点侧：schema 加 `series`/`page`/`sourceLine`；系列聚合、卡片折叠、页间导航、文末来源行样式 | 构建通过，单页文章行为不变 |
| 2 | 采集器：目录、picks/state、抓取与切分、清洗、官方图、LLM 元数据、文章组装 | `node src/index.js --dry-run` 可演算 |
| 3 | 自动化：`collect-guides.yml`、阈值回落、`--force`/`--dry-run`、build 验证、PAT 推送 | Actions 手动触发跑通 |
| 4 | 首篇联调与规范落档：`docs/guides-template.md`、README 增补、首篇正式发布 | `/guides` 出现首个多页系列 |

## 验收标准

- `pnpm check && pnpm build` 通过，现有单页文章渲染无任何变化；
- 手动触发产出至少一个多页系列，重复运行不重复发布；
- 栏目页该系列只显示一张卡片并标注页数；
- 页间导航可达全部页面，文末出现灰色小字来源行；
- `--force` 可越过质量门发布指定游戏，且提交信息含 `forced` 标注。

## 假设与待确认

1. **来源行不含可点击链接**（纯文本仅站名）：与你的原始要求「去掉来源链接、不导流」一致。若你要保留可点击原文链接，请指出，我改为添加 `rel="nofollow"` 的外链。
2. 选品池初始种子由我拟 40 款经典/高热度 3A（含《艾尔登法环》《博德之门 3》《黑神话：悟空》等），你可直接增删。
3. `force_slug` 走 `workflow_dispatch` 输入；如需 CLI 也可用 `--force <series>`，两者共用同一开关。
