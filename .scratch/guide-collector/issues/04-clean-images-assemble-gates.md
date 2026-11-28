# 04: 清洗、配图、组装与质量门

**What to build:** 把抓到的一页清洗成可发布的 Markdown 正文（保留原文句子，去掉站名、外链与水印），配上 Steam 官方素材图，按统一模板组装成 frontmatter 齐备的多页稿件，并用一组硬指标决定放行还是跳过。

**Blocked by:** 03

**Status:** resolved（c3c3a79；清洗/配图/组装/门禁/回滚均有离线测试）

- [ ] HTML→Markdown 清洗：保留原文句子的措辞，去除第三方站名、所有外链、水印文本
- [ ] 图片统一取自 Steam 官方素材，下载压缩后入 `src/assets/guides/`；不使用源站图
- [ ] `heroCredit` 填中性文案（如「实机画面 · 本站整理」），不出现任何站名与链接
- [ ] 复用现有 GameMeta 字段（developer / publisher / releaseDate / genres / platforms / storeLinks）与游戏库条目互链
- [ ] LLM 只生成 `deck`、`tags`、`heroAlt` 与分节标题规范化，不改动正文措辞；LLM 不可用时回退模板
- [ ] 文末追加**资料来源行**（纯文本站名，无链接），写入 `sourceLine` 字段并在正文末尾呈现
- [ ] 质量门：全系列正文合计 ≥3000 字且单页 ≥400 字；h2 分节 ≥5；配图 ≥8 张且第 1 页必有封面；无残留站名/外链/水印；frontmatter 通过 schema
- [ ] `--force` 命中时绕过全部门槛，并在 `state.json` 标记 `forced: true`
- [ ] 任一页失败只跳过该系列并记录原因
- [ ] 离线单测覆盖：清洗、门禁判定、frontmatter 组装
