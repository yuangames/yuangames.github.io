# 09 图片高清链路

Status: open

Type: task

批次：B（与 08 并行，互不依赖）

## 内容

- 封面素材改为按序尝试：Steam `capsule_616x353`、Steam `library_hero`、源站详情页封面、Steam `header`。
- 每一层先确认 URL 可用再下载，避免把 404 页面当图；由现有 `http.js` 的重试能力承载。
- 从 Steam 素材 URL 推导同目录高清规格时，只做确定性替换（尺寸令牌、文件名），不拼接猜测路径。
- 压缩上限 `maxWidth` 由 1600 提到 1920；单张 300KB 与累计 300MB 预算不变。
- 配图继续用 Steam 截图的 1920x1080 规格，不再被 1600 截断。

## 影响文件

- `tools/game-collector/src/images.js`、`src/config.js`
- `tools/game-collector/src/steam.js`（补 `capsule_616x353` / `library_hero` 字段）

## 验收

- 实测已知条目：封面长边不低于 616px，且非 231x87。
- 某一层 404 时自动降到下一层，不中断发布。
- 离线单测覆盖尺寸令牌替换逻辑。
