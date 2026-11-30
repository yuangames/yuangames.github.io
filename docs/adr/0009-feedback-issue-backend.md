# ADR-0009：反馈以 GitHub Issue 为唯一真相源，站点静态生成、Actions 回写结果

## Context

读者需要对游戏资料、模组、攻略与站点本身提交反馈。站点是纯静态的 Astro 站，构建期不读 `tools/`（见 [ADR-0008](0008-game-mapping-source-and-identity.md)），没有可承载写入的后端。反馈既要能让读者低门槛提交，又要能在 `/feedback` 页公开展示反馈结果，还不能为反馈单独引入一套服务端与数据库。

GitHub 已提供预填 URL 建单、标签、评论与 Issues API，且仓库已有 Actions 与 `COLLECTOR_PUSH_TOKEN`；反馈处理又需要触发既有采集器并回写结论，天然适合放在仓库内的工作流里。

## Decision

- **反馈条目**以 GitHub Issue 为唯一真相源：站点**反馈入口**用预填 URL 跳转到 GitHub 创建 Issue，正文首行带隐藏标记 `<!-- feedback-form:v1 -->` 与固定字段；标签为 `feedback` 加状态标签（`feedback:processing` / `feedback:done` / `feedback:failed` / `feedback:skipped`）。
- 站点保持静态：`/feedback` 构建期用令牌读取带 `feedback` 标签的 Issue 及每条的**反馈结果**评论，静态渲染列表；读取失败时降级为空列表加提示，不阻断构建。
- `feedback.yml` 订阅 `issues.opened` / `issues.labeled`，串行处理：幂等检查 → 解析 marker 与字段 → 配额（每日最多 3 次采集触发、30 分钟冷却）→ 按类型派发对应采集器 → 轮询运行 → 对比快照判定结果 → 回写状态标签与带前缀 `<!-- feedback-result:v1 -->` 的结果评论 → 触发 `deploy.yml` 重建 `/feedback`。
- 反馈中的游戏选择只消费采集器生成的 `site/src/data/game-index.json` 投影；站点运行期与构建期都不直接读 `tools/`。
- 复用 `COLLECTOR_PUSH_TOKEN`（classic PAT，`repo` scope）派发 `repository_dispatch` 与推送；不使用需要 `workflow` scope 的 `workflow_dispatch`。

## Considered Options

- 预填 URL、不设服务端代理：采用。站点维持纯静态，提交动作交给 GitHub，零后端与密钥托管成本；代价是提交者必须有 GitHub 账号且会跳转离开站点，提交内容在进入 Issues 前无法在站内拦截或校验。
- 自建服务端 / 代理代建 Issue：淘汰。需要新增后端、部署与令牌保管，违背静态站点边界，也带来额外的攻击面与运维成本。
- Issue 即列表：采用。`/feedback` 直接以带 `feedback` 标签的 Issue 作为列表数据源，标签与评论即状态与结果，无需额外同步。
- 另存仓库 JSON 快照：淘汰。会出现第二个真相源，需要维护写回与一致性，且 Issue 与快照可能不一致。
- 站点投影：采用。采集器在每轮更新映射时生成 `site/src/data/game-index.json`，站点只读该文件，延续 ADR-0008 的边界。
- 直接读 `tools/`：淘汰。会让站点构建依赖采集器目录与运行期环境，破坏离线构建与既有边界。

## Consequences

- Issue 成为契约：标签名、表单 marker 与结果前缀一旦变更，站点解析与工作流都要同步；删除或编辑 Issue 会直接影响 `/feedback` 展示。
- 预填 URL 没有频率与内容限制，垃圾反馈只能靠 workflow 侧配额与人工治理；配额状态放在 `tools/feedback/state.json` 并随仓库提交。
- `/feedback` 构建期依赖令牌与网络，失败时页面为空并提示，可能出现“Issue 已存在但站点尚未显示”的短窗口；结果展示依赖后续 deploy。
- 反馈处理是异步的：从提交到采集器回写需要一次 `repository_dispatch` 与一次部署，不是即时生效。
- 回写链路依赖 `COLLECTOR_PUSH_TOKEN` 的 `repo` 权限与 `repository_dispatch` 可用性，令牌轮换或权限收缩会同时影响采集与反馈两条链路。
