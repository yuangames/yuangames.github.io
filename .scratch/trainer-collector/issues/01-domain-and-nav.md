# 01: 领域模型与站点导航

**What to build:** 新增「修改器」栏目与导航，明确与 MOD 的边界；更新 GLOSSARY 与新增 ADR-0007。

**Blocked by:** None

**Status:** resolved（21a3928）

- [ ] `GLOSSARY.md` 新增「修改器条目」术语
- [ ] 新增 `docs/adr/0007-trainer-content-boundary.md`
- [ ] `site/src/content/desks.json` 新增 `trainers`（order 4，后续顺延）
- [ ] `site/src/config.ts` 主导航在 MOD 右侧加入「修改器」→ `/trainers`
- [ ] `site/src/i18n/{zh-CN,en,ko}.ts` 增加 trainers 文案
- [ ] `pnpm check && pnpm build`
