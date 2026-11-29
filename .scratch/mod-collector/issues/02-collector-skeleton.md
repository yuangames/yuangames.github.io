# 02: mod-collector 骨架与配置

**What to build:** 新建独立 `tools/mod-collector/` 包，落地配置、源注册表、state 幂等与 `--dry-run` 演算入口，复用 game-collector 的目录与提交脚本思路。

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] `package.json`（`collect` / `check` 脚本）、`src/config.js`（路径指向 `site/src/content/articles` 与 `site/src/assets/mods/`）
- [ ] `data/sources.json` 源注册表（层级、入口 URL、窗口大小、启用开关）
- [ ] `src/state.js`：读取/原子写入 `state.json`，结构与 spec 的 `mods` 映射一致
- [ ] `src/index.js`：`--dry-run` 只演算不落盘，输出候选报告
- [ ] `scripts/commit-collection.sh`：PAT 校验 + 定点 `git add`（articles、assets/mods、state.json）
- [ ] `node --test` 覆盖配置路径与 state 读写
