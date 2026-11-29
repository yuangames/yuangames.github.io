# guide-collector

定时采集主流 3A 的全流程通关图文攻略，按「一个游戏 = 一个多页系列」发布到本站 `/guides` 栏目。骨架与游戏库采集器（`tools/game-collector/`）平行，环境变量沿用 `COLLECTOR_*` 前缀。

## 用法

```bash
pnpm install
pnpm collect -- --dry-run          # 只演算本轮计划，不写任何文件
pnpm collect -- --channel gamersky # 显式指定渠道（覆盖 picks 推断）
pnpm collect -- --force elden-ring,baldurs-gate-3   # 强制发布指定系列
pnpm check                         # 离线单元测试（不触网）
node test/fixtures-demo.js         # fixture 演示：多页映射 + h2 切分
```

## 结构

| 路径 | 作用 |
| --- | --- |
| `data/picks.json` | 选品池种子（人工维护），每条含 `title`/`series`/`steamAppid`/`gameSlug`/`priority`/`status` |
| `state.json` | 幂等进度：每个系列的 `sourceUrl`、`contentHash`、`pages`（数字或每页 `{page,sourceUrl,splitMode}`）、`publishedAt`、`forced`、`fetchedAt`、`authorization`、`skippedReason` |
| `src/config.js` | 路径、环境变量与抓取节奏（超时/重试/页间间隔/页数上限） |
| `src/picks.js` | 选品池读取与字段校验 |
| `src/plan.js` | 选品排序、limit 截断、幂等去重 |
| `src/state.js` | state 读写、URL 归一化、去重判定 |
| `src/cli.js` | `--dry-run` / `--force` / `--limit` / `--channel` 解析 |
| `src/http.js` | 统一 HTTP 出口：UA、Referer、超时、指数退避重试 |
| `src/source.js` | `fetchSeries(pick)`：发现分页 → 逐页抓取 → 规范化 block 序列 |
| `src/split.js` | 单页长文按 `h2` 边界自动切页 |
| `src/filters.js` | 站名变体 / 水印 / 裸链接词表（清洗与门禁共用） |
| `src/clean.js` | HTML→Markdown：保留原文措辞，去站名、解包 `<a>`、删水印与源站图 |
| `src/images.js` | Steam 官方素材（CDN 白名单）下载压缩入库 `assets/guides/<series>/` |
| `src/llm.js` | 只生成 `deck`/`tags`/`heroAlt`/分节标题规范化；无密钥回退模板 |
| `src/article.js` | frontmatter 组装、schema 校验、写盘（失败回滚） |
| `src/gates.js` | 质量门硬指标与 `measurePages` |
| `src/pipeline.js` | 系列级编排：清洗 → 配图 → LLM → 组装 → 门禁 |
| `src/meta.js` / `src/steam.js` | GameMeta 回填（游戏库条目优先，Steam appdetails 兜底）与官方素材地址 |
| `src/demo.js` / `data/demo/` | dry-run 的内置 fixture 全链路演示（不落仓库盘） |
| `src/channels/` | 六个渠道适配器（gamersky / 3dmgame / ali213 / 17173 / tgbus / taptap） |
| `test/fixtures/` | 本地 HTML fixture，测试与演示均离线运行 |

## 下游链路（04）

- **清洗**：HTML→Markdown，原句逐字保留；删除第三方站名及变体、所有 `<a>`（保留文字）、水印文本与版权角标；源站图片一律丢弃。词表在 `src/filters.js`，可用 `config.clean` 或调用参数覆盖。
- **配图**：只从 Steam 官方 CDN（`*.steampowered.com` / `*.steamstatic.com`，排除商店页）取胶囊图/头图/截图，压缩为 WebP（长边 ≤1600、单张 ≤300KB、单系列 ≤12 张、图床累计 ≤300MB）。
- **质量门**：全系列合计 ≥3000 字且单页 ≥400 字（切分阶段先把过短分页章节并入相邻页，门禁再复核，合并后仍不足才拒发）、h2 ≥5、配图 ≥8 且第 1 页有封面、无残留站名/外链/水印、frontmatter 通过 schema；`--force` 绕过全部门槛**与幂等去重**并在 state 标记 `forced: true`，官方素材整体不可用时以占位图降级发布（正文注明「本系列暂无官方素材」）。任一不过只跳过该系列，不落半成品；门禁不过或写盘失败都会回滚本轮新下载的图片。
- **落盘命名**：第 1 页 `<series>.md`，续页 `<series>-<n>.md`，与 `[page].astro` 的 `/<desk>/<series>/<n>` 路由一致；每页带 `series`/`page`/`sourceLine`，来源行只由 `sourceLine` 字段渲染，正文不手写第二行。

## 环境变量（05 自动化用）

| 变量 | 用途 | 默认 |
| --- | --- | --- |
| `GUIDES_LIMIT` / `COLLECTOR_GUIDES_LIMIT` | 本轮最多发布几个系列 | 3 |
| `COLLECTOR_LLM_BASE_URL` / `COLLECTOR_LLM_API_KEY` / `COLLECTOR_LLM_MODEL` | 元数据 LLM（OpenAI 兼容），缺失时回退模板 | 空（回退） |
| `COLLECTOR_MAX_IMAGES` | 单系列图片上限 | 12 |
| `COLLECTOR_IMAGE_REPO_BUDGET` | 图床目录累计字节上限 | 314572800 |
| `COLLECTOR_MIN_TOTAL_CHARS` / `COLLECTOR_MIN_PAGE_CHARS` / `COLLECTOR_MIN_H2` / `COLLECTOR_MIN_IMAGES` | 质量门阈值 | 3000 / 400 / 5 / 8 |
| `COLLECTOR_FETCH_TIMEOUT_MS` / `COLLECTOR_FETCH_RETRIES` / `COLLECTOR_FETCH_INTERVAL_MS` / `COLLECTOR_MAX_PAGES` | 抓取节奏 | 30000 / 2 / 800 / 120 |
| `COLLECTOR_STEAM_COOKIES` | Steam appdetails 过年龄闸 cookie | 内置默认值 |

脚本入口：`pnpm collect -- --dry-run | --force <a,b,c> | --limit <n> | --channel <id>`（工作目录 `tools/guide-collector`）；测试入口 `pnpm check`。

## 抓取约定（03）

- **渠道判定**：`--channel <id>` > `picks.channel` > 从 `sourceUrl` / `seriesUrl` / `entryUrl` / `url` 的域名推断。种子必须补 `channel` 或 `sourceUrl` 才能真实抓取；缺失的 pending 种子算配置跳过：不写 `state.json`、不占用本轮 limit，绝不猜渠道硬抓。若池里没有可采集种子，本轮非零退出。
- **切分方式**：源站多页时 `source-page`（本站页码与源页一一对应）；源站单页长文时 `by-h2`（引言独占第 1 页，其后每个 `h2` 起一页）。每页记录自己的 `sourceUrl`。
- **失败语义**：抓不到分页、分页缺号/超上限、正文为空、任一页断链都会抛出可识别错误（`errors.js` 中的 `code`），由上层 `markSkipped` 记录原因，不产出半成品。
- 本票只负责把 `block` 材料取回来并打印；清洗、配图、组装与质量门在 04 接入。

## 状态流转

`picks.json` 的 `status` 取值 `pending | published | skipped`，实际进度以 `state.json` 为准；`state.json` 会随仓库提交。只有真正发布过的记录参与幂等去重；跳过的系列保留 `skippedReason` 供排查，下一轮会重试。
