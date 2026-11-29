# 06 · 清除旧定位文案残留（评审 Spec 半实现项 L-5）

Status: resolved（提交 c71187b + 9c3aa0e，集成于 4339988）
Type: task
Blocked by: —

## 背景

需求 4 验收要求「三处描述口径一致，不宣称评测 / 电竞原创」。当前仍有残留：作者 bio 宣称在实际游戏或赛事中采写；栏目 blurb 以完成态描述尚未产出的原创内容；colophon folio 与栏目页数词用「篇报道」。

## 动作

- `src/content/authors.json`：`yuangames-editor`、`yuangames-reviews`、`yuangames-esports` 的 `bio` 改为与资料站定位一致（说明栏目筹备中、以可核实来源为准），保留 id / role / order / links 结构不变。
- `src/content/desks.json`：`news` / `reviews` / `esports` 的 `blurb` 改为中性、筹备口径，不用完成态宣称原创采写；其余字段不动。
- i18n 量词：`zh-CN.stories` → `${n} 篇内容`；`en.stories` 与 `ko.stories` 同步为中性词（保持类型签名与插值形态），使 folio 与栏目页统计口径一致。

## 验收

- 全仓无「在实际游戏或赛事中采写」「评测与电竞报道」类完成态宣称。
- `pnpm check` / `lint` / `build` 通过；colophon folio 显示新量词。

## Answer

已完成：三个 bio、三个 blurb 改筹备口径；i18n stories 改中性量词；colophon folio 改为复用 `ui.stories()`（不再硬编码「篇报道」）。门禁通过，产物显示「篇内容」。
