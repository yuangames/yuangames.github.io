# 游戏源生（YuanGames）

游戏资讯站，基于 [Astro](https://astro.build) 与 [Halftone](https://github.com/ondelva/astro-theme-halftone)（MIT）主题构建，部署到 <https://yuangames.github.io>。

## 结构

站点源码位于 `workbuddy/`，与仓库根的 agent 文档分离：

```
.
├── workbuddy/            # Astro 站点源码
│   ├── src/
│   │   ├── config.ts     # 站点身份、栏目导航、SEO（唯一配置入口）
│   │   ├── content/      # desks.json / authors.json / articles/*.md
│   │   ├── i18n/         # 界面文案字典（en、ko、zh-CN）
│   │   └── pages/        # 首页、栏目页、文章页、colophon、404
│   ├── astro.config.mjs
│   └── lighthouserc.cjs
├── tools/game-collector/  # 游戏库定时采集器（独立依赖与锁文件）
├── tools/guide-collector/ # 攻略定时采集器（独立依赖与锁文件，随工单 02 落地）
├── .github/workflows/
│   ├── deploy.yml          # 构建并部署到 GitHub Pages
│   ├── collect.yml         # 每日采集游戏条目并提交
│   └── collect-guides.yml  # 每日采集攻略系列并提交（随工单 05 落地）
└── docs/                 # agent 约定与 ADR
```

## 内容模型

三个集合，栏目（desk）是站点主轴：

| 集合 | 位置 | 说明 |
| --- | --- | --- |
| `desks` | `src/content/desks.json` | `id` 即路由段，现有 `games` / `guides` / `mods` / `news` / `reviews` / `esports` |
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
| MOD | `mods` | 是 | 可开始 |
| 关于 | `/colophon` | 是 | — |
| 新闻 | `news` | 否（仅 `footer`） | 待注册 |
| 评测 | `reviews` | 否（仅 `footer`） | 待注册 |
| 电竞 | `esports` | 否（仅 `footer`） | 待注册 |

> 换言之：`games` / `guides` / `mods` 已就绪，`news` / `reviews` / `esports` 需先在 `nav.header` 增加条目才会出现在导航中。

### 当前内容状态

示例与旧演示稿件已清空。**游戏库由 `tools/game-collector` 每日自动填充**，从零开始累积；**攻略由 `tools/guide-collector` 按多页系列供给**；其它栏目需手动维护。

站点在**零文章**状态下可正常构建与部署：`/colophon` 的「开站于」字段会自动省略，RSS 为空，各栏目页存在但列表为空。因此采集器尚未产出首批条目时，线上站点依然可用、部署不会失败。

## 本地开发

需要 Node.js 22.12+ 与 pnpm（`package.json` 的 `packageManager` 锁定版本）。

```bash
cd workbuddy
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

构建前设置 `SITE_URL=https://yuangames.github.io`，canonical、RSS、sitemap 与分享卡片均按该地址生成绝对 URL。

## 文章填充

两条路径写入同一套文件、受同一套 schema 约束：**定时采集**用于持续供给，**手动放置**用于补录与例外。二者都只需面对 `workbuddy/src/content/articles/` 与 `src/assets/`。

### 方式一：定时任务自动采集（游戏库）

采集器独立于站点源码，位于 `tools/game-collector/`，自带依赖与锁文件。详见该目录的 [README](tools/game-collector/README.md)。

```bash
cd tools/game-collector
pnpm install
pnpm collect                 # 正式运行，写入文章与图片并更新 state.json
pnpm collect -- --dry-run    # 只演算，不落盘
```

GitHub Actions 每日自动执行一次（`.github/workflows/collect.yml`，UTC 16:17 / 北京 00:17），也支持手动触发与 dry-run。流水线为：

```
列表抓取 → 3A 评分选池 → Steam 取中文名与官方素材 → 压缩图片入库
→ 撰写中文正文 → 生成 Markdown → 更新 state.json → pnpm build 验证 → 提交推送
```

关键约定：

- **只写游戏库**：生成稿件的 `desk` 固定为 `games`，图片落在 `src/assets/games/`。
- **幂等**：`tools/game-collector/state.json` 随仓库提交，记录每款的 slug、资料哈希与发布时间；重复运行不重复发帖，资料变化时只刷新已有文章。文件名占用同样参与去重。
- **先验证再推送**：工作流在提交前跑一次 `pnpm build`，frontmatter 有问题当场失败，而不是等部署时才发现。
- **内容边界**：只采集事实性元数据与正版信息（Steam 正版链接、官方配置需求、官方图），不收录任何下载、种子、破解或绕过 DRM 的安装步骤。见 [ADR-0001](docs/adr/0001-collection-content-boundary.md)。
- **容错**：任一环节失败只跳过当前条目并记录原因，不影响整轮。

可用环境变量（均有默认值）：`COLLECTOR_LIST_PAGES`、`COLLECTOR_SEED_POOL_SIZE`、`COLLECTOR_MAX_POOL`、`COLLECTOR_LIMIT`、`COLLECTOR_MIN_YEAR`、`COLLECTOR_MAX_IMAGES`，以及 LLM 三项 `COLLECTOR_LLM_BASE_URL` / `_API_KEY` / `_MODEL`（留空则使用模板正文）。

> 其它栏目（MOD / 新闻 / 评测 / 电竞）目前没有采集器，按下方方式二手动维护；若后续要自动化，可复用同一套 frontmatter 规范新增 workflow。攻略的采集见下节。

### 方式一（续）：定时任务自动采集（攻略）

采集器位于 `tools/guide-collector/`，产出的是「一个游戏 = 一个多页系列」，而非单篇资讯：正文搬运源站图文并保留原文句子，仅做 HTML→Markdown 清洗；配图统一改用 Steam 官方素材，不使用源站图；文末固定一行灰色小字标注来源站名，不含链接。与游戏库采集的差异在于：游戏库是一篇一条结构化元数据、走 3A 评分选池；攻略是多篇拼接成一个系列，走质量门阈值与 `--force` 旁路。模板、字段口径与质量门阈值以 [docs/guides-template.md](docs/guides-template.md) 为唯一来源，内容来源口径见 [ADR-0003](docs/adr/0003-guide-content-sourcing.md)。

```bash
cd tools/guide-collector
pnpm install
pnpm collect                 # 正式运行，写入多页稿件与图片并更新 state.json
pnpm collect -- --dry-run    # 只演算，不落盘
```

GitHub Actions 每日自动执行一次（`.github/workflows/collect-guides.yml`，UTC 17:03 / 北京次日 01:03，错开游戏库的 16:17），也支持手动触发与 dry-run。

节奏回落由 workflow 决定、不靠脚本自判：`collect-guides.yml` 的 `Plan cadence` 步骤先统计 `state.json` 里已有 `publishedAt` 的系列数，**库存 < 30（补库期）**用 `GUIDES_LIMIT=3`（每日 3 篇），**库存 ≥ 30（维持期）**在采集命令追加 `--limit 1`（每日 1 篇）。可用环境变量：`GUIDES_LIMIT`（默认上限 3）、`COLLECTOR_LIMIT` 与 `COLLECTOR_BACKLOG_THRESHOLD`，以及复用的 LLM 三项 `COLLECTOR_LLM_BASE_URL` / `_API_KEY` / `_MODEL`。

> 质量门硬指标：全系列合计 ≥3000 字且单页 ≥400 字（过短分页章节先并入相邻页，合并后仍不足才拒发）、h2 分节 ≥5、配图 ≥8 张且第 1 页必有封面、正文无残留站名/外链/水印、frontmatter 通过 schema。命中任一项即跳过该系列；`--force <series>` 可绕过全部门槛与幂等去重发布指定游戏，官方素材不可用时以占位图降级发布，并在提交信息中标注 forced。采集器本体随工单 02–04 落地，命令路径以上述为准。

### 方式二：手动放置

```bash
# 1) 放图
cp cover.avif workbuddy/src/assets/news/

# 2) 新建稿件（见下方模板）
$EDITOR workbuddy/src/content/articles/<slug>.md

# 3) 校验
cd workbuddy && pnpm check && pnpm build

# 4) 提交推送
git add workbuddy/src/content/articles workbuddy/src/assets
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

### 游戏条目字段（`games` / `mods` / 评测用）

以下字段属于结构化游戏信息，全部可选，由 `src/components/article/GameMeta.astro` 渲染成「游戏信息」区块。**没有任何一个时整个区块自动隐藏**，所以新闻、评测类稿件不需要写。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `subtitle` | string | 原作英文名，印在中文标题下 |
| `developer` / `publisher` | string | 开发商 / 发行商 |
| `releaseDate` | date | `YYYY-MM-DD` |
| `genres` / `platforms` | string[] | 类型与平台 |
| `pcMinimum` / `pcRecommended` | string[] | 最低 / 推荐配置，每项一行 |
| `storeLinks` | `{label, href}[]` | 正版购买渠道，`href` 必须是完整 URL |
| `sourceName` / `sourceUrl` | string / URL | 资料出处 |

示例：

```yaml
subtitle: 'Silent Harbor'
developer: 'Moontide Studio'
publisher: 'Northlight Games'
releaseDate: 2026-10-02
genres: ['冒险', '解谜']
platforms: ['PC', 'PS5']
pcMinimum: ['GTX 1660', '8 GB 内存']
pcRecommended: ['RTX 3060', '16 GB 内存']
storeLinks:
  - { label: 'Steam', href: 'https://store.steampowered.com/app/000000' }
sourceName: '发行商新闻稿'
sourceUrl: 'https://example.com/press'
```

> 约束：`storeLinks[].href` 与 `sourceUrl` 必须是合法绝对 URL，否则 schema 校验直接失败。

### 采集器注意事项（易踩的坑）

1. **配图必须进 `src/assets/`**，不能放 `public/`。放 `public/` 的图片不会被 Astro 优化，且 `image()` 字段指向它会在构建期报错。
2. **`desk` 与 `byline` 是引用关系**，写错不会静默降级，而是构建失败并指名文件——这是特性，不是缺陷。
3. 新增栏目需**同时**改 `desks.json` 与 `nav.header`，缺一不可（见上文可见性规则）。
4. 同名 slug 重复发布会互相覆盖路由，采集务必做去重。

### 发布前自检

```bash
cd workbuddy
pnpm check     # 0 errors：字段缺失、desk/byline 引用错误都会在此暴露
pnpm build     # 确认页面与产物正常
```

构建会对 frontmatter 逐字段校验并**指名报错文件**，因此采集器写入格式有误时，第一次部署就会显式失败，而不是静默产出坏页面。

## 部署

仓库为用户站点仓库（`.github.io`），构建产物落在根路径：`astro.config.mjs` **不设置 `base`**，误加会导致资源 404。

部署流程：

1. 在仓库 `Settings → Pages → Build and deployment → Source` 选择 **GitHub Actions**。
2. 推送到 `main` 触发 `.github/workflows/deploy.yml`。

工作流步骤：`checkout` → `pnpm/action-setup@v6`（version 与 `packageManager` 一致）→ `setup-node@v7`（读 `.nvmrc` + pnpm 缓存）→ `pnpm install --frozen-lockfile` → `SITE_URL=... pnpm build` → `configure-pages` → `upload-pages-artifact`（`workbuddy/dist`）→ `deploy-pages`。

本地提交推送：

```bash
git add workbuddy/src/content/articles workbuddy/src/assets
git commit -m "news: 新增 <标题>"
git push origin main
```

> 若遇 Windows 下 `CRYPT_E_NO_REVOCATION_CHECK`（本机代理拦截 TLS），用 `git -c http.proxy= -c https.proxy= -c http.sslBackend=schannel push origin main` 直连。

## 已知限制

- 评测栏目暂无评分字段。Halftone 原生不提供 score / pros / cons，如需结构化评分需在 `src/content.config.ts` 扩展 schema 并在组件中渲染。
- `src/assets/sample/` 下为主题自带的程序生成占位图，正式内容上线前应替换为实际截图。
- 空站可正常构建：无任何文章时 `/colophon` 不再因取「开站于」日期而报错，folio 会省略该段。但栏目页、首页与 RSS 为空属预期状态，采集开始后会自然填充。
- 子目录 `workbuddy/.github/workflows/ci.yml` 不会被 GitHub Actions 执行（Actions 只读取仓库根 `.github/workflows/`）。若需 CI 生效，需将其迁移到仓库根；本地校验命令见上。
