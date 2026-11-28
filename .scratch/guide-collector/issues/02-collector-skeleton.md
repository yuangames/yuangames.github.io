# 02: 采集器骨架与选品池

**What to build:** 一个可独立安装的 `tools/guide-collector/`，能读取 `data/picks.json` 选出待做的**攻略系列**并演算出本轮要发布的系列，把进度幂等地写进 `state.json`；`--dry-run` 只演算不落盘，`--force <series>` 指定系列。这一票只做骨架与调度，不含真实抓取。

**Blocked by:** None (can start immediately)

**Status:** resolved（5d9f3e8；选品/幂等/参数解析离线测试覆盖）

- [ ] 独立 `package.json` + 锁文件，依赖 `cheerio` 与 `sharp`，`pnpm.onlyBuiltDependencies` 声明 sharp
- [ ] `data/picks.json` 初始种子（约 40 款经典与高热度 3A），含 `title` / `series` / `steamAppid` / `gameSlug` / `priority` / `status`
- [ ] 选品：按优先级取 `pending` 中最高者，支持 `status` 在 `pending | published | skipped` 间流转
- [ ] `state.json` 记录每个系列的原文 URL、内容哈希、页数、发布时间、是否 forced、跳过原因；随仓库提交
- [ ] `--dry-run` 只演算并打印计划，不写任何文件；正常模式在收尾时落盘
- [ ] `--force <series>`（逗号分隔多个）绕过后续质量门，仅强制发布指定系列
- [ ] 幂等：重复运行不重复发布同一系列；文件名占用参与去重
- [ ] 离线 `node --test` 覆盖选品、幂等与参数解析
