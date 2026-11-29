# T13 · 重复与残缺采集产物清理（新发现）

> 本项不在原工单列表内，是核对工作区时新发现的发布风险，归属工单 10「同一款游戏只占一条」的验收范围。

## 事实

`tools/game-collector/state.json` 的 `state.games` 只有 9 条记录（键为 appid），但工作区存在一批**未入库**的采集产物：

| 路径 | 情况 |
| --- | --- |
| `workbuddy/src/content/articles/game-oxygen-not-included.md` | 稿件，标题「缺氧」 |
| `workbuddy/src/content/articles/game-oxygen-not-included-2.md` | **同一游戏的第二条稿件**，slug 不同 → 会生成两条路由/两张卡片 |
| `workbuddy/src/assets/games/game-oxygen-not-included/` | 素材目录 |
| `workbuddy/src/assets/games/game-oxygen-not-included-2/` | **重复素材目录** |
| `workbuddy/src/content/articles/game-pixark.md` | 稿件，标题「方块方舟」 |
| `workbuddy/src/assets/games/game-pixark/` | 素材目录 |
| `workbuddy/src/assets/games/game-pixark-2/` | **重复素材目录**（无对应稿件） |
| `workbuddy/src/assets/games/game-hearts-of-iron-4/` | **残缺**：仅 `cover.webp`，无稿件 |

这些文件均未跟踪，且不在 `state.json` 中，疑为某次运行未落库或未提交。

## 风险

- 直接提交会把同一款游戏发布两遍，违反工单 10 的验收「同一应用标识第二次运行不新增文件」。
- `game-*-2` 类孤立素材目录会白白占用图床预算，并让后续去重逻辑误判。
- 半成品（hoi4）进入仓库后，下一轮采集可能因其存在而跳过。

## 待办

- [ ] 逐对核对内容，确认 `game-oxygen-not-included{,-2}` 是否为同一 appid、同一游戏。
- [ ] ONI 二选一：保留内容完整的一条，删除另一条稿件及其素材目录。
- [ ] PixARK 二选一保留素材目录，删除多余目录。
- [ ] Hearts of Iron 4：补一篇合规稿件并按管线入库，或直接删除残缺目录（不要留孤儿）。
- [ ] 若确认为有效新条目，改为正常入库流程：更新 `state.json`、走 `pnpm build` 校验后再提交。
- [ ] 提交前确认 `state.games` 与实际文章一一对应。

## 验收

- [ ] 每个游戏恰好一篇文章，栏目页无重复卡片。
- [ ] 无孤立素材目录（每个 `assets/games/<slug>/` 都有对应稿件引用）。
- [ ] `cd workbuddy && pnpm build` 通过；`cd tools/game-collector && pnpm check` 通过。
