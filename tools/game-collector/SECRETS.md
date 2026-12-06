# game-collector Secrets 与变量清单

适用于仓库根 `.github/workflows/collect.yml` 的游戏库定时采集。配置位置为 **Settings → Secrets and variables → Actions**。本文只记录名称、用途和权限，不包含任何真实值；不得在日志、提交或验收记录中输出 PAT 或 API 密钥。

## Secrets

| 名称 | 必需性 | 用途与失败语义 |
| --- | --- | --- |
| `COLLECTOR_PUSH_TOKEN` | 正式运行必需 | 用于把文章、图片与 `state.json` 推送到 `main`，并由 PAT 身份触发 `Deploy to GitHub Pages`。推荐 classic PAT 的 `repo` 权限（至少仓库 Contents: Read and write）。为空或 PAT 推送失败时，`Commit and push` 必须非零退出；禁止回退 `GITHUB_TOKEN` 后假报成功，也不得回显令牌。反馈 workflow 也复用该 PAT 派发 `repository_dispatch`（触发采集器与 `deploy.yml`）并推送配额等状态文件。 |
| `COLLECTOR_LLM_BASE_URL` | 自动翻译简介时必需 | OpenAI 兼容接口地址；采集器在其后追加 `/chat/completions`。 |
| `COLLECTOR_LLM_API_KEY` | 自动翻译简介时必需 | 上述接口的密钥，仅作为请求凭据使用，不得输出。 |
| `COLLECTOR_LLM_MODEL` | 自动翻译简介时必需 | 上述接口使用的模型名称。 |
| `COLLECTOR_TRANSLATOR_URL` | 可选 | 公共译名服务地址；留空即关闭该降级层，不影响其他中文名来源。 |

`COLLECTOR_LLM_BASE_URL`、`COLLECTOR_LLM_API_KEY`、`COLLECTOR_LLM_MODEL` 必须齐备才能自动翻译 `.game_desc`。缺失时，需要新简介的条目进入待审，保留旧内容；不得回退为原创模板正文。接口返回 401/402/403（密钥失效、余额不足或权限问题）时整轮采集显式失败并触发失败通知，不静默产出 0 条。该接口同时可作为中文译名的可选辅助层，但简介翻译不因“译名层可选”而跳过。

Steam 公开商店接口与官方素材不需要 API 密钥。

## Variables

| 名称 | 默认 | 说明 |
| --- | --- | --- |
| `COLLECTOR_LIMIT` | `20` | 单轮最多新增或更新篇数；正整数。每日仍扫描 TOP 250 与配置窗口内全部列表页；已发布条目每轮刷新，未发布候选的深度解析不超过剩余额度。 |
| `COLLECTOR_MAPPING_PAGES` | `3` | 每日映射扫描 Steam 发售列表的页数（单页 100 条）。 |
| `COLLECTOR_MAPPING_REFRESH_LIMIT` | `200` | 单周回补条目上限。 |
| `COLLECTOR_MAPPING_ENRICH_LIMIT` | `20` | 单轮补齐游民条目英文名的上限。 |

`COLLECTOR_LIST_PAGES`（默认 `8`）控制每轮列表页扫描深度，可在本地或作为同名 Actions 仓库变量设置；它不是 Secret。

## 游戏基础映射

`data/game-list.json`、`data/coming-soon.json` 与 `data/name-map.json` 随采集任务一起提交，**不需要新增密钥**。数据来自 Steam 商店公开接口与游民星空公开页面；Steam 请求约 1 req/s、失败指数退避，游民快照失败时保留旧映射并在日志中记录原因，不阻断游戏条目发布。

## 部署链路验收

1. `Collect games` 每日 UTC 16:17 运行，也可手动触发；dry-run 不写文章、图片或 `state.json`。
2. 正式运行先通过质量门与站点构建，再以 PAT 推送 `main`。
3. PAT 推送必须触发 `Deploy to GitHub Pages`；`GITHUB_TOKEN` 产生的推送不会触发新的工作流，不能作为成功回退。
4. 端到端通过需核对 Collect run 的提交 HEAD、同一 HEAD 的成功 Pages run，以及线上页面和图片的 HTTP 响应。只有 Collect 成功、没有对应 Pages 部署时，发布链路仍未验收。
