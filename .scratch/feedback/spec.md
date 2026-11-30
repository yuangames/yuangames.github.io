# 游戏反馈入口 · 规格

状态：已实现，7 张工单全部 resolved；代码审查修复见 `b68bb25`，上线后修复见 `086ad01`（game-index 端点按站点根解析）与 `0edb741`（构建期显式传 `GITHUB_TOKEN`）。

相关决策见 [ADR-0008](../../docs/adr/0008-game-mapping-source-and-identity.md)（站点构建期不读 `tools/`）与新增 [ADR-0009](../../docs/adr/0009-feedback-issue-backend.md)。

## 目标

读者在站点任意页面通过**反馈入口**（悬浮按钮 + 抽屉）提交一条**反馈条目**（目标游戏 + 类型 + 建议内容），站点用**预填 URL** 在 GitHub 创建 Issue；Actions 处理流程派发对应采集器、回写**反馈结果**（状态标签 + 结果评论），`/feedback` 页静态展示最近反馈与结果。

## 架构

- 站点纯静态，无后端。Issue 用预填 URL 创建：`https://github.com/yuangames/yuangames.github.io/issues/new?title=<encoded>&body=<encoded>&labels=feedback`；「自动」= 一键确认，提交者需 GitHub 账号。
- **Issue 是唯一真相源**。站点构建期用 `GITHUB_TOKEN` 读 `feedback` 标签 issue 与最新结果评论，静态生成 `/feedback`；读取失败渲染空列表 + 提示，**不阻断构建**。
- 复用现有 `COLLECTOR_PUSH_TOKEN`（classic PAT，`repo` scope）派发 `repository_dispatch`、推送 pending、触发部署。`workflow_dispatch` 需要 `workflow` scope，**不要使用**。
- `deploy.yml` 订阅 `repository_dispatch: types: [feedback]`；四个采集器各自订阅自己的事件类型（`feedback-collect` / `feedback-guides` / `feedback-mods` / `feedback-modifiers`）。反馈流程按类型派发，只有对应采集器与部署响应，避免一次反馈触发全部采集器。
- 站点不读 `tools/`：由采集器生成 `site/src/data/game-index.json` 投影（工单 02）。

## 反馈条目数据契约

### Issue 模板 `.github/ISSUE_TEMPLATE/feedback.md`

正文首行隐藏标记 `<!-- feedback-form:v1 -->`，随后固定字段（`###` 小节，字段名与对齐空格固定）：

```
<!-- feedback-form:v1 -->
### 游戏            Factorio（异星工厂）
### 游戏 appid      526870
### 游戏页面        game-factorio
### 游戏英文名      Factorio
### 反馈类型        游戏资料
### 建议中文名      （可选）
### 建议英文名      （可选）
### 反馈内容        ...
```

- 值 trim；`游戏 appid` / `游戏页面` 自由输入时留空。
- `反馈类型` 取值：`游戏资料` / `模组` / `修改器` / `攻略` / `站点问题` / `其他`。
- 标签：`feedback` + 状态 `feedback:processing` / `feedback:done` / `feedback:failed` / `feedback:skipped`。

### 解析模块 `tools/feedback/src/parse.js`

- `MARKER = '<!-- feedback-form:v1 -->'`、`RESULT_MARKER = '<!-- feedback-result:v1 -->'`。
- `hasMarker(body)`、`parseFeedbackBody(body)` → `{ game, appid, slug, nameEn, type, suggestedNameCn, suggestedNameEn, content }`；无 marker 返回 `null`。
- `TYPE_TO_WORKFLOW`：`游戏资料 → collect`、`模组 → collect-mods`、`修改器 → collect-modifiers`、`攻略 → collect-guides`、`站点问题 / 其他 → null`。
- `buildIssueTitle(entry)` = `[反馈] <类型> · <游戏名>`。
- `buildIssueBody(entry)` 按上面模板渲染。

### 结果评论

固定前缀 `<!-- feedback-result:v1 -->`，其后为结论正文。站点取该 issue 最新一条含前缀的评论。

