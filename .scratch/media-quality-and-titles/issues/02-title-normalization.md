# 02 · 命名规范化：中文主标 + 英文副标题

Status: open
Type: task
Blocked by: —

## 动作

- article.js：无条件输出 subtitle=nameEn。
- index.js：pureChinese() 剥离 nameCn 中拼接的英文。
- name-map.json：补入确认译名（见 spec B2）。

## 验收

- 新稿 title 为纯中文、subtitle 为英文；`pnpm check` 通过。
