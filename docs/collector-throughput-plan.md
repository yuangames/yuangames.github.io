# 采集吞吐量治理方案

状态：第一批已实施（B1-1、B1-2、B1-3、B1-4）
范围：游戏采集、攻略采集两条链路，含通知可见性
证据基线：Actions 运行 48117931347（12-09 01:24 北京）与本地只读复现

## 一、背景

12-09 凌晨的定时推送显示：游戏采集新增 1、更新 19；MOD 与修改器采集各新增 20；攻略采集无任何产出。经排查，两个异常都不是工作流未运行，而是采集逻辑与配置导致有效产出接近零。

## 二、证据

游戏采集运行 48117931347 关键日志：

```
[run] {"added":1,"updated":19,"unchanged":0,"retried":22,"failed":19,"abandoned":0}
[source] TOP 250 条，列表 192 条（8 页窗口）
[report] 候选共 433 条、排除 1 条
[mapping] {"ok":false,"added":103,...,"errors":[44 条 HTTP 429]}
[translate] 译名接口调用失败：GET 429；POST 表单 429；POST JSON NO QUERY；Google 429
```

本地复现同一份 state 与候选演算：433 条候选中未发布 272 条，但 `COLLECTOR_LIMIT=20` 决定每轮最多处理 20 条。

攻略采集排期为每周四 01:03（北京）主槽、周五 01:03 补跑槽，12-08 为周二，当日不触发。离线复现选品演算：

```
选品池 40 队列 0 跳过 40 | duplicate 2 no-channel 38 unseeded 38
outcome: {"ok":true,"code":0,"idle":true,"message":"空闲：可采集种子已全部处理；选品池还有 38 个种子缺少 channel/sourceUrl，待补充来源"}
```

## 三、根因

### 游戏采集新增少

1. 额度不隔离。`config.perRunLimit` 同时覆盖新增与更新，`runDaily` 中"新增优先"只是处理顺序优先，不保证新增额度。未发布候选大量失败时，剩余额度被已发布条目刷新占用。本轮未发布处理 20 条中 19 条失败，最终新增 1、更新 19。
2. 未发布候选命中率低。TOP 250 为全时间榜，未收录者多为历史积压：无 appid、主机独占、按名搜索不到或非 PC。典型如 ГТА 6、Skyrim Legendary、Warcraft 3、Zelda BOTW、Bloodborne、Spintires。
3. 外部限流放大失败。GitHub Actions 出口 IP 触发 Steam appdetails 与免费翻译接口 429，日志中翻译四通道全 429，mapping refresh 44 条 429。
4. 新游戏发现与发布脱节。mapping 新增 103 条仅写 game-list.json，不进入采集候选；候选只来自 byrutgame 榜单与最近 8 页列表，新发售游戏滞后。
5. 未发售条目未被前置排除。`selection.js` 仅依据 `detail.releaseText` 判断未来发售，生产路径不预抓详情，`releaseDate` 为空时 `unreleased` 排除不生效。

### 攻略采集零产出

1. 选品池来源缺失。picks.json 40 个种子仅 2 个配了 channel/sourceUrl。
2. 已配置的 2 个均已发布，被幂等去重为 duplicate（publishedAt 为 2026-11-29）。
3. 其余 38 个记为 config 跳过，不写 state、不占额度，队列为 0。
4. 空闲判定为成功退出（exit 0），无变更不提交，deploy 通知不触发；采集器自报"无变更，未推送"，易被误认为未运行。

## 四、方案批次

### 第一批（低风险、立即可见）

批次目标：让新增额度恢复、让攻略产出恢复可见、让零产出可被感知。

| 编号 | 改动 | 文件 | 说明 |
|---|---|---|---|
| B1-1 | 额度隔离 | tools/game-collector/src/config.js、src/index.js | 将 `perRunLimit` 拆为新增额度 `addLimit` 与刷新额度 `refreshLimit`，默认各 10，由环境变量控制 |
| B1-2 | 攻略补来源 | tools/guide-collector/data/picks.json | 为 priority 最高的 10 至 15 个种子补 channel 与 sourceUrl |
| B1-3 | 零产出通知 | tools/ci/notify-qywx.sh、tools/guide-collector/src/run-outcome.js | idle 且连续多轮无发布时，通知改为"连续 N 轮无产出，选品池缺来源"，而非"无变更" |
| B1-4 | 未发售前置过滤 | tools/game-collector/src/selection.js | 用 coming-soon 观察名单与标题信号预排未发售条目，不占用新增额度 |

