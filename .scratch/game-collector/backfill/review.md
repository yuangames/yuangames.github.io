# 工单 20 存量游戏回填审查记录

审查方式：代理抽查，供维护者合并前复核。本记录不是人工验收结论。

- 输入条目：12 篇
- 唯一游戏：11 款
- 重复合并：1 项
- 已应用：0 款；保持不变：6 款；阻塞：5 款；失败：0 款

## 逐篇代理抽查

| slug | appid | 原日期 | 来源 | 翻译/段落哈希 | 六图 | 结果 |
| --- | --- | --- | --- | --- | --- | --- |
| game-baldis-basics-plus | 1275890 | 2026-11-28 | https://byrutgame.org/8059-baldis-basics-plus.html | 未通过 | 未齐或未应用 | blocked: publication-fields-missing 发布硬必填项缺失：pc-recommended,early-access |
| game-factorio | 427520 | 2026-11-28 | https://byrutgame.org/1946-factorio.html | 通过 | 6/6 本地 WebP | unchanged |
| game-grim-dawn | 219990 | 2026-11-28 | https://byrutgame.org/1705-grim-dawn.html | 通过 | 6/6 本地 WebP | unchanged |
| game-kingdoms-and-castles | 569480 | 2026-11-28 | https://byrutgame.org/1545-kingdoms-and-castles.html | 通过 | 6/6 本地 WebP | unchanged |
| game-mindustry | 1127400 | 2026-11-28 | https://byrutgame.org/7425-mindustry.html | 未通过 | 未齐或未应用 | blocked: publication-fields-missing 发布硬必填项缺失：pc-minimum,pc-recommended |
| game-no-mans-sky | 275850 | 2026-11-28 | https://byrutgame.org/997-no-mans-sky.html | 未通过 | 未齐或未应用 | blocked: publication-fields-missing 发布硬必填项缺失：pc-recommended |
| game-oxygen-not-included | 457140 | 2026-11-28 | https://byrutgame.org/1290-oxygen-not-included.html | 通过 | 6/6 本地 WebP | unchanged |
| game-pillars-of-eternity-2-deadfire | 560130 | 2026-11-28 | https://byrutgame.org/2474-pillars-of-eternity-2-deadfire.html | 通过 | 6/6 本地 WebP | unchanged |
| game-pixark | 593600 | 2026-11-28 | https://byrutgame.org/1899-pixark.html | 未通过 | 未齐或未应用 | blocked: publication-fields-missing 发布硬必填项缺失：pc-recommended |
| game-rimworld | 294100 | 2026-11-28 | https://byrutgame.org/4659-rimworld.html | 未通过 | 未齐或未应用 | blocked: publication-fields-missing 发布硬必填项缺失：pc-recommended |
| game-the-witcher-3-wild-hunt-remastered | 292030 | 2026-11-28 | https://byrutgame.org/4483-the-witcher-3-wild-hunt-remastered.html | 通过 | 6/6 本地 WebP | unchanged |

## 重复合并

- game-oxygen-not-included-2 → game-oxygen-not-included（appid 457140，同来源页）

详细文件哈希、图片角色与自动校验见同目录 `manifest.json`。

2026-11-29 发布前审查为六篇新模板文章补写 `isConfirmed3A: false` 与“3A 候选”标签；`manifest.json` 中的文章哈希对应回填当时版本，状态哈希会在下一次内容刷新时更新。

## 工单 21 DOM/HTTP 回归记录（非视觉验收）

2026-11-29 对本地构建产物执行 HTTP/DOM 回归。以下 6 篇是工单 20 已完成的新模板回填，不包含远端竞态新增条目：

| slug | appid | HTTP | 六图角色 | 图片响应 | 文本与链接 |
| --- | --- | --- | --- | --- | --- |
| `game-factorio` | 427520 | 200 | 1 封面 + 4 截图 + 1 Logo | 6/6 `image/webp` | 中文 alt、来源/Steam、资料/简介/语言/最低/推荐配置齐全 |
| `game-grim-dawn` | 219990 | 200 | 1 封面 + 4 截图 + 1 Logo | 6/6 `image/webp` | 同上 |
| `game-kingdoms-and-castles` | 569480 | 200 | 1 封面 + 4 截图 + 1 Logo | 6/6 `image/webp` | 同上 |
| `game-oxygen-not-included` | 457140 | 200 | 1 封面 + 4 截图 + 1 Logo | 6/6 `image/webp` | 同上 |
| `game-pillars-of-eternity-2-deadfire` | 560130 | 200 | 1 封面 + 4 截图 + 1 Logo | 6/6 `image/webp` | 同上 |
| `game-the-witcher-3-wild-hunt-remastered` | 292030 | 200 | 1 封面 + 4 截图 + 1 Logo | 6/6 `image/webp` | 同上 |

合计 6 个页面均返回 200，36 张图片均返回 `image/webp`，六类图片角色齐全。该记录证明 DOM、资源响应与字段存在性，不证明视觉布局。

