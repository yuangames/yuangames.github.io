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
| `state.json` | 幂等进度：每个系列的 `sourceUrl`、`contentHash`、`pages`、`publishedAt`、`forced`、`skippedReason` |
| `src/config.js` | 路径、环境变量与抓取节奏（超时/重试/页间间隔/页数上限） |
| `src/picks.js` | 选品池读取与字段校验 |
| `src/plan.js` | 选品排序、limit 截断、幂等去重 |
| `src/state.js` | state 读写、URL 归一化、去重判定 |
| `src/cli.js` | `--dry-run` / `--force` / `--limit` / `--channel` 解析 |
| `src/http.js` | 统一 HTTP 出口：UA、Referer、超时、指数退避重试 |
| `src/source.js` | `fetchSeries(pick)`：发现分页 → 逐页抓取 → 规范化 block 序列 |
| `src/split.js` | 单页长文按 `h2` 边界自动切页 |
| `src/channels/` | 六个渠道适配器（gamersky / 3dmgame / ali213 / 17173 / tgbus / taptap） |
| `test/fixtures/` | 本地 HTML fixture，测试与演示均离线运行 |

## 抓取约定（03）

- **渠道判定**：`--channel <id>` > `picks.channel` > 从 `sourceUrl` / `seriesUrl` / `entryUrl` / `url` 的域名推断。当前种子条目没有来源信息，需要补 `channel` 或 `sourceUrl` 才能真实抓取；缺失时抛 `UnknownChannelError` 并记 `markSkipped`，绝不猜渠道硬抓。
- **切分方式**：源站多页时 `source-page`（本站页码与源页一一对应）；源站单页长文时 `by-h2`（引言独占第 1 页，其后每个 `h2` 起一页）。每页记录自己的 `sourceUrl`。
- **失败语义**：抓不到分页、分页缺号/超上限、正文为空、任一页断链都会抛出可识别错误（`errors.js` 中的 `code`），由上层 `markSkipped` 记录原因，不产出半成品。
- 本票只负责把 `block` 材料取回来并打印；清洗、配图、组装与质量门在 04 接入。

## 状态流转

`picks.json` 的 `status` 取值 `pending | published | skipped`，实际进度以 `state.json` 为准；`state.json` 会随仓库提交，重复运行不会重复发布同一系列。
