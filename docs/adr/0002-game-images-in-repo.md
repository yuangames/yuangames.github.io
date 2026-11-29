# 游戏配图：Steam 官方素材优先，落盘进仓库作图床

游戏封面与截图统一从 Steam 官方 CDN 获取，下载压缩后提交进仓库（`workbuddy/src/assets/games/<slug>/`），由 Astro 本地引用。备选方案是外链源站图片或直接使用第三方图床：外链会遭遇防盗链失效并把流量导向侵权站点，第三方图床则引入额外的可用性与合规依赖。代价是仓库体积增长，因此设定每篇 1 张封面 + 至多 4 张截图、单张 ≤300KB、累计 300MB 上限。

**Superseded by [ADR-0005](0005-game-image-source-priority.md)**: 游戏库改为 byrutgame 图片优先、Steam 官方素材兜底，每篇固定封面 1 张、截图 4 张、Logo 1 张，共 6 张本地 WebP。

**Considered Options**: 源站图片外链（淘汰：防盗链与合规风险）；第三方图床（淘汰：外部依赖不可控）。
