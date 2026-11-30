# 07: mod/trainer 身份解析接入

**What to build:** mod-collector 与 trainer-collector 读 `game-list.json`，把来源站的游戏英文名解析成 appid，再经 game-collector 的 `state.json` 换成站内 slug。trainer 文章在能解析到 slug 时把 `game` 写成 slug，否则保留原始文本；mod-collector 的索引从「仅已发布 `game-*.md`」扩展到「映射 + 已发布条目」。

**Blocked by:** 01

**Status:** resolved

- [x] 来源站英文名可经映射解析到 appid 与站内 slug
- [x] trainer 文章在站内有对应游戏时 `game` 为 slug，站内「所属游戏」可点击
- [x] 站内无对应游戏时保留原始文本，不产生死链
- [x] 同名、系列续作等歧义不自动选择，保留原值并记录
- [x] mod-collector 现有精确/别名/基础名三级匹配不回归
- [x] 解析逻辑有单测覆盖

## Comments

- 2026-11-30：按 `/grill-with-docs` 共识创建。mod-collector 现有匹配在 `tools/mod-collector/src/games.js`；trainer-collector 目前直接把英文名写进 `game`，站点 `getEntry('articles', game)` 按 slug 查找因而链接不上。
- 2026-11-30：已实现，提交 `aa3f2c1`。mod 用映射补强已发布索引；trainer 写入 `gameSlug || gameName`。