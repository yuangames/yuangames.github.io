# 07: 去重与跨源合并

**What to build:** 实现 mod 主键去重与跨源合并，保证同一 mod 多来源并存、重复运行不重复发布。

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] 主键 = `game + 来源站 mod id`
- [ ] 跨源按「游戏 + mod 名 + 作者」匹配合并，新来源追加到 `sources`/`downloadLinks`
- [ ] 内容哈希变化时原地更新，URL 与首次发布日期不变
- [ ] 合并结果输出人工复核清单，误匹配可回退