**视觉验收未完成：** 内置浏览器面板未打开，无法取得桌面宽度与 360px 宽度的真实截图；不得将本项标为通过，仍需人工检查换行、裁切、溢出、触控布局与可读性。

工单 20 检查点已有自动验证证据：采集器 114/114 测试通过；Astro check 为 45 文件、0 错误/警告/提示；build 21 页通过；`git diff --check` 通过。该证据不等于五款阻塞条目或人工视觉验收已经完成。

本次文档分支复跑：采集器测试 **118/119**，唯一失败为 `collector.test.js` 的“旧 sourceId 状态按发布记录 appid 平滑迁移且保留 URL 进度”（旧记录被重复键覆盖）；Astro check（45 文件，0 错误/警告/提示）与 build（23 页）通过。该实现失败由独立代码代理处理，本文档记录不改测试或代码，也不将测试项标为完成。

## 远端竞态新增条目（不计入 6 篇）

| slug | appid / sourceId | 当前状态 | 后续处置 |
| --- | --- | --- | --- |
| `game-gold-mining-simulator` | 451340 / 518 | 旧模板；本地只有封面与 4 张截图，缺 `logo.webp`，不满足新模板六图 | 后续迁移，或由维护者明确人工处置 |
| `game-undertale` | 391540 / 3426 | 旧模板；本地只有封面与 4 张截图，缺 `logo.webp`，不满足新模板六图 | 后续迁移，或由维护者明确人工处置 |

两款均不在工单 20 的 12 篇基线清单内，不得把它们误算进已完成的 6 篇新模板回填。

## GitHub Actions 真实验收基线

核实日期：2026-11-29。仓库：`yuangames/yuangames.github.io`。

### 工作流状态

| 工作流 | workflow id | 状态 |
| --- | --- | --- |
| Collect games | 433534875 | active |
| Collect guides | 433701586 | active |
| Deploy to GitHub Pages（Deploy Pages） | 433442745 | active |

### 已发生运行与提交

| 证据 | 结果 | 链接 |
| --- | --- | --- |
| 最近定时 Collect games run `46167841178` | success | [Actions run](https://github.com/yuangames/yuangames.github.io/actions/runs/46167841178) |
| 最近定时 Collect guides run `46171493871` | success | [Actions run](https://github.com/yuangames/yuangames.github.io/actions/runs/46171493871) |
| 最新成功 Pages run `46153621834` | success；HEAD `4d4cd95` | [Actions run](https://github.com/yuangames/yuangames.github.io/actions/runs/46153621834) |
| 早期 Collect games run `46127544710` | 在 `Commit and push` 失败 | [Actions run](https://github.com/yuangames/yuangames.github.io/actions/runs/46127544710) |
| 远端提交 `2e7e0d7`、`ca32781` | 两者之后均没有对应 Pages 部署 | [提交 2e7e0d7](https://github.com/yuangames/yuangames.github.io/commit/2e7e0d7)、[提交 ca32781](https://github.com/yuangames/yuangames.github.io/commit/ca32781) |

因此，Collect 成功不等于 Pages 已部署；最新成功 Pages 的 HEAD 仍为 `4d4cd95`。上述远端竞态新增的 Gold Mining Simulator 与 Undertale 不能按已部署的新模板成果计算。

### 新工作流预计闭合方式（尚未验收）

代码与工作流修复集成后，预期链路为：每日扫描 TOP 250 与配置窗口内全部列表页 → 限额 10 次发布/更新 → 质量门与站点构建 → 文章、六图、`state.json` 协调提交 → 使用 `COLLECTOR_PUSH_TOKEN` 推送 `main` → PAT 推送触发 Pages → 同一 HEAD 的 Pages run 成功 → 线上页面与图片 HTTP 200。

PAT 为空或 PAT 推送失败时，`Commit and push` 必须显式失败，且不得回退 `GITHUB_TOKEN` 后报告成功。**尚未运行的新工作流没有成功记录**；必须取得新的 Collect run、同 HEAD 的成功 Pages run 和线上 HTTP 证据后，才能关闭端到端部署验收。

## 2026-11-29 最终发布与线上验收

- 发布提交 `17832f1` 已推送到 `origin/main`；远端 main 与该提交一致。
- 同 HEAD 的 Deploy Pages run `46213429069` 成功（[Actions run](https://github.com/yuangames/yuangames.github.io/actions/runs/46213429069)）。
- 线上六篇新模板页面均返回 HTTP 200，均含“PC · 3A 候选”、byrutgame 来源 URL 与 Steam 商店链接；每页响应式图片 URL 均返回 `image/webp`（一次 HEAD 请求被本地网络重置，未影响六图存在性）。
- 发布前在 main 复跑：采集器 127/127、站点 11/11、Astro check 45 文件 0 诊断、build 23 页、ESLint 与对比度检查通过。
- **新的 Collect games 工作流尚未运行**：推送后仅验证了 Pages 部署；下一次定时运行需在 UTC 16:17 之后取得 Collect run、PAT 推送与同 HEAD Pages 证据。`COLLECTOR_PUSH_TOKEN` 是否已配置无法通过公开 API 核实。
