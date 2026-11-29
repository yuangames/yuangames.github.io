# 08: 质量门与增量更新

**What to build:** 落实 spec 第 7 节质量门与失败语义，保证不落盘残缺条目。

**Blocked by:** 04, 05, 06, 07

**Status:** ready-for-agent

- [ ] 必填字段齐全：`title` / `game` / `modAuthor` / `sourceName` / `sourceUrl` / `downloadLinks`
- [ ] `game` 指向的游戏条目存在；`downloadLinks` 合规
- [ ] 封面存在且为本地 WebP；简介非空并标注来源
- [ ] 连续 3 次失败转放弃清单并记录原因；已有条目缺项保留旧内容并重试
- [ ] `state.json` 原子写入并与文章、图片同批提交