### 第二批（治理限流与链路）

| 编号 | 改动 | 文件 | 说明 |
|---|---|---|---|
| B2-1 | mapping 限流治理 | tools/game-collector/src/config.js、src/mapping.js | refreshLimit 由 200 降至 20 至 30，请求间隔加随机抖动 |
| B2-2 | 新游戏进入队列 | tools/game-collector/src/mapping.js、src/index.js | mapping 新收录且已发售的条目标记为待采集，直接进入候选队列 |
| B2-3 | 更新降噪 | tools/game-collector/src/index.js、src/images.js | 内容哈希未变时不重写文章、不重刷六图 |
| B2-4 | 翻译通道退避 | tools/game-collector/src/translate.js | 429 时指数退避，或切换到本地 tools/ci/translate_service.py |

## 五、测试用例清单

旧场景为既有功能回归，新场景为本次变更引入路径。

| 用例 | 场景 | 步骤 | 预期结果 |
|---|---|---|---|
| T1 | 旧：每日采集只刷新 | 已发布条目哈希未变 | 记为 unchanged，不重写、不重刷图 |
| T2 | 旧：新增发布 | 未发布候选资料完整 | 正常发布，slug 不冲突 |
| T3 | 旧：失败重试 | 候选解析失败 | 计入 retry，连续 3 次转 abandoned |
| T4 | 旧：攻略已发布去重 | 重复运行 selectSeries | 命中 duplicate，队列 0 |
| T5 | 旧：通知无变更 | 采集无提交 | 发送"无变更，未推送" |
| T6 | 新：新增额度隔离 | 未发布 20 条、已发布 20 条 | 新增最多 10、更新最多 10，互不挤占 |
| T7 | 新：新增额度用尽 | 未发布候选超过 10 条且全部可发布 | 仅发布 10 条，其余留下一轮 |
| T8 | 新：未发售预排 | 候选命中 coming-soon | 记为 excluded，不占用额度 |
| T9 | 新：攻略补来源后可采集 | 为种子补 channel/sourceUrl | 进入队列并按 limit 发布 |
| T10 | 新：连续空闲通知 | 连续 2 轮 idle | 通知含"连续 N 轮无产出" |
| T11 | 新：mapping 限流降级 | refresh 触发 429 | 失败计入 errors，保留旧数据，不拖垮发布 |
| T12 | 新：新游戏入队 | mapping 新增已发售条目 | 该条目进入候选并参与额度分配 |

## 六、预演结果清单

已完成的本地复现可作为方案依据；实施后逐项回填实际结果。

| 用例 | 预演方式 | 预演结果 | 是否符合预期 |
|---|---|---|---|
| T6 | 本地构造 state 与候选，跑 runDaily 额度逻辑 | 25 条候选、5 条已发布：`limit:4` 下新增 2、更新 2，互不挤占；分项额度 3+4 独立生效 | 符合 |
| T8 | 本地用 coming-soon 条目演算 selection | 观察名单 appid 命中与标题未来年份均被排除，只剩已发售条目进队列，新增额度不被占用 | 符合 |
| T9 | 本地补 15 个种子来源后跑 selectSeries | 队列命中 elden-ring、red-dead-redemption-2、god-of-war（limit=3），baldurs-gate-3 与 cyberpunk-2077 按 duplicate 跳过；艾尔登法环端到端抓取 68 页成功 | 符合 |
| T10 | 本地连续构造 idle 场景 | `runOutcome({planned:0,published:0,unseeded:38,idleStreak:2})` 返回 idle 且消息含「连续 2 轮无产出」；通知脚本在 `IDLE_STREAK=3` 时发送「连续 3 轮无产出，选品池缺来源」 | 符合 |
| 基线 | 游戏候选演算（已做） | 候选 433、未发布 272、limit 20 | 符合，确认额度瓶颈 |
| 基线 | 攻略选品演算（已做） | 队列 0、no-channel 38 | 符合，确认来源缺失 |
| 退场 | 真实 state 迁移后退场覆盖 | 27 条 retry 中 26 条 transient，迁移后全部达退场上限；24 条未发布样本中 17 条退场，剩余 7 条可解析 | 符合 |

