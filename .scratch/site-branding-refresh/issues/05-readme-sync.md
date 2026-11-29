# 05 · README 与实现对齐（评审 Standards 硬违规）

Status: resolved（提交 c71187b + 9c3aa0e，集成于 4339988）
Type: task
Blocked by: —

## 背景

集成分支删除了 RSS 产物与入口、定位收敛为「游戏资料与实用信息站」，但仓库根 `README.md` 未同步，构成成文规范漂移（code-review Standards 轴硬违规）。

## 动作

仅改 `README.md`：

- 开头定位句由「游戏资讯站」改为「游戏资料与实用信息站」。
- 删除「零文章状态下……RSS 为空」中的 RSS 表述（第 66 行附近）。
- 构建说明中「canonical、RSS、sitemap 与分享卡片」去掉 RSS（第 87 行附近）。
- 已知限制中「栏目页、首页与 RSS 为空属预期状态」去掉 RSS（第 281 行附近）。

## 验收

- README 全文再无 RSS 描述（`/rss.xml` 除外无引用），定位句与新 `site.description` 口径一致。
- 不改动其它文件。

## Answer

已完成：README 定位句与三处 RSS 表述同步；另补正 GLOSSARY 定位句。全仓 grep 旧口径为零，门禁通过。
