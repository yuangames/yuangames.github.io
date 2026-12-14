# game-collector

定时采集游戏条目并生成中文资讯文章，写入站点「游戏库」栏目。独立于 Astro 站点源码，有自己的依赖与锁文件。

## 运行

```bash
cd tools/game-collector
pnpm install
pnpm collect          # 正式运行
pnpm collect -- --dry-run   # 只演算，不写文件
```

GitHub Actions `Collect games` 每日 **UTC 16:17（北京时间次日 00:17）** 自动运行，也支持手动触发与 dry-run。每轮扫描来源站 TOP 250 与最近列表页（默认 8 页，`COLLECTOR_LIST_PAGES` 可设固定页数）；默认最多**发布或更新 20 篇**，限额不缩小扫描范围。已发布条目每轮刷新；未发布候选只在剩余发布额度内做 Steam、详情与翻译解析。

一次性批量补库（本地运行，不提交、不推送）：

```bash
node tools/ci/batch-collect.mjs                    # 游戏 200 / MOD 100 / 修改器 100
node tools/ci/batch-collect.mjs --only games --games 50
node tools/ci/batch-collect.mjs --dry-run          # 只演算
```

脚本对游戏显式使用全量列表扫描，按现有优先级/下载量取前 N 款；全量扫描约 15-30 分钟，免费翻译额度有限，可分天跑。

翻译：批量脚本默认启动本地 Python 服务 `tools/ci/translate_service.py`（需 `python -m pip install translators`），优先 translators 库多引擎（google/bing/baidu/阿里/腾讯/有道等），失败回退 MyMemory、再 LibreTranslate；已自行设置 `COLLECTOR_TRANSLATOR_URL` 时改用该地址，不启动本地服务。

## 候选与分类

- 配置窗口内所有已正式发售的 PC 游戏都进入候选队列；不限 3A、不限体积。TOP 250 与白名单只影响排序和 3A 标签。
- 仅收录已在 PC 正式发售的游戏；未发售、抢先体验、非官方模拟器或移植内容排除。免费游戏不因价格额外排除。
- 候选满足质量门即可发布，页面分类统一显示“PC”；白名单/人工确认只保留 3A 元数据，不再展示为分类。
- 排序以 TOP 250 / 已确认 3A 优先，其次人工确认，其余按来源站下载量降序。

## 流水线

扫描 TOP 250 与配置窗口 → 按 appid 去重、重试优先 → 校验正式发售 PC 资格与候选分类 → Steam 补充中文名、元数据与官方素材 → 完整翻译 `.game_desc` → 准备六图并转为本地 WebP → 质量门 → 原子发布文章与图片 → 原子写入 `state.json` → 站点构建验证 → 提交并用 PAT 推送 → 触发 Pages 部署。

发布只要求 appid、来源 ID、标题与来源 URL；简介、评分、语言、PC 配置、截图与 Logo 缺失时文章自动省略对应部分，只有封面必须成功。单款缺字段、翻译失败或图片失败时保留旧内容、记录待重试，连续三次失败后转入放弃清单；这类单款失败不阻断整轮，免费翻译额度用尽或接口未配置、401/402/403 都只降级为无简介，构建或 PAT 推送失败仍会让工作流显式失败。译文按来源段落哈希缓存在 `state.json`，相同简介不会重复消耗额度。

## 游戏基础映射

`data/game-list.json` 以 Steam appid 为主键记录游戏中英文名与发售事实，`data/coming-soon.json` 是尚未发售的新游观察名单。两者由每轮采集顺带更新：每日扫 Steam 发售列表（默认不限页，整页 appid 都已收录时停止；`COLLECTOR_MAPPING_PAGES` 可设固定页数，单页 100 条）与游民星空「最新单机大作一览」，超过 7 天的条目按周回补；只增不删，下架标 `delisted`。

- 正式中文名以 Steam 官方为准；游民星空与机翻只写入 `name-map.json` 的待核对区，人工确认后再写回映射。
- 游民条目按中文名精确匹配或 `storesearch` 反查；匹配不到标 `unmatched`，不猜。
- 一次性种子 `pnpm seed`，单独跑映射 `pnpm mapping`，两者都支持 `--dry-run`。
- 映射更新失败只记录原因并保留旧数据，不阻断游戏条目发布；两个 JSON 与 `state.json` 同一次提交推送。
- 映射文件同时供 mod-collector 与 trainer-collector 把来源站游戏名解析到站内 slug；站点构建期不读取。
- 每轮采集另生成 `site/src/data/game-index.json` 投影（只取主映射、过滤 `delisted`、附已发布条目的 slug），供站点反馈入口选择游戏；站点只读该投影，不读 `tools/`。