## 游戏索引投影（工单 02）

采集器在 `updateMapping` 后生成 `site/src/data/game-index.json`：

```json
[
  { "appid": "526870", "slug": "game-factorio", "nameCn": "异星工厂", "nameEn": "Factorio", "releaseDate": "2016-02-25" }
]
```

- 只取 `game-list.json`（不含 `coming-soon.json`），过滤 `delisted: true`。
- `slug` 从 `state.json` 按 appid 查已发布条目；无页面为空串 `""`。
- 按 appid 数值升序。
- 新增 `config.paths.siteData.gameIndex`；`commit-collection.sh` 的 `git add` 增加 `site/src/data/game-index.json`。
- 站点端点 `site/src/pages/game-index.json.js` 读取并返回。

## 站点反馈入口（工单 03）

- `src/components/common/FeedbackWidget.astro`：悬浮按钮 + 原生 `<dialog>`，挂进 `src/layouts/Base.astro`；右下角方形、实底强调色、`--radius: 0`、无阴影、`z-index` 低于 sticky header（header 为 `z-40`，用 `z-30`）。
- **ARIA combobox**（不用原生 `<datalist>`）：匹配中文名/英文名/appid（归一化忽略大小写与标点）；选项显示「中文名 · 英文名」+ appid + 有页面/无页面；最多渲染 50 条；↑↓/Enter/Esc；允许自由输入。
- 打开时懒加载 `/game-index.json`，失败时仍可自由输入。
- 字段：游戏（combobox）、反馈类型（select）、建议中文名、建议英文名、反馈内容（textarea）。
- 提交前提示内容会公开在 GitHub Issues 与本站；提交跳转预填 URL。
- i18n：`src/i18n/{zh-CN,en,ko}.ts` 增加反馈文案键。
- 360px 不破版，WCAG（focus ring、对比度、aria）。

## /feedback 列表页（工单 04）

- `site/src/pages/feedback.astro` → `/feedback`。
- 构建期用 `GITHUB_TOKEN`（env `GITHUB_TOKEN`，或 `FEEDBACK_GITHUB_TOKEN`）请求
  `GET /repos/yuangames/yuangames.github.io/issues?labels=feedback&state=all&sort=created&direction=desc&per_page=100`，
  再对每个 issue 取评论 `GET /repos/yuangames/yuangames.github.io/issues/{n}/comments?per_page=100`，找最新含结果前缀的评论。
- 展示：状态（由标签映射）、游戏名、类型、提交时间、结果摘要、GitHub 链接。
- 失败（无 token / 网络 / 非 200）→ 空列表 + 提示，不抛错。
- `nav.footer` 增加「反馈」链接。

## 处理流程 `.github/workflows/feedback.yml`（工单 06）

触发 `issues.opened` / `issues.labeled`，条件含 `feedback` 标签；全局串行 `concurrency: feedback`。

1. 幂等：已有状态标签或结果评论 → 退出。
2. 解析 marker 与字段；无 marker → 打 `feedback:skipped` + 评论说明并退出。
3. 配额：读 `tools/feedback/state.json`，每日最多 3 次采集触发、30 分钟冷却；超限 → `feedback:skipped` + 评论「已登记，将在下一轮定时采集后更新」。
4. 打 `feedback:processing`，记录配额。
5. 类型→采集器：`游戏资料→collect`、`模组→collect-mods`、`修改器→collect-modifiers`、`攻略→collect-guides`、`站点问题/其他→不触发`（直接 `feedback:done` + 评论）。
6. 快照目标：记录 `site/src/content/articles/<slug>.md`（有页面）与 `game-list.json` 中该 appid 条目在当前 SHA 的内容。
7. 用 PAT 调 `POST /repos/{owner}/{repo}/dispatches`，`event_type` 按类型选择（`feedback-collect` / `feedback-mods` / `feedback-modifiers` / `feedback-guides`），payload 带 issue 编号与游戏标识。
8. 轮询 `gh run list --workflow <file> --event repository_dispatch --limit 5` 找到本轮 run，`gh run watch`，超时 60 分钟；失败 → `feedback:failed`。
9. 结果判定：`git fetch origin main` 后对比快照与 `origin/main` 的页面文件/映射条目；输出 `page-updated` / `mapping-updated` / `none`。
10. 中文名纠错：采集完成后写 `name-map.json` 的 `pending[nameKey(nameEn)] = suggestedNameCn` 并推送（有建议且 nameEn 非空）；英文名纠错只写进结果评论。
11. 打 `feedback:done` + 结果评论（含前缀）。
12. 触发 `deploy.yml`（`repository_dispatch`，event_type `feedback`），让 `/feedback` 重建。

