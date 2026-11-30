# 04: 初始种子回填

**What to build:** 一次性脚本，把 `state.json` 里全部已有 appid（当前 12 款）与 byrutgame TOP 250 解析后写入主映射与观察名单，让三家采集器在第一天就有可用数据。重复运行必须幂等，不覆盖已有可信中文名。

**Blocked by:** 01、02

**Status:** resolved

- [x] `state.json` 全部 appid 进入主映射，字段由 `appdetails` 补齐
- [x] byrutgame TOP 250 解析结果按发售状态分流到主映射或 `coming-soon.json`
- [x] 幂等：重复运行不新增重复条目，不覆盖 `nameCnSource` 为可信来源的 `nameCn`
- [x] 支持 `--dry-run`，只演算不写文件
- [x] 运行报告列出新增、更新、跳过、失败与原因
- [x] 回填后 `game-list.json` 能通过 01 的校验

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。
- 2026-11-30：已实现 `src/seed.js`（`pnpm seed`）+ `test/seed.test.js`（5 项），提交 `a536a54`。标题反查只接受归一化后完全相等的首条。
- 2026-11-30：代码审查后已实际回填 `state.json` 的 12 款游戏到 `data/game-list.json`（12 条，0 失败），映射不再是空表。