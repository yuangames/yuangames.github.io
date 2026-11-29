# Collect Modifier 采集定时任务 · 规格

状态：待实施。

## 目标

新增独立栏目「修改器」（id: `trainers`，路由 `/trainers`），并新增 GitHub 定时任务 `Collect Modifier`，每天从 flingtrainer.com 采集修改器信息与下载入口，按发布日期从旧到新、每轮最多发布 10 条。

## 决策记录（访谈定稿）

| # | 决策 |
| --- | --- |
| Q1 | 内容边界：只收免费下载、无需激活；禁磁力/BT、破解/激活、付费、捆绑本体 |
| Q2 | 领域模型：独立栏目「修改器」，与「MOD」并列；新增 GLOSSARY 术语与 ADR-0007 |
| Q3 | 架构：新建 `tools/trainer-collector/` 与 `.github/workflows/collect-modifiers.yml` |
| Q4 | 频率：每日错峰 cron；按发布日期从旧到新；发满后按发布日期从新到旧增量追新 |
| Q5 | 额度：每轮最多发布 10 条 |
| Q6 | 游戏关联：不强制匹配站内游戏条目，以采集到的游戏名为准；命中站内游戏时才加链接 |
| Q7 | 排序：采集器自行解析 `publishedAt`，不依赖来源站排序参数 |
| Q8 | 字段：复用 mod 字段；`game` 对 trainers 解释为游戏名文本；功能选项进正文 |
| Q9 | 下载信息：只记 flingtrainer 详情页（`type: page`） |
| Q10 | 命名：workflow `Collect Modifier`；采集器 `trainer-collector`；提交信息 `collect(modifiers): 自动采集修改器条目` |
| Q11 | 上线：先 dry-run 人工验收，再开每日 cron |
| Q12 | 去重：主键 = `flingTrainerSlug`；已发布条目每轮刷新 |
| Q13 | 图片：抓来源头图入库 `site/src/assets/trainers/`，配中文 alt；无图跳过 |
| Q14 | 多语言：UI 三语；文章正文先用来源英文简介 |

## 工单

- 01 领域模型与站点导航（GLOSSARY / ADR-0007 / desks / nav）
- 02 trainer-collector 骨架与 flingtrainer 适配器
- 03 文章模型与渲染（trainers 的 game 语义、ModMeta 复用）
- 04 定时工作流与提交脚本
- 05 模板、验收与文档
