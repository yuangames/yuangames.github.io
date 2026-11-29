# 10: 首批验收与文档落档

**What to build:** `/mods` 出现首批真实条目，文档与实现一致，构建与测试全绿。

**Blocked by:** 07, 09

**Status:** resolved（f2a45bf；150 测试全绿，构建 52 页，dry-run 冒烟通过，文档与实现一致）

- [ ] `docs/mods-template.md` 与实现一致
- [ ] GLOSSARY 术语（模组条目、下载信息）与 ADR-0006 与实现一致
- [ ] README 采集状态表与内容状态更新
- [ ] 手动触发发布至少一条 mod，重复运行不重复发布
- [ ] 下载信息分组展示、无违禁入口；无图 mod 被跳过
- [ ] `pnpm check && pnpm build` 与采集器测试全绿
