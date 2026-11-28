# guide-collector

定时采集主流 3A 的全流程通关图文攻略，按「一个游戏 = 一个多页系列」发布到本站 `/guides` 栏目。骨架与游戏库采集器（`tools/game-collector/`）平行，环境变量沿用 `COLLECTOR_*` 前缀。

## 用法

```bash
pnpm install
pnpm collect -- --dry-run          # 只演算本轮计划，不写任何文件
pnpm collect -- --force elden-ring,baldurs-gate-3   # 强制发布指定系列
pnpm check                         # 离线单元测试
```

## 结构

| 路径 | 作用 |
| --- | --- |
| `data/picks.json` | 选品池种子（人工维护），每条含 `title`/`series`/`steamAppid`/`gameSlug`/`priority`/`status` |
| `state.json` | 幂等进度：每个系列的 `sourceUrl`、`contentHash`、`pages`、`publishedAt`、`forced`、`skippedReason` |
| `src/config.js` | 路径与环境变量 |
| `src/picks.js` | 选品池读取与字段校验 |
| `src/plan.js` | 选品排序、limit 截断、幂等去重 |
| `src/state.js` | state 读写、URL 归一化、去重判定 |
| `src/cli.js` | `--dry-run` / `--force` / `--limit` 解析 |

真实抓取在后续批次接入 `src/source.js`；在它落地之前，正常模式只演算并提示「抓取尚未接入」，退出码为 0。

## 状态流转

`picks.json` 的 `status` 取值 `pending | published | skipped`，实际进度以 `state.json` 为准；`state.json` 会随仓库提交，重复运行不会重复发布同一系列。
