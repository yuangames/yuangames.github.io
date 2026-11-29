# T05 · 封面与配图高清化（未完成部分）

原始工单：`.scratch/game-collector/issues/05-hd-cover-pipeline.md`
权威规格：`.scratch/game-collector/spec.md`「第二轮：图片高清化」

## 目标

采集到的每一篇游戏条目，封面不再使用 Steam 231×87 小胶囊图，改为从官方素材按可用性自动选取更高清晰度版本；配图保持原始分辨率，不被主动压缩截断；素材缺失时自动降级，任何一档都取不到才退回现有规格，且不影响发布。

## 当前事实（已核对）

- `tools/game-collector/src/steam.js`（已在 HEAD）：`coverCandidatesFor(appid, capsule)`，候选顺序为
  `library_hero.jpg`（1920×620）→ `header.jpg`（460×215）→ `capsule_616x353.jpg` → API `capsule_image`。
- `tools/game-collector/src/config.js`（已在 HEAD）：`maxWidth 1920 / quality 90 / maxBytes 500KB / repoBudget 500MB`。
- **未提交**：
  - `src/images.js`：封面按候选链逐个尝试、首个成功即定；封面全失败则整篇不发。
  - `src/refresh.js`（新增）+ `package.json` 的 `pnpm refresh`：从 `state.json` 读已发布条目重抓封面。
  - `guide-collector/src/config.js`：同步为 1920/q90/500KB/repoBudget 500MB。
  - 9 张 `workbuddy/src/assets/games/*/cover.webp` 已重抓为 1920×620（29–431KB）。
- 实测：9 张封面尺寸均为 1920×620，体积最大 431KB。

## 与 spec 的三处分歧（必须先决策，再决定改代码还是改文档）

| # | spec 口径 | 当前实现 | 影响 |
| --- | --- | --- | --- |
| 1 | 候选顺序 `capsule_616x353` 优先，`library_hero` 次之 | `library_hero` 优先 | 视觉效果更清晰，但 1920×620 为超宽横幅，头版裁切需确认 |
| 2 | 单张 ≤300KB、累计预算 300MB | 单张 ≤500KB、累计 500MB | 仓库体积增速更快 |
| 3 | 每档先 HEAD/等价探测存在再下载 | 直接下载，失败换下一档 | 功能等价，但会下载 404 响应体 |

推荐：保留实现（更清晰），改 spec 记录理由；除非头版裁切对 1920×620 效果不佳，才回到 `capsule_616x353` 优先。

## 待办

- [ ] 就上述三分歧做出决策并落到 spec 或代码。
- [ ] 若决定加 HEAD 预检，在 `images.js` 增加轻量探测（注意 CI 与本机的 Steam CDN 可达性差异）。
- [ ] 提交 `src/images.js`、`src/refresh.js`、`package.json`、`guide-collector/src/config.js`（只提交本范围）。
- [ ] 验证 `refresh.js` 的幂等：重复运行不改变已完成的封面。

## 验收

- [ ] 新采集条目封面长边 ≥616px，且不再出现 231×87。
- [ ] 某一档返回 404 时自动降档，不中断该篇发布。
- [ ] 配图按原始宽度保留，不被 `maxWidth` 截断（`withoutEnlargement: true`）。
- [ ] 单张体积与图床累计上限行为符合最终口径。
- [ ] `cd tools/game-collector && pnpm check` 通过；站点 `build` 通过。