## 配置

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `COLLECTOR_LIST_PAGES` | 8 | 列表页扫描深度；`all`/`0` 表示不限页并逐页去重，正整数表示固定页数；Actions 可用同名仓库变量覆盖 |
| `COLLECTOR_LIMIT` | 20 | 未显式传分项额度时的总上限，按对半分为新增与刷新各 10；Actions 可用同名仓库变量覆盖 |
| `COLLECTOR_ADD_LIMIT` | 10 | 单轮新增上限，独立于刷新额度；设为 0 即本轮不新增 |
| `COLLECTOR_REFRESH_LIMIT` | 10 | 单轮刷新已发布条目上限，独立于新增额度；设为 0 即本轮不刷新 |
| `COLLECTOR_IMAGE_REPO_BUDGET` | 500 MB | 游戏图床累计预算；批量补库可由 `batch-collect.mjs` 上调 |
| `COLLECTOR_MAPPING_PAGES` | all | Steam 发售列表扫描页数；`all`/`0` 表示不限页，整页 appid 已收录时停止；Actions 可用同名仓库变量覆盖 |
| `COLLECTOR_MAPPING_REFRESH_LIMIT` | 40 | 单轮回补条目上限，与 30 天回补周期配对（约 71 天覆盖全部库存） |
| `COLLECTOR_MAPPING_ENRICH_LIMIT` | 20 | 单轮补齐游民条目英文名的上限 |
| `COLLECTOR_MAPPING_JITTER_MS` | 300 | 映射请求间隔的随机抖动上限（毫秒），叠加在 1200 毫秒基线上，降低 Steam 限流 |
| `COLLECTOR_TRANSLATOR_URL` | 空 | 免费公共翻译接口（MyMemory 表单式或 LibreTranslate JSON 式）；简介翻译必需，未配置时采集器直接失败；同时作为兜底译名来源。Actions 用同名 Secret 注入 |

GitHub Actions 的 Secret 名称、权限与失败语义见 [SECRETS.md](SECRETS.md)。Steam 公开商店接口与官方素材无需 API 密钥。

## 内容边界

只采集事实性元数据与正版信息，写入 Steam 正版商店链接、官方配置需求与官方图。**仅翻译来源站详情页的 `.game_desc`**；不采集、翻译或发布下载链接、种子、磁力、网盘、破解、激活绕过、DRM 绕过步骤及其他来源站正文。详见 `docs/adr/0001-collection-content-boundary.md` 与 `docs/adr/0004-game-description-translation.md`。

## 六图与原子发布

每篇固定为 `cover.webp`、`shot-1.webp` 至 `shot-4.webp`、`logo.webp` 共 6 张本地 WebP，全部带中文 alt。图片优先 byrutgame、Steam 官方素材兜底，不外链图床；不足或处理失败即待审。规则见 `docs/game-content-template.md` 与 ADR-0005。

文章与六图按同一版本提交：图片先暂存，文章原子替换；任一写入或切换失败都恢复旧文章与旧图，新文章失败则清理新图。`state.json` 在同目录临时文件写入后原子替换，并在文章、图片与状态一致后随同提交。内容变化只原地更新，URL 与首次发布日期不变。

## 幂等与推送

`state.json` 随仓库提交，以 Steam appid 为主键、sourceId 为别名，记录每款的 slug、资料哈希、首次发布时间与内容更新时间。重复运行不会重复发帖；临时失败进入待重试队列，连续三次失败后转入放弃清单并保留原因。

推送必须使用 `COLLECTOR_PUSH_TOKEN`。该 PAT 为空或 PAT 推送失败时，`Commit and push` 必须显式失败；不得回退到 `GITHUB_TOKEN` 并把未触发部署的推送报告为成功。成功推送 `main` 后，`Deploy to GitHub Pages` 应针对同一提交运行；端到端验收必须同时核对 Collect 提交、Pages run 与线上 HTTP 页面。
