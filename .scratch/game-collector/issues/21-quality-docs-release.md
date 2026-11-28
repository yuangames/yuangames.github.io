# 21: 质量门、文档与部署收口

**What to build:** 让整条游戏库流水线可以放心地交给下一位维护者。采集、解析、翻译、图片、身份迁移、增量更新和存量回填都有自动化验证；文档、术语和 Secrets 清单与最终行为一致，发布前质量门全部通过。

**Blocked by:** 20: 全部 12 篇存量游戏回填

**Status:** ready-for-human

- [ ] 关键解析、翻译、图片、身份迁移、增量更新和回填路径均有测试覆盖且全部通过
- [x] `pnpm check && pnpm build` 通过
- [ ] 页面在桌面与 360px 宽度下无布局回归
- [x] README、模板规范、术语表和 Secrets 清单与最终行为一致
- [x] GitHub Actions 的定时、限额、失败诊断和部署链路有验收记录
- [x] 13–21 号工单的完成状态与验收结果一致
- [ ] 工单 20 的 5 款来源阻塞与人工抽查已完成
- [ ] 新工作流取得 PAT 推送、同 HEAD Pages 部署与线上 HTTP 的端到端成功证据

## Comments

- 2026-11-29：文档实现已同步每日完整扫描、UTC 16:17、默认 10 次发布/更新、TOP 250 或 ≥8GB 候选、候选可发布但分类为“3A 候选”、正式 3A 仅白名单/人工确认、正式发售 PC、免费不额外排除、`.game_desc` 翻译边界、六图本地 WebP、Steam 评分硬必填、appid 主键、原子发布/state 写入与 PAT 失败语义；Secrets 清单见 `tools/game-collector/SECRETS.md`。
- 2026-11-29：已在既有 `.scratch/game-collector/backfill/review.md` 记录 6 篇新模板页面的 DOM/HTTP 回归、36 张 `image/webp`、真实 Actions 工作流/运行/提交证据、Gold Mining Simulator 与 Undertale 两款旧模板缺 Logo 的竞态新增，以及新工作流的预期部署链路。内置浏览器面板未打开，桌面/360px 截图无法取得，视觉项保持未完成。
- 2026-11-29：13–19 号工单已 resolved；20 因 5 款批准来源缺配置/抢先体验且人工抽查未完成，仍为 `ready-for-human`。21 完成文档与现有证据验收，但受 20 的未完成项及端到端部署证据阻塞，改为 `ready-for-human`，不得以“13–21 全部 resolved”虚假关闭。
- 2026-11-29：本次复跑采集器测试为 118/119，唯一失败为 `collector.test.js` 的“旧 sourceId 状态按发布记录 appid 平滑迁移且保留 URL 进度”；代码/工作流由另一代理独立处理，本文档代理未修改实现或测试。Astro check（45 文件，0 错误/警告/提示）与 build（23 页）通过。
