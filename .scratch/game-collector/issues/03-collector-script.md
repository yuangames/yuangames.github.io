# 03 采集脚本

Status: resolved

Type: task

## 内容

- 新建独立目录 `tools/game-collector`（Node ESM + cheerio）。
- 抓取列表与详情、Steam 元数据与图片、图片压缩入库、LLM 正文（模板兜底）、`state.json` 去重、旧→新排序与限额、生成 Markdown。

## 验收

- 手动运行可产出至少 1 篇文章；重复运行不重复发帖。
- Steam 不可达时回退且不中断。
