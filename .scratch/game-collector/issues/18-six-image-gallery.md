# 18: 顶部六图本地化与展示

**What to build:** 每款游戏在文章顶部展示封面 1 张、截图 4 张和 Logo 1 张。图片优先取自 byrutgame，Steam 官方素材兜底，全部本地化为 WebP 并带中文 alt；素材不足或处理失败时进入待审，不发布残缺画廊。

**Blocked by:** 15: 单款游戏基础资料页

**Status:** resolved

- [x] 页面稳定展示 `cover.webp`、4 张截图和 `logo.webp`
- [x] byrutgame 图片优先，Steam 官方素材按规则兜底
- [x] 封面与截图最大宽度 1920px，Logo 不裁切并保留透明背景
- [x] 所有图片均为仓库内 WebP，并提供中文 alt 文本
- [x] 缺图、下载失败或压缩失败时进入待审，不发布残缺画廊
- [x] 图片候选、失败降级、文件命名和渲染均有测试覆盖
