# 20: 全部 12 篇存量游戏回填

**What to build:** 用独立的一次性任务把当前 12 篇存量游戏全部迁移到新模板，补齐文本字段、翻译和六图。回填保持原有 URL 不变、不产生重复文章，并在合并前输出变更清单供人工抽查。

**Blocked by:** 19: 每日增量更新与失败保护

**Status:** ready-for-human

- [x] 当前 12 篇存量游戏全部纳入回填清单
- [ ] 回填后每篇均符合模板顺序、字段来源和符号规范
- [ ] 每篇均具备封面 1 张、截图 4 张、Logo 1 张及中文 alt
- [ ] 简介来自 `.game_desc` 且带翻译与来源标注
- [ ] 原有 URL 和首次发布日期保持不变，不产生重复文章
- [ ] 回填前输出变更清单，人工抽查记录完整
- [ ] 回填后站点构建通过，游戏库页面无回归

## Comments

- 2026-11-29：回填工具与 12 篇基线输入、11 份来源哈希翻译已提交（`adb95a5`），并合并到集成分支（`82b7cd7`）。12 篇按 appid 去重为 11 款，缺氧重复条目合并到 canonical slug，原 URL 与首次发布日期保留。
- 实时 apply 最终结果：6 款 unchanged 且六图逐张校验通过，5 款 blocked，0 failed；再次 apply 为 0 applied、0 would-update。已迁移 Factorio、Grim Dawn、Kingdoms and Castles、Oxygen Not Included、Pillars of Eternity II: Deadfire、The Witcher 3 Remastered。
- Baldi’s Basics Plus 同时缺少完整推荐配置且 Steam 类型含抢先体验；Mindustry 缺少最低处理器与有效推荐配置；No Man’s Sky、PixARK、RimWorld 缺少有效推荐配置。批准来源只有 Steam 与 byrutgame，未用占位值补全，五款旧稿保持不变。
- 采集器 114/114 测试通过；Astro check 0 错误/警告/提示，build 21 页通过；`git diff --check` 通过。详细证据见 `.scratch/game-collector/backfill/manifest.json` 与 `review.md`。
- 工单未完成：五款来源数据阻塞和“人工抽查记录完整”尚未满足，状态改为 ready-for-human，需维护者补充批准来源或调整验收口径后再处理。
