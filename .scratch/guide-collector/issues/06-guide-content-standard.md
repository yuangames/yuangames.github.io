# 06: 攻略内容规范落档

**What to build:** 一份《攻略内容规范》作为后续所有攻略稿件的唯一模板来源，写明 frontmatter 与正文章节骨架、图片来源与来源行的处理口径、以及质量门的判定标准；README 增补「攻略采集」章节指向它。

**Blocked by:** None (can start immediately)

**Status:** resolved（0487569；docs/guides-template.md + README 攻略采集章节；文件名约定已于 4d55ea7 校正为 <series>-<n>.md）

- [ ] `docs/guides-template.md` 包含完整 frontmatter 模板（含 `series` / `page` / `sourceLine` 与游戏信息字段）
- [ ] 固定正文章节骨架：导语 → 游戏信息与版本说明 → 前期准备与系统要点 → 主线流程分节 → 收集要素与支线 → 常见问题 → 资料来源行
- [ ] 写明图片来源仅限 Steam 官方素材、`heroCredit` 中性文案、来源行纯文本无链接
- [ ] 写明质量门阈值与 `--force` 旁路规则
- [ ] README 增加「攻略采集」一节，说明与游戏库采集的差异、运行命令与环境变量
- [ ] slug 命名约定：与游戏库既有 slug 对齐，便于按系列聚合与互链
