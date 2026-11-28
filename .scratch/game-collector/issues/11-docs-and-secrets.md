# 11 文档同步与配置说明

Status: open

Type: task

批次：C

## 内容

- 更新 `tools/game-collector/README.md`：五层译名链、公共翻译接口的配置方式、图片素材优先级。
- 更新 `README.md` 采集器章节与 `.gitignore` 说明。
- 更新 `GLOSSARY.md`：移除或改写「资料来源行」词条（渲染块已删），保留「游戏条目」「采集队列」等既有词条。
- 新建两份 ADR：
  - `docs/adr/0003-chinese-name-resolution.md`：五层降级链、来源标记落库、机译名不入正式词表。
  - `docs/adr/0004-appid-as-game-identity.md`：为何以 appid 为主键而非 sourceId，以及 state 迁移与原地更新策略。
- 在 `.github/workflows/collect.yml` 注入新 Secret，并在 README 列出完整 Secrets 清单：`COLLECTOR_PUSH_TOKEN`（必需）、`COLLECTOR_LLM_*`（可选）、`COLLECTOR_TRANSLATOR_URL`（可选）。

## 影响文件

- `README.md`、`tools/game-collector/README.md`、`GLOSSARY.md`
- `docs/adr/0003-*.md`、`docs/adr/0004-*.md`
- `.github/workflows/collect.yml`

## 验收

- 新成员按 README 即可配齐 Secrets 并理解译名来源层级。
- ADR 记录了取舍与备选方案，而不只是结论。
