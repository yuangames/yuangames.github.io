# 02: trainer-collector 骨架与 flingtrainer 适配器

**What to build:** 新建 `tools/trainer-collector`，实现 flingtrainer 列表/详情解析、从旧到新排序、每轮 10 条上限、state 去重。

**Blocked by:** 01

**Status:** resolved（21a3928、f28e842）

- [ ] `package.json` / `src/index.js` / `src/config.js` / `src/state.js`
- [ ] `src/channels/flingtrainer.js` 列表与详情适配器
- [ ] 解析 `publishedAt`、游戏名、作者、版本、选项数、头图、详情页 URL
- [ ] 违规候选写入 `abandoned`
- [ ] `pnpm --dir tools/trainer-collector check`
