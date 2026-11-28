# 05 中文译名分层解析与词表回写

Status: open

Type: task

批次：A（可独立实施与离线验证）

## 内容

- 把 `src/index.js` 的 `chineseName()` 扩为五层降级链：Steam 官方中文名到 `name-map.json` 的 confirmed 分区到中文维基检索到 LLM 翻译到公共翻译接口。
- 每层命中即停；全部失败时仍需给出中文主标题，不允许退回英文主标题。
- 新增 `nameSource` 字段（`steam` / `map` / `wiki` / `llm` / `translator`），随条目写入 `state.games` 与 `name-map.json`。
- `data/name-map.json` 重构为两个分区：`confirmed`（`steam`、`wiki` 自动写入）与 `pending`（`llm`、`translator` 写入，人工核对后提升）。
- 新增 `src/translate.js`：维基检索（opensearch / search）、LLM 多候选、公共翻译接口三个实现，各自可独立失败。
- 公共翻译层默认关闭，开关来自 `COLLECTOR_TRANSLATOR_URL`；留空即跳过该层。

## 影响文件

- `tools/game-collector/src/index.js`、`src/config.js`、新增 `src/translate.js`
- `tools/game-collector/data/name-map.json`
- `.github/workflows/collect.yml`（注入新 Secret）

## 验收

- 单测覆盖五层各自的命中与失败路径，以及五层全失败时仍产出中文主标题。
- `name-map.json` 中 `pending` 条目不会在后续运行中被当作 confirmed 命中。
- 未配置任何密钥时，链路退化为 Steam + 内置表，流程不中断。
