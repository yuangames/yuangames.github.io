# game-collector Secrets 与变量清单

适用于仓库根 `.github/workflows/collect.yml` 的游戏库定时采集。配置位置为 **Settings → Secrets and variables → Actions**。本文只记录名称、用途和权限，不包含任何真实值；不得在日志、提交或验收记录中输出 PAT 或 API 密钥。

## Secrets

| 名称 | 必需性 | 用途与失败语义 |
| --- | --- | --- |
| `COLLECTOR_PUSH_TOKEN` | 正式运行必需 | 用于把文章、图片与 `state.json` 推送到 `main`，并由 PAT 身份触发 `Deploy to GitHub Pages`。推荐 classic PAT 的 `repo` 权限（至少仓库 Contents: Read and write）。为空或 PAT 推送失败时，`Commit and push` 必须非零退出；禁止回退 `GITHUB_TOKEN` 后假报成功，也不得回显令牌。反馈 workflow 也复用该 PAT 派发 `repository_dispatch`（触发采集器与 `deploy.yml`）并推送配额等状态文件。 |
| `COLLECTOR_TRANSLATOR_URL` | 正式运行必需 | 免费公共翻译接口地址（MyMemory 表单式或 LibreTranslate JSON 式）；简介翻译与兜底译名都走它。未配置时采集器启动即失败；接口返回 401/402/403 时整轮失败并触发失败通知；当日额度用尽时提前结束本轮并保留已完成结果，不静默产出 0 条。 |

免费公共接口按单次查询长度切块（默认不超过 480 字符），配额与限流由服务方决定。译文按来源段落哈希缓存在 `state.json` 的 `translations` 字段，相同简介跨轮复用；额度用尽时错误处理是提前结束并保留已完成部分，不回退俄文或原创模板正文。Steam 公开商店接口与官方素材不需要 API 密钥。

## Variables

| 名称 | 默认 | 说明 |
| --- | --- | --- |
| `COLLECTOR_LIMIT` | `20` | 未显式传分项额度时的总上限，按对半分为新增与刷新各 10；正整数。 |
| `COLLECTOR_ADD_LIMIT` | `10` | 单轮新增上限，独立于刷新额度；设为 0 即本轮不新增。 |
| `COLLECTOR_REFRESH_LIMIT` | `10` | 单轮刷新已发布条目上限，独立于新增额度；设为 0 即本轮不刷新。 |
| `COLLECTOR_MAPPING_PAGES` | `all` | Steam 发售列表扫描页数；`all`/`0` 表示不限页，整页 appid 都已收录时停止（单页 100 条）。 |
| `COLLECTOR_MAPPING_REFRESH_LIMIT` | `40` | 单轮回补条目上限，与 30 天回补周期配对。 |
| `COLLECTOR_MAPPING_ENRICH_LIMIT` | `20` | 单轮补齐游民条目英文名的上限。 |
| `COLLECTOR_MAPPING_JITTER_MS` | `300` | 映射请求间隔的随机抖动上限（毫秒），叠加在 1200 毫秒基线上。 |
| `COLLECTOR_IMAGE_REPO_BUDGET` | `500MB` | 游戏图床累计预算；批量补库可由 `tools/ci/batch-collect.mjs` 上调。 |

`COLLECTOR_LIST_PAGES`（默认 `8`）控制列表页扫描深度：`all`/`0` 表示不限页，逐页按游戏名/ID 去重，一直翻到最后一页；正整数表示固定页数。日常定时任务用默认小窗口只扫新内容，批量补库由 `tools/ci/batch-collect.mjs` 显式传 `all`。可在本地或作为同名 Actions 仓库变量设置；它不是 Secret。

## 游戏基础映射

`data/game-list.json`、`data/coming-soon.json` 与 `data/name-map.json` 随采集任务一起提交，**不需要新增密钥**。数据来自 Steam 商店公开接口与游民星空公开页面；Steam 请求约 1 req/s、失败指数退避，游民快照失败时保留旧映射并在日志中记录原因，不阻断游戏条目发布。

## 部署链路验收

1. `Collect games` 每日 UTC 16:17 运行，也可手动触发；dry-run 不写文章、图片或 `state.json`。
2. 正式运行先通过质量门与站点构建，再以 PAT 推送 `main`。
3. PAT 推送必须触发 `Deploy to GitHub Pages`；`GITHUB_TOKEN` 产生的推送不会触发新的工作流，不能作为成功回退。
4. 端到端通过需核对 Collect run 的提交 HEAD、同一 HEAD 的成功 Pages run，以及线上页面和图片的 HTTP 响应。只有 Collect 成功、没有对应 Pages 部署时，发布链路仍未验收。
