# 游戏源生（YuanGames）

游戏资料与实用信息站，基于 [Astro](https://astro.build) 与 [Halftone](https://github.com/ondelva/astro-theme-halftone)（MIT）主题构建，部署到 <https://yuangames.github.io>。

## 结构

站点源码位于 `site/`，与仓库根的 agent 文档分离：

```
.
├── site/            # Astro 站点源码
│   ├── src/
│   │   ├── config.ts     # 站点身份、栏目导航、SEO（唯一配置入口）
│   │   ├── content/      # desks.json / authors.json / articles/*.md
│   │   ├── i18n/         # 界面文案字典（en、ko、zh-CN）
│   │   └── pages/        # 首页、栏目页、文章页、colophon、404
│   ├── astro.config.mjs
│   └── lighthouserc.cjs
├── tools/game-collector/  # 游戏库定时采集器（独立依赖与锁文件）
├── tools/guide-collector/ # 攻略定时采集器（独立依赖与锁文件，随工单 02 落地）
├── tools/mod-collector/   # MOD 定时采集器（独立依赖与锁文件，随工单 01–09 落地）
├── tools/trainer-collector/ # 修改器定时采集器（独立依赖与锁文件）
├── .github/workflows/
│   ├── deploy.yml          # 构建并部署到 GitHub Pages
│   ├── collect.yml         # 每日采集游戏条目并提交
│   ├── collect-guides.yml  # 每日采集攻略系列并提交（随工单 05 落地）
│   ├── collect-mods.yml    # 每日采集模组条目并提交（随工单 07 落地）
│   └── collect-modifiers.yml # 每日采集修改器条目并提交
└── docs/                 # agent 约定与 ADR
```

## 内容模型

三个集合，栏目（desk）是站点主轴：

| 集合 | 位置 | 说明 |
| --- | --- | --- |
| `desks` | `src/content/desks.json` | `id` 即路由段，现有 `games` / `guides` / `mods` / `trainers` / `news` / `reviews` / `esports` |
| `articles` | `src/content/articles/*.md` | 文件名即 slug，路由为 `/<desk>/<slug>` |
| `authors` | `src/content/authors.json` | 署名条目 |

文章 frontmatter 必填项：`title`、`deck`、`desk`、`byline`、`date`、`hero`、`heroAlt`、`heroCredit`；`format` 取 `report` / `brief` / `photoessay`。

### 新栏目的可见性规则

`desks.json` 里存在不等于导航一定出现：

- **导航入口**只来自 `src/config.ts` 的 `nav.header`，它是手写列表，不随 `desks.json` 自动展开。新增栏目必须同步加一行，否则页面可达但无法从导航进入。
- **空栏目首页会跳过**：栏目下没有文章时，该栏目块不出现在首页（`index.astro` 对无稿件的 desk 直接 `continue`）。因此**栏目注册为可见后，采集才需要开始**。

当前导航与采集状态：

| 栏目 | id | 在 `nav.header` | 采集 |
| --- | --- | --- | --- |
| 首页 | `/` | 是 | — |
| 游戏库 | `games` | 是 | 可开始 |
| 攻略 | `guides` | 是 | 已就绪，由 guide-collector 供给 |
| MOD | `mods` | 是 | 已就绪，由 mod-collector 供给 |
| 修改器 | `trainers` | 是 | 已就绪，由 trainer-collector 供给 |
| 关于 | `/colophon` | 是 | — |
| 新闻 | `news` | 否（仅 `footer`） | 待注册 |
| 评测 | `reviews` | 否（仅 `footer`） | 待注册 |
| 电竞 | `esports` | 否（仅 `footer`） | 待注册 |

> 换言之：`games` / `guides` / `mods` 已就绪，`news` / `reviews` / `esports` 需先在 `nav.header` 增加条目才会出现在导航中。

### 当前内容状态

示例与旧演示稿件已清空。**游戏库由 `tools/game-collector` 每日自动填充**，从零开始累积；**攻略由 `tools/guide-collector` 按多页系列供给**；**MOD 由 `tools/mod-collector` 供给，首批 21 条 3DM MOD 站条目已在库**（`/mods` 可见），工单与规格见 [`.scratch/mod-collector/spec.md`](.scratch/mod-collector/spec.md)；其它栏目需手动维护。

站点在**零文章**状态下可正常构建与部署：`/colophon` 的「开站于」字段会自动省略，各栏目页存在但列表为空。因此采集器尚未产出首批条目时，线上站点依然可用、部署不会失败。

## 本地开发

需要 Node.js 22.12+ 与 pnpm（`package.json` 的 `packageManager` 锁定版本）。

```bash
cd site
pnpm install
pnpm dev        # http://localhost:4321，/styleguide 仅在开发环境可用
```

校验命令：

```bash
pnpm check          # 类型检查
pnpm lint           # ESLint
pnpm check:contrast # WCAG AA 配色检查
pnpm build          # 产物在 dist/
```

构建前设置 `SITE_URL=https://yuangames.github.io`，canonical、sitemap 与分享卡片均按该地址生成绝对 URL。

## 文章填充

两条路径写入同一套文件、受同一套 schema 约束：**定时采集**用于持续供给，**手动放置**用于补录与例外。二者都只需面对 `site/src/content/articles/` 与 `src/assets/`。

### 方式一：定时任务自动采集（游戏库）

采集器独立于站点源码，位于 `tools/game-collector/`，自带依赖与锁文件。详见该目录的 [README](tools/game-collector/README.md)。

```bash
cd tools/game-collector
pnpm install
pnpm collect                 # 正式运行，写入文章与图片并更新 state.json
pnpm collect -- --dry-run    # 只演算，不落盘
```

GitHub Actions 每日自动执行一次（`.github/workflows/collect.yml`，UTC 16:17 / 北京次日 00:17），也支持手动触发与 dry-run。每轮扫描来源站 TOP 250 与配置窗口内的全部列表页（默认 8 页，可用仓库变量 `COLLECTOR_LIST_PAGES` 调整），默认最多**发布或更新 10 篇**；限额不缩小扫描范围，但未发布候选的深度解析只按剩余额度进行。流水线为：

```
TOP 250 + 配置窗口扫描 → appid 去重 / 重试优先 → 正式发售 PC 与候选分类 → Steam 元数据
→ .game_desc 完整翻译 → 六图本地 WebP → 质量门 → 原子发布文章与图片
→ 原子写入 state.json → pnpm build 验证 → PAT 推送 → Pages 部署
```

关键约定：

- **只写游戏库**：生成稿件的 `desk` 固定为 `games`，图片落在 `src/assets/games/`。
- **候选与 3A 分开**：TOP 250、任一下载规格 ≥8GB 或命中白名单/人工确认的记录进入候选；候选通过质量门即可发布，分类为“3A 候选”。只有白名单或人工确认才显示正式“3A”。
- **收录资格**：仅正式发售 PC 游戏；未发售、抢先体验、非官方模拟器或移植内容排除，免费游戏不因价格额外排除。
- **字段质量门**：Steam 好评率与评价数量硬必填；Metacritic 可为空并显示“暂无”。资料、`.game_desc` 完整译文、语言、最低/推荐配置和六图缺一即待审。
- **内容边界**：仅翻译详情页 `.game_desc`；不采集、翻译或发布下载、种子、磁力、网盘、破解、激活绕过、DRM 绕过步骤及其他来源站正文。见 [ADR-0001](docs/adr/0001-collection-content-boundary.md) 与 [ADR-0004](docs/adr/0004-game-description-translation.md)。
- **六图本地化**：封面 1、截图 4、Logo 1，共 6 张本地 WebP 与中文 alt；byrutgame 优先、Steam 官方素材兜底。见 [ADR-0005](docs/adr/0005-game-image-source-priority.md)。
- **幂等与原子写入**：`tools/game-collector/state.json` 以 appid 为主键、sourceId 为别名，记录 slug、资料哈希、首次发布时间与内容更新时间。文章与六图作为同一版本原子发布，失败恢复旧内容；`state.json` 经临时文件原子替换，并与文章、图片同批提交。重复运行不重复发帖，资料变化只原地更新，URL 与首次发布日期不变。
- **先验证再推送**：工作流在提交前跑 `pnpm build`；构建失败或 PAT 推送失败都必须显式失败。`COLLECTOR_PUSH_TOKEN` 为空时不得回退 `GITHUB_TOKEN` 后假报成功，因为该令牌的推送不会触发 Pages 部署。Secret 清单见 [SECRETS.md](tools/game-collector/SECRETS.md)。
- **容错边界**：单款缺字段、翻译或图片失败只保留旧内容、记录待重试，连续三次后转入放弃清单；这类单款失败不阻断整轮，但构建与推送失败必须终止工作流。

可用环境变量：`COLLECTOR_SOURCE_BASE`、`COLLECTOR_LIST_PAGES`、`COLLECTOR_LIMIT`，以及 LLM 三项 `COLLECTOR_LLM_BASE_URL` / `COLLECTOR_LLM_API_KEY` / `COLLECTOR_LLM_MODEL` 和可选 `COLLECTOR_TRANSLATOR_URL`。简介翻译所需 LLM 三项缺失时相关条目待审，不使用模板正文替代。

> 新闻 / 评测 / 电竞目前没有采集器，按下方方式二手动维护；MOD 与修改器的采集见下节。

### 方式一（续）：定时任务自动采集（攻略）

采集器位于 `tools/guide-collector/`，产出的是「一个游戏 = 一个多页系列」，而非单篇资讯：正文搬运源站图文并保留原文句子，仅做 HTML→Markdown 清洗；配图统一改用 Steam 官方素材，不使用源站图；文末固定一行灰色小字标注来源站名，不含链接。与游戏库采集的差异在于：游戏库每篇遵循 TOP 250 / 8GB 候选、正式 3A 单独确认、`.game_desc` 翻译和本地六图规则；攻略是多篇拼接成一个系列，走质量门阈值与 `--force` 旁路。模板、字段口径与质量门阈值以 [docs/guides-template.md](docs/guides-template.md) 为唯一来源，内容来源口径见 [ADR-0003](docs/adr/0003-guide-content-sourcing.md)。

```bash
cd tools/guide-collector
pnpm install
pnpm collect                 # 正式运行，写入多页稿件与图片并更新 state.json
pnpm collect -- --dry-run    # 只演算，不落盘
```

GitHub Actions 每日自动执行一次（`.github/workflows/collect-guides.yml`，UTC 17:03 / 北京次日 01:03，错开游戏库的 16:17），也支持手动触发与 dry-run。

节奏回落由 workflow 决定、不靠脚本自判：`collect-guides.yml` 的 `Plan cadence` 步骤先统计 `state.json` 里已有 `publishedAt` 的系列数，**库存 < 30（补库期）**用 `GUIDES_LIMIT=3`（每日 3 篇），**库存 ≥ 30（维持期）**在采集命令追加 `--limit 1`（每日 1 篇）。可用环境变量：`GUIDES_LIMIT`（默认上限 3）、`COLLECTOR_LIMIT` 与 `COLLECTOR_BACKLOG_THRESHOLD`，以及复用的 LLM 三项 `COLLECTOR_LLM_BASE_URL` / `_API_KEY` / `_MODEL`。

> 质量门硬指标：全系列合计 ≥3000 字且单页 ≥400 字（过短分页章节先并入相邻页，合并后仍不足才拒发）、h2 分节 ≥5、配图 ≥8 张且第 1 页必有封面、正文无残留站名/外链/水印、frontmatter 通过 schema。命中任一项即跳过该系列；`--force <series>` 可绕过全部门槛与幂等去重发布指定游戏，官方素材不可用时以占位图降级发布，并在提交信息中标注 forced。采集器本体随工单 02–04 落地，命令路径以上述为准。

> 种子必须带 `channel`/`sourceUrl` 才能采集。未配置的种子会被忽略；若本轮没有可采集种子，采集器与工作流会失败而不是静默成功。当前已配置来源：博德之门 3、赛博朋克 2077。

### 方式一（续）：定时任务自动采集（MOD）

MOD 采集器独立于站点源码，位于 `tools/mod-collector/`，自带依赖与锁文件。产出是「一个 mod = 一篇模组条目」：`desk` 固定为 `mods`，图片落 `site/src/assets/mods/<slug>/`，文章由 `ModMeta.astro` 渲染所属游戏、作者、下载信息分组、版本与简介。字段、下载信息白名单、跨源合并与质量门以 [docs/mods-template.md](docs/mods-template.md) 为唯一来源，内容边界见 [ADR-0006](docs/adr/0006-mod-content-boundary.md)，实施工单见 [`.scratch/mod-collector/spec.md`](.scratch/mod-collector/spec.md)。

```bash
cd tools/mod-collector
pnpm install
pnpm collect                 # 正式运行，写入文章与图片并更新 state.json
pnpm collect -- --dry-run    # 只演算，不落盘
# 也可从仓库根调用：
pnpm --dir tools/mod-collector collect -- --source 3dmgame --limit 5
pnpm --dir tools/mod-collector check          # 采集器测试（node --test）
```

GitHub Actions 每日自动执行一次（`.github/workflows/collect-mods.yml`，UTC 18:17 / 北京次日 02:17，错开游戏库 16:17 与攻略 17:03），也支持手动触发（`dry_run` 布尔与可选 `limit`）。流水线为：

```
三级源候选扫描（列表窗口 + 3DM 逐游戏补候选）→ 关联已收录游戏 → 详情字段提取
→ 下载信息白名单过滤 → 简介清洗 → 图片入库 → 质量门 → 原子发布文章与图片
→ 原子写入 state.json → pnpm check && pnpm build 验证 → PAT 推送 → Pages 部署
```

关键约定：

- **只写 MOD 栏目**：`desk` 固定 `mods`，`byline` 固定 `['yuangames-mods']`；`state.json` 主键为 `game + 来源站 mod id`，重复运行不重复发布。
- **三级源分层与当前状态**：

  | 层级 | 源 | 状态 |
  | --- | --- | --- |
  | 综合查资源 | 3DM MOD 站 / 游侠网 / 游民星空 | 启用 |
  | 推荐给懒人玩家 | 魔岛游戏 | 禁用：域名已改版为 ThinkAI 资讯站，旧入口全部 307 跳首页，旧 API 不可达；适配器保留待恢复 |
  | 推荐给懒人玩家 | 玩家动力 | 启用 |
  | 找深度/原创 | 踩蘑菇 | 禁用：附件需「影响力」或打赏解锁，无匿名免费直链；按 ADR-0006 不绕过验证、不采付费内容 |
  | 找深度/原创 | 骑砍中文站 | 启用，但游戏库尚未收录骑马与砍杀系列，候选暂时无法关联 |
  | 找深度/原创 | 爱发电 | 启用，按作者白名单扫描公开动态 |

- **下载信息白名单**：只收 `netdisk`（网盘 + 提取码）、`page`（来源 / 本地下载页）与 `afdian`（作者页）；磁力/BT、破解/激活、捆绑本体、付费内容与支付入口一律丢弃。网盘只记链接与提取码，不解析网盘页面、不绕过验证。
- **跨源合并**：同一 mod 按「游戏 + 归一化名称 + 归一化作者」合并为一条，`sources` 与 `downloadLinks` 并存，主来源与首次发布日期不变；每轮输出人工复核清单 `data/merge-review.json`，误匹配可用 `node tools/mod-collector/src/index.js --rollback-merge <mergeId>` 回退。
- **幂等与原子写入**：内容哈希变化才原地更新；图片先暂存、文章写入成功后提交，失败回滚旧图与旧文；`state.json` 临时文件原子替换，与文章、图片同批提交。
- **先验证再推送**：非 dry-run 先跑 `pnpm check && pnpm build`，再由 `scripts/commit-collection.sh` 校验 PAT 格式（`ghp_` / `github_pat_`）、定点 `git add` 并推 `main`。`COLLECTOR_PUSH_TOKEN` 缺失或非法时显式失败，不回退 `GITHUB_TOKEN`——后者的推送不会触发 Pages 部署。并发组 `mod-collector`，`cancel-in-progress: false`。
- **容错边界**：单条缺字段或图片失败只保留旧内容并重试，连续三次转放弃清单；单个源失败只记录并跳过，不阻断其他源，全部源失败才判整轮失败。
- **图片预算**：封面必填，截图 0–4 张，最大宽度 1920px、单张 ≤500KB，图床累计上限 200MB；无封面即跳过该 mod。

### 方式一（续）：定时任务自动采集（修改器）

修改器采集器位于 `tools/trainer-collector/`，从 flingtrainer.com 采集修改器，写入 `desk: trainers`，路由 `/trainers/<slug>`。内容边界见 [ADR-0007](docs/adr/0007-trainer-content-boundary.md)，模板见 [docs/trainers-template.md](docs/trainers-template.md)。

GitHub Actions 每日自动执行一次（`.github/workflows/collect-modifiers.yml`，UTC 19:23 / 北京次日 03:23），支持手动触发与 dry-run。每轮最多发布 10 条；按发布日期从旧到新补库，发满后追新。`game` 字段是游戏名文本，不强制匹配站内游戏条目。

可用环境变量：`COLLECTOR_LIMIT`（整轮发布/更新总量上限，默认 10，跨全部启用源累计，达到即停止后续源）、`COLLECTOR_MOD_WINDOW`（每源候选窗口，默认 20）、`COLLECTOR_PER_GAME_WINDOW`（3DM 逐游戏候选数，默认 5）、`COLLECTOR_SCAN_LIMIT`（单轮详情抓取上限，默认 80）、`COLLECTOR_FETCH_TIMEOUT_MS` / `_RETRIES` / `_INTERVAL_MS`，以及各源 base 覆盖（`COLLECTOR_SOURCE_BASE`、`COLLECTOR_ASSETS_BASE`、`COLLECTOR_ALI213_BASE`、`COLLECTOR_GAMERSKY_BASE` / `_JSONP_BASE`、`COLLECTOR_PLAYERPOWER_*`、`COLLECTOR_MOUNTBLADE_*`、`COLLECTOR_AFDIAN_*`；魔岛 `COLLECTOR_XMODO_BASE` 与踩蘑菇 `COLLECTOR_CAIMOGU_BASE` 仅在源恢复后有用）。工作流另传 LLM 三项 `COLLECTOR_LLM_BASE_URL` / `_API_KEY` / `_MODEL`，预留给后续外文源翻译；当前启用源均为中文站，采集器只做中文简介清洗。

### 方式二：手动放置

```bash
# 1) 放图
cp cover.avif site/src/assets/news/

# 2) 新建稿件（见下方模板）
$EDITOR site/src/content/articles/<slug>.md

# 3) 校验
cd site && pnpm check && pnpm build

# 4) 提交推送
git add site/src/content/articles site/src/assets
git commit -m "news: 新增 <标题>"
git push
```

### 稿件模板

```markdown
---
title: '标题'
deck: '导语，两到三句，会用在首页封面行与栏目列表。'
standfirst: '副标题下的引段；缺省时回退为 deck。'
desk: 'news'                 # 必须是 desks.json 中已有的 id
kicker: '标签框文字'          # 缺省取栏目名
byline: ['yuangames-editor'] # 必须存在于 authors.json
date: 2026-11-28             # YYYY-MM-DD
hero: '../../assets/news/cover.avif'
heroAlt: '图片描述，必填'
heroCaption: '图说'
heroCredit: '来源与授权'      # 必填
heroFocus: 'center'          # left | center | right
format: 'report'             # report | brief | photoessay
featured: true               # 首页封面候选
tags: ['键词1', '键词2']
rail:
  - kind: 'stat'
    value: '数字'
    label: '说明'
    source: '来源'
---

正文……
```

### 基础字段（所有栏目通用）

| 字段 | 必填 | 规范 |
| --- | --- | --- |
| `title` | 是 | 中文标题，不加书名号 |
| `deck` | 是 | 2–3 句，用于卡片与封面行 |
| `desk` | 是 | 取自 `desks.json` 的 `id`，拼错会导致构建失败 |
| `byline` | 是 | 非空数组，元素取自 `authors.json` 的 `id` |
| `date` | 是 | `YYYY-MM-DD`，全站排序依据 |
| `hero` / `heroAlt` / `heroCredit` | 是 | 缺一即构建失败；主题要求图必有出处 |
| `format` | 否 | `report`（默认）/ `brief` / `photoessay` |
| `kicker` | 否 | 标签框文字，缺省取栏目名 |
| `standfirst` | 否 | 引段，缺省回退 `deck` |
| `heroCaption` / `heroFocus` | 否 | 图说；裁切位 `left`/`center`/`right`，默认 `center` |
| `featured` | 否 | `true` 时进入首页封面候选 |
| `draft` | 否 | `true` 时不参与构建，适合先入库后发布 |
| `tags` | 否 | 用于文末「相关阅读」的相关度计算 |
| `rail` | 否 | 数据块，置于正文侧栏 |

### 游戏条目字段（`games`）

schema 允许新闻、评测等稿件省略这些字段；但**采集器生成的新游戏条目必须按 [游戏库内容更新模板规范](docs/game-content-template.md) 齐全**，不能把“schema 可选”理解为“采集质量门可选”。`GameMeta.astro` 渲染「游戏信息」区块，新模板另含六图、语言、配置与简介区。

| 字段 | 类型 | 采集器要求 |
| --- | --- | --- |
| `subtitle` | string | 官方英文名，必填 |
| `developer` / `publisher` | string | 开发商 / 发行商，Steam 优先 |
| `releaseDate` | date | `YYYY-MM-DD`，仅正式发售 PC 游戏 |
| `genres` / `platforms` | string[] / string[] | 中文类型；平台必须包含 PC |
| `isConfirmed3A` | boolean | 仅白名单或人工确认为 `true`；候选为 `false`，页面显示“3A 候选” |
| `criticRating` | number / null | Metacritic 0–100；可为 `null`，页面显示“暂无” |
| `steamRating` / `steamReviewCount` | number / number | Steam 好评率与评价数量，硬必填 |
| `languages` | object | 界面、配音、字幕分组，并记录来源口径 |
| `pcMinimum` / `pcRecommended` | object / string[] | 最低 / 推荐配置，字段结构一致 |
| `storeLinks` | `{label, href}[]` | Steam 正版链接；`href` 必须是完整 URL |
| `version` / `sourceUpdatedAt` | string / string | 来源站原始版本与版本更新时间，页面可见 |
| `contentUpdatedAt` | string | 本站资料实际更新日期，用于审计，不对外展示 |
| `sourceUrl` | URL | byrutgame 当前详情页，页面可见 |
| `descriptionParagraphs` / `descriptionSourceUrl` | string[] / URL | `.game_desc` 的完整中文译文与来源 URL |
| `images` | object | 封面、4 张截图、Logo 的本地 WebP 路径及中文 alt |

示例：

```yaml
subtitle: 'Silent Harbor'
developer: 'Moontide Studio'
publisher: 'Northlight Games'
releaseDate: 2026-10-02
genres: ['冒险', '解谜']
platforms: ['PC']
isConfirmed3A: false
steamRating: 92.5
steamReviewCount: 1234
criticRating: null
sourceName: 'byrutgame'
sourceUrl: 'https://byrutgame.org/1234-example.html'
storeLinks:
  - { label: 'Steam', href: 'https://store.steampowered.com/app/000000' }
```

> 约束：`storeLinks[].href` 与 `sourceUrl` 必须是合法绝对 URL，否则 schema 校验直接失败；其余质量门以模板规范为准。

### 采集器注意事项（易踩的坑）

1. **配图必须进 `src/assets/`**，不能放 `public/`。放 `public/` 的图片不会被 Astro 优化，且 `image()` 字段指向它会在构建期报错。
2. **`desk` 与 `byline` 是引用关系**，写错不会静默降级，而是构建失败并指名文件——这是特性，不是缺陷。
3. 新增栏目需**同时**改 `desks.json` 与 `nav.header`，缺一不可（见上文可见性规则）。
4. 同名 slug 重复发布会互相覆盖路由，采集务必做去重。

### 发布前自检

```bash
cd site
pnpm check     # 0 errors：字段缺失、desk/byline 引用错误都会在此暴露
pnpm build     # 确认页面与产物正常
```

构建会对 frontmatter 逐字段校验并**指名报错文件**，因此采集器写入格式有误时，第一次部署就会显式失败，而不是静默产出坏页面。

## 部署

仓库为用户站点仓库（`.github.io`），构建产物落在根路径：`astro.config.mjs` **不设置 `base`**，误加会导致资源 404。

部署流程：

1. 在仓库 `Settings → Pages → Build and deployment → Source` 选择 **GitHub Actions**。
2. 推送到 `main` 触发 `.github/workflows/deploy.yml`。

工作流步骤：`checkout` → `pnpm/action-setup@v6`（version 与 `packageManager` 一致）→ `setup-node@v7`（读 `.nvmrc` + pnpm 缓存）→ `pnpm install --frozen-lockfile` → `SITE_URL=... pnpm build` → `configure-pages` → `upload-pages-artifact`（`site/dist`）→ `deploy-pages`。

采集器由 `COLLECTOR_PUSH_TOKEN` 推送到 `main` 后，由 PAT 身份产生的推送才会触发上述 Pages 工作流；`GITHUB_TOKEN` 的推送不会触发新工作流。PAT 缺失或推送失败必须让 `Commit and push` 显式失败，不能回退后报告成功。端到端验收需核对 Collect 提交 HEAD、同 HEAD 的 Pages run 与线上 HTTP 响应，不能只凭采集 run 成功判定已部署。

本地提交推送：

```bash
git add site/src/content/articles site/src/assets
git commit -m "news: 新增 <标题>"
git push origin main
```

> 若遇 Windows 下 `CRYPT_E_NO_REVOCATION_CHECK`（本机代理拦截 TLS），用 `git -c http.proxy= -c https.proxy= -c http.sslBackend=schannel push origin main` 直连。

## 已知限制

- 评测栏目暂无评分字段。Halftone 原生不提供 score / pros / cons，如需结构化评分需在 `src/content.config.ts` 扩展 schema 并在组件中渲染。
- `src/assets/sample/` 下为主题自带的程序生成占位图，正式内容上线前应替换为实际截图。
- 空站可正常构建：无任何文章时 `/colophon` 不再因取「开站于」日期而报错，folio 会省略该段。但栏目页与首页为空属预期状态，采集开始后会自然填充。
- 子目录 `site/.github/workflows/ci.yml` 不会被 GitHub Actions 执行（Actions 只读取仓库根 `.github/workflows/`）。若需 CI 生效，需将其迁移到仓库根；本地校验命令见上。
