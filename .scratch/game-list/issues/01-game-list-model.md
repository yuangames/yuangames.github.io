# 01: 映射数据模型与读写模块

**What to build:** 新增 `tools/game-collector/src/game-list.js`，定义 `game-list.json` 与 `coming-soon.json` 的读写、校验、原子写入与索引，供三家采集器共用。缺失文件返回空结构而不是抛错；写入走临时文件 + rename，失败恢复旧文件；已有 appid 只更新不删除，下架标 `delisted: true`。

**Blocked by:** None

**Status:** resolved

- [x] 两个文件均有读写函数，文件缺失时返回空结构，不抛错
- [x] 原子写入：临时文件 + rename，失败时旧文件保持原样
- [x] 提供 appid 索引与 nameEn/nameCn 归一化索引（复用 `namemap.js` 的归一化口径）
- [x] 只增不删：重复写入同一 appid 不产生重复条目，`delisted` 标记保留
- [x] 非法 JSON 或字段类型错误时整轮显式失败，不静默清空
- [x] 单测覆盖：读写、缺失、损坏文件、重复写入、原子失败回滚

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。数据模型见 `spec.md`「数据模型」。
- 2026-11-30：已实现 `src/game-list.js` + `test/game-list.test.js`（11 项），提交 `0eea660`。