# 02: 采集器骨架与候选管线（3DM MOD 站）

**What to build:** 新建独立 `tools/mod-collector/`，实现源注册表、state 幂等与 `--dry-run` 候选管线：从 3DM MOD 站抓列表页与详情页，输出候选报告（候选数、字段完整度、关联已收录游戏的成功率），全程不落盘。

**Blocked by:** 01

**Status:** resolved（c6415a9；`pnpm check` 29/29，`--dry-run` 不落盘）

- [ ] `package.json`（`collect` / `check`）、`src/config.js`（路径指向 `site/src/content/articles` 与 `site/src/assets/mods/`）
- [ ] `data/sources.json` 源注册表（层级、入口 URL、窗口大小、启用开关）
- [ ] `src/state.js` 读取/原子写入 `state.json`
- [ ] 3DM MOD 站列表页 + 详情页抓取适配器，候选窗口默认前 20
- [ ] 名称匹配 + 别名兜底，过滤无法关联已收录游戏的 mod
- [ ] `src/index.js --dry-run` 输出候选报告，不写文章、不写 state
- [ ] `scripts/commit-collection.sh`：PAT 校验 + 定点 `git add`
- [ ] `node --test` 覆盖配置路径与 state 读写
