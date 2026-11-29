# 02 · 联系入口替换为公众号二维码 + 邮箱

Status: resolved（提交 3c0d9e2，集成于 bb93c7a）
Type: task
Blocked by: 01

## 动作

- 复制剪贴板二维码到 `src/assets/wechat-qr.png`，先读取原始尺寸再决定是否需要等比压缩（目标宽度 ≤480px）。
- `src/config.ts` 新增 `contact`（email / wechatLabel / qr）。
- `src/layouts/Base.astro` 页脚：原 social 列表替换为二维码 + `mailto:yuan62387@qq.com`。
- `src/pages/colophon.astro`「联系方式」：渲染二维码与邮箱。
- `src/content/authors.json`：编辑部 links 邮箱更新为 `yuan62387@qq.com`。

## 验收

- 页脚与关于页可见二维码；扫码可识别；邮箱链接为 mailto；文章页脚作者卡片显示新邮箱。

## Answer

已完成。二维码原始 430×430 / 67.4 kB，原样落盘 src/assets/wechat-qr.png（构建产物 9.2 kB）；新增 config.contact；新增公共组件 WechatQr.astro 供页脚与关于页复用；authors.json 邮箱更新为 mailto:yuan62387@qq.com。门禁全绿；dist 含二维码与新邮箱，旧邮箱 hi@yuangames.github.io 全站 0 残留。
