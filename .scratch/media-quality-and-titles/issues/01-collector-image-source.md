# 01 · 采集器图源升级为 Steam 高清图库

Status: open
Type: task
Blocked by: —

## 动作

- steam.js：由 appid 构造封面候选链 library_hero → header → capsule_616x353 → API capsule。
- images.js：封面按候选链逐个尝试，成功即停。
- config.js：maxWidth 1920 / quality 90 / maxBytes 500KB。
- guide-collector 同步质量参数。

## 验收

- 新采集条目封面为高清源；两条采集器 `pnpm check` 通过。
