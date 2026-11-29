# T11 · 存量采集稿重新生成

原始工单：`.scratch/game-collector/issues/11-regenerate-existing-entries.md`
权威规格：`.scratch/game-collector/spec.md`「第二轮：模板调整 / 存量处理」

## 目标

现有全部采集稿按新管线整体重做一遍：中文名为主标题、英文名进副标题、获取途径双按钮、去掉资料来源块与正文获取方式节、封面换成高清素材、全文不含 emoji 与书名号。URL 一律保持不变，站点上不出现新旧两种排版并存；已上线与未上线条目一视同仁。

## 当前事实（已核对）

- 模板侧已完成（工单 06/07 已 resolved）：
  - `src/article.js` 输出 `title: <中文>`、`subtitle: <英文原名>`、`storeLinks`（JSON）。
  - `src/sanitize.js` + `renderArticle()` 对标题/副标题/导语/heroAlt/正文做符号清洗，不合格回退。
  - `GameMeta.astro` 渲染资料区。
- **9 篇旧稿（`game-baldis-basics-plus`、`factorio`、`grim-dawn`、`kingdoms-and-castles`、`mindustry`、`no-mans-sky`、`pillars-of-eternity-2-deadfire`、`rimworld`、`the-witcher-3-wild-hunt-remastered`）工作区已改** title/subtitle/heroAlt，但仍是旧格式：
  - 正文含「获取方式」小节：`grep -l '获取方式' workbuddy/src/content/articles/game-*.md`
  - frontmatter 仍含 `sourceName` / `sourceUrl`
  - `storeLinks` 只有 Steam 一项，缺源站按钮
- 另有 3 篇未入库新稿与重复素材，见 [T13](T13-dedupe-orphan-entries.md)，先清理再重生成，避免边生成边重复。

## 待办

- [ ] 决策重生成方式（二选一）：
  - A. 扩展 `tools/game-collector/src/refresh.js`，支持按当前管线重渲染 frontmatter 并从源站详情页重写正文（可复现、可回归）；
  - B. 逐篇人工整理（9 篇量小，但不可复现）。
- [ ] 删除 frontmatter 的 `sourceName` / `sourceUrl`。
- [ ] `storeLinks` 补齐第二个入口：左 `Steam 商店页`、右 `源站页面`（byrutgame 详情 URL）。
- [ ] 删除正文「获取方式」小节，仅保留概览、介绍、配置需求。
- [ ] 全文跑一遍符号规范（无 emoji、无「」『』）。
- [ ] 保持所有 slug 与 URL 不变。
- [ ] 封面使用高清源（依赖 T05 决策结果）。

## 验收

- [ ] 线上栏目页条目数量与 URL 保持不变。
- [ ] 每篇均符合新模板与符号规范。
- [ ] 封面分辨率达到新链路标准。
- [ ] 重新生成过程不产生重复文章。
- [ ] `cd workbuddy && pnpm check && pnpm lint && pnpm build` 全绿。