### 配额状态 `tools/feedback/state.json`

```json
{ "comment": "反馈处理配额：每日最多 3 次采集触发，30 分钟冷却", "date": "", "count": 0, "lastTriggeredAt": "" }
```

- 跨天重置 `count`；每次实际派发采集器前递增并推送。

### 测试模块

`tools/feedback/src/{parse,quota,result}.js` + `test/*.test.js`（`node --test`），覆盖解析、配额、结果判定、pending 写入。

## 工单

| 工单 | 标题 | 阻塞 |
| --- | --- | --- |
| 01 | 反馈数据契约、issue 模板与标签 | 无 |
| 02 | 游戏索引投影（采集器 → `site/src/data/game-index.json`） | 无 |
| 03 | 站点反馈入口（悬浮按钮 + ARIA combobox + `/game-index.json` 端点） | 02 |
| 04 | `/feedback` 列表页（构建期读取 + 降级） | 01 |
| 05 | 采集器与部署的 `repository_dispatch` 接入 | 无 |
| 06 | 反馈处理 workflow（解析/配额/派发/等待/回写） | 01、05 |
| 07 | 文档、术语、ADR 与验收 | 02–06 |

## 验收

- 三个采集器 `npm run check` 全绿；`site` 的 `pnpm check` 0 错误（`pnpm build` 交 CI）。
- 反馈 workflow 的解析、配额、结果判定、pending 写入有单元测试。
- 端到端：用预填 URL 创建一个真实测试 issue → 观察 `feedback.yml` → 确认对应采集器被派发、标签与结果评论写入、`/feedback` 页重建后展示该条与结果。
- 合并推送后核对同 SHA 的 Pages 部署成功。

## 关键文件

- 站点：`site/src/layouts/Base.astro`、`site/src/config.ts`、`site/src/pages/`（`search-index.json.js` 可参考端点写法）、`site/src/content.config.ts`、`site/src/i18n/`、`site/AGENTS.md`
- 采集器：`tools/game-collector/src/{mapping,game-list,index,config}.js`、`tools/game-collector/data/game-list.json`、`tools/game-collector/state.json`、`tools/game-collector/scripts/commit-collection.sh`
- 工作流：`.github/workflows/{collect,collect-guides,collect-mods,collect-modifiers,deploy}.yml`
- 文档：`GLOSSARY.md`、`docs/adr/0008-game-mapping-source-and-identity.md`、`docs/agents/`

## 环境与坑（本机）

- Windows Git Bash；pnpm 10.34.5；Node 22/24。四个工具目录各自独立安装：`pnpm install --frozen-lockfile --prefer-offline`。
- pnpm 安装会生成带 `allowBuilds` 的 `pnpm-workspace.yaml` 工件；**不要提交**。已跟踪的 `tools/trainer-collector/pnpm-workspace.yaml` 被改动时还原。
- Node 在本机证书校验失败：调用真实 Steam/游民接口的脚本用 `NODE_TLS_REJECT_UNAUTHORIZED=0`；curl 需要 `--ssl-no-revoke`。
- `site` 的 `pnpm build` 在本机会因 `cdn.jsdelivr.net`（字体）被重置而失败，属环境限制；`pnpm check` 正常，构建交由 CI 验证。
- 推送：本机认证账号 `janycode` 已有协作者写权限；远端是 https。
- `gh` CLI 可用且已登录；创建标签用 `gh label create`。