## 六之二、本次实施内容（已完成）

1. **B1-1 额度隔离**。`config.js` 增加 `addLimit` 与 `refreshLimit`（默认各 10，环境变量 `COLLECTOR_ADD_LIMIT` / `COLLECTOR_REFRESH_LIMIT` 可覆盖）；`runDaily` 拆分为两个独立队列，各自按额度截断，互不挤占。未显式传分项额度时按 `limit` 对半分，旧调用方语义不变。`collect.yml`、README、SECRETS 同步。
2. **B1-4 未发售前置过滤**。`selection.js` 的排除判定新增两路信号：观察名单（appid 或中英文名归一化命中）与标题中的未来年份（20xx）。生产路径把 `coming-soon.json` 传入候选报告构建，未发售条目不再进入队列。
3. **积压条目退场（方案外补充，根因驱动）**。诊断发现 24 条未发布候选中 17 条带 transient 重试标记且被排到队首优先解析，是额度浪费的直接原因。`recordFailure` 为 transient 失败累计 `transientRounds`，达到 3 轮即移出优先队列并计入 `backlog`；`state.js` 迁移给存量 transient 记录补初值，使历史积压下一轮即退场；`reviveEligible` 在主映射新增条目时清除退场计数，保证发售后可重新采集，不永久失去机会。
4. **B1-2 攻略补来源**。为 priority 98 至 84 的 13 个种子补 `channel: gamersky` 与 `sourceUrl`（游民星空 PC 版攻略正文页），加上原有 2 个，共 15 个可采集种子。选文标准为「多页图文攻略正文页」，并逐一核实可达与分页数：艾尔登法环初选 199 页超过单轮 120 页上限，已替换为 68 页的本体攻略；其余 14 篇为 6 至 105 页。端到端抓取艾尔登法环 68 页成功。
5. **B1-3 零产出通知**。`runOutcome` 新增 `idleStreak` 入参，idle 消息追加「已连续 N 轮无产出」；`index.js` 在空闲轮累加并落盘 `state.idleStreak`，有产出即清零；`notify-qywx.sh` 的 collect 分支读取 `IDLE_STREAK`，无变更时区分「连续 N 轮无产出，选品池缺来源」与「无变更，未推送」；`collect-guides.yml` 通知步骤用内联 node 从 state.json 读取该值。

### 修复前后对比（真实 state 复现）

| 指标 | 修复前 | 修复后 |
|---|---|---|
| 未发布候选占用新增额度 | 24 条全部入队 | 17 条退场，仅 7 条入队 |
| 新增额度 | 被已发布刷新挤占至 0 有效新增 | `addLimit=10` 独立，不被刷新侵占 |
| 刷新额度 | 与新增共享 20 | `refreshLimit=10` 独立 |
| 单轮总处理量 | 最多 20 | 最多 20（10 新增 + 10 刷新） |

### 验证结论

`tools/game-collector` 全量 211 条测试通过（新增 5 条覆盖额度隔离、未发售预排、积压退场与复活）；`tools/guide-collector` 全量 105 条测试通过（新增 3 条覆盖连续空闲文案）。改动只影响调度、过滤与通知，不触碰已发布文章、图片与 state 主键，回滚以 revert 提交为准。

## 七、风险与回滚

1. 额度隔离会降低单轮更新量，已发布条目的内容刷新延迟增加。回滚方式为恢复单一 perRunLimit。
2. 积压条目退场后若映射长期不更新，这些条目会暂缓采集；主映射新增即自动复活，无永久丢失风险。
3. 补来源若 URL 失效，攻略会被 markSkipped 且不占用额度，不会拖垮整轮。
4. mapping 限流降级会减少单轮映射刷新覆盖，但保留旧数据，可下一轮补回。
5. 所有改动均不触碰已发布文章与 state 主键，回滚以 revert 提交为准。

## 八、下一步

1. 攻略补来源剩余 25 个种子（priority 83 至 59）按同法分批补齐，或按实际产出节奏决定是否暂停。
2. 观察下一轮游戏采集与攻略采集的实际运行结果，核对新增额度与攻略产出是否达预期。
3. 第二批按诊断结果推进 mapping 限流治理与新游戏入队。
