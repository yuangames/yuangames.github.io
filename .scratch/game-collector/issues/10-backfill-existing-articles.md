# 10 存量采集稿重新生成

Status: open

Type: task

批次：C（依赖 05 到 09 全部完成）

## 内容

- 删除现有 6 篇采集稿及其资源目录：`game-grim-dawn`、`game-no-mans-sky`、`game-the-witcher-3-wild-hunt-remastered`、`game-kingdoms-and-castles`、`game-pillars-of-eternity-2-deadfire`、`game-rimworld`。
- 将 `state.json` 中这 6 条标记为待重发，使新管线按 appid 主键重新生成，URL 保持不变。
- 重新生成后核对：中文名为主标题、英文在副标题、获取途径双按钮、无资料来源行、无获取方式小节、封面为高清素材、无 emoji 与书名号。

## 影响文件

- `workbuddy/src/content/articles/game-*.md`
- `workbuddy/src/assets/games/<slug>/`
- `tools/game-collector/state.json`

## 验收

- 线上 `/games/` 仍是 3 篇且 URL 不变；另外 3 篇视队列进度上线。
- 页面与正文扫描无禁用字符；封面分辨率达标。
