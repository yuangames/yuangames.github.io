# 05: mod 图片管线

**What to build:** 下载封面与截图、压缩为 WebP 入库 `site/src/assets/mods/<slug>/`，落实「无图跳过」门禁。

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] 封面 1 张（`hero` 必填），截图 0–4 张
- [ ] 下载后转 WebP，填中文 alt；不放大低分辨率图
- [ ] 无可用封面或处理失败时跳过该 mod，不落盘半成品
- [ ] 图床目录累计预算 200MB，超限停止下载新图
- [ ] 文章与图片原子发布，失败可回退
