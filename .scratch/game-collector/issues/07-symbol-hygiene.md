# 07 发布内容符号规范（emoji 与书名号）

Status: open

Type: task

批次：A

## 内容

- 新增 `src/sanitize.js`：剥离 emoji（含变体选择符 U+FE0F）与「」、『』等中文引号对，并压缩因剥离产生的空白。
- 应用点：正文生成结果、frontmatter 的 title / subtitle / deck / heroAlt / sourceName。
- 三重手段：提示词中明确禁止、生成后机械剥离、剥离后仍异常则回退模板正文并告警。
- i18n 三个语言文件做一次排查，清除现存的书名号与 emoji（若存在）。
- 源码注释与 README 顺手清理，不作硬性验收项。

## 影响文件

- 新增 `tools/game-collector/src/sanitize.js`，修改 `src/article.js`、`src/llm.js`、`src/config.js`
- `workbuddy/src/i18n/*.ts`

## 验收

- 单测断言：含 emoji 与书名号的输入被清除，正文不因此崩。
- 生成的 Markdown 中不含目标字符集（构建前可扫描校验）。
