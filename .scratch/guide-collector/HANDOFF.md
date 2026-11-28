# 未完成工单交接 · 2026-11-28

本文件是**唯一执行入口**：新会话先读本文件，再按「当前事实」核对代码，然后逐节推进。文末附 `.workbuddy/memory/` 与 `.scratch/*` 的指针。

---

## 0. 三条线的一句话现状

| 线 | 状态 | 卡在哪 |
| --- | --- | --- |
| **A 攻略采集（guides）** | 站点多页能力、采集器、工作流、规范均已并入 `main`；CI 首次运行的 `git add` pathspec 缺陷已修（`1dc15fb`，已推送） | **只差一次真实首跑**（本地沙箱访问不了源站与 Steam CDN） |
| **B 图片质量与游戏命名** | 图源候选链、命名规范化、符号规范的代码已写，但**存在未提交改动** | 三个工单都卡在「未提交 + 未回填」 |
| **C 游戏库采集优化（05–12）** | 06/07/09/10 已由 `bef363f` 落地 | 05/08/11/12 名义 open，实际 05/08 的代码已在工作区 |

> 关键提醒：**本仓库同时有多个会话在改同一批文件**。每次动手前先 `git status --porcelain` 并把不属于本工的改动排除在提交之外（历史教训见 `.workbuddy/memory/2026-11-28.md`）。

---

## 1. 当前事实（务必先自行复核，不要凭本文件直接改）

### A 线

- `.github/workflows/collect-guides.yml` 已在 `main` 上，cron `3 17 * * *`（UTC 17:03），错开游戏库的 16:17。
- `tools/guide-collector/state.json` 为空对象 `{version, series:{}}`，`/guides` 尚无稿件，`workbuddy/src/assets/guides/` 尚不存在。
- `feat/guides-collector` 分支仍在（HEAD `2d7db94`），其内容与 `main` 已被后续合并覆盖，**不要再往该分支提交**；新工作一律从最新 `main` 开分支。

### B 线（未提交改动清单，`git status --porcelain` 实测）

```
 M tools/game-collector/data/name-map.json      # +12 条译名
 M tools/game-collector/package.json           # 新增 refresh 脚本
 M tools/game-collector/src/images.js           # 封面候选链降级逻辑
?? tools/game-collector/src/refresh.js          # 存量重抓脚本（新增）
?? tools/game-collector/src/sanitize.js         # emoji / 书名号清洗（新增）
 M workbuddy/src/assets/games/*/cover.webp      # 14 张封面尺寸异常
 M workbuddy/src/content/articles/*.md          # 9 篇标题/subtitle/heroAlt 已回填
```

### C 线

`bef363f feat(collector): 译名五层降级、appid 去重与资料区改版` 已包含：中文主标 + 英文副标题、GameMeta 资料区改版、appid 身份与失败重试、符号规范、译名五层降级。因此 `.scratch/game-collector/issues/` 里的 06/07/09/10 应视为已完成并标记 resolved；05/08 的代码其实也已存在于工作区。

---

## 2. 必须先决的疑点：14 张封面的分辨率不对

实测 `webp` 尺寸解码结果（`VP8X` / `VP8` chunk 解析）：

| slug | 实测 | 体积 |
| --- | --- | --- |
| game-baldis-basics-plus | **613×413** | 29 KB |
| game-factorio | **3723×413** | 441 KB |
| game-grim-dawn | **2153×413** | 99 KB |
| game-hearts-of-iron-4 | **376×413** | 45 KB |
| game-kingdoms-and-castles | **3331×413** | 342 KB |
| game-mindustry | **3536×413** | 301 KB |
| game-no-mans-sky | **2832×413** | 239 KB |
| game-oxygen-not-included(-2) | **2144×413** | 206 KB |
| game-pillars-of-eternity-2-deadfire | **1526×413** | 123 KB |
| game-pixark(-2) | **2328×413** | 204 KB |
| game-rimworld | **2428×413** | 197 KB |
| game-the-witcher-3-wild-hunt-remastered | **2819×413** | 287 KB |

- **没有任何一张达到 Q1 承诺的 `library_hero.jpg` 1920×620**；高度全是 413，宽度从 376 到 3723 不等，其中多张**超过 maxWidth 1920**，说明压缩链路没按预期生效。
- 两张 613×413 与若干非整数宽度，提示可能是**素材源本身如此**，或解析/降采样环节有 bug。
- 这是 B 线的核心待办：**先把分辨率问题查清，再决定是否重新回填**。不要直接把现状当作完成。

排查建议顺序：① 直连 `https://cdn.cloudflare.steamstatic.com/steam/apps/<appid>/library_hero.jpg` 看原图尺寸；② 检查 `src/images.js` 里 sharp 的 resize 参数是否真的应用；③ 确认 `coverCandidatesFor()` 返回的候选顺序是否为 `library_hero → header → capsule_616x353 → API capsule`。

---

## 3. A 线 · 工单 07：首个攻略系列端到端联调

**前置**：无（01–06 已 resolved，`main` 就绪）。
**必须在 CI 执行**——本机无法访问源站与 Steam CDN。

步骤：

1. 从最新 `main` 拉分支 `feat/guides-e2e`。
2. 到 GitHub Actions 页手动 **Run workflow `collect-guides`**，先留空 `force_slug` 跑正常一轮；若担心选品池里没有可用条目，改用 `force_slug` 指定一款（例如 `elden-ring`）。
3. 观察四步是否全绿：Collect → Verify site build → Commit and push → 由 PAT 触发 `deploy.yml`。
4. 线上核对（`/guides`）：
   - [ ] `/guides/<series>` 与其下 `/guides/<series>/<n>` 均可达
   - [ ] 页间「上一页 / 下一页」正确，第 1 页有目录锚点
   - [ ] `/guides` 栏目页与首页**只出现一张卡片**并标注「共 N 页」
   - [ ] 文末灰色小字来源行出现，且**不含可点击链接**
   - [ ] 配图来自 Steam 官方素材，`heroCredit` 为中性文案，正文与页面**无任何源站站名**
5. 重复运行一次，确认幂等（不产生第二篇同系列文章）。

**已知风险**：真实抓取结果不确定——源站结构变动、分页发现失败、官方素材缺失都会让本轮跳过该系列并在 `state.json` 记 `skippedReason`。先看 Collect 步骤的日志输出再判断。

完成后：把 `.scratch/guide-collector/issues/07-first-series-e2e.md` 的 `Status:` 改为 `resolved（<commit>）`，并把结果追加到 `.workbuddy/memory/YYYY-MM-DD.md`。

---

## 4. B 线 · 三个工单的真实剩余工作

规格见 `.scratch/media-quality-and-titles/spec.md`（含已确认决策 Q1–Q3 与批次 B1/B2/B3）。

### B-1（对应工单 01）· 采集器图源升级为高清图库

代码已在工作区（`images.js` 候选链 + `config.js` 预算），**但未提交**。剩余：

- [ ] 查清第 2 节的分辨率异常，修到封面长边 ≥ 616px、优先 1920×620
- [ ] 校验 `config.image` 为 maxWidth 1920 / quality 90 / 单张 ≤500KB
- [ ] 确认候选档位 404 时自动降档、不中断发布（现有 `for...catch + break` 已实现，需补测试）
- [ ] `guide-collector` 的质量参数同步一致
- [ ] 补离线测试后提交

### B-2（对应工单 02）· 命名规范化：中文主标 + 英文副标题

- [ ] `article.js` 无条件输出 `subtitle: nameEn`（已见于 diff，需复核）
- [ ] `index.js` 的 `pureChinese()` 剥离拼接英文（已回填 9 篇，如 `边缘世界 RimWorld` → `边缘世界` + subtitle `RimWorld`，需抽查其余各篇）
- [ ] `data/name-map.json` 的 12 条新增译名需人工过目；`baldi's basics plus` → `巴迪的基础教育 Plus` 中英混排是否符合口径请确认
- [ ] 复核通过后提交

### B-3（对应工单 03）· 存量回填

- [ ] `src/refresh.js` 已实现（state.json 驱动重抓 cover），但**执行结果就是第 2 节那批异常尺寸**——先修分辨率再重跑
- [ ] 重跑后核对每张封面的尺寸与体积，并把结论写进工单
- [ ] 逐篇确认 frontmatter：`title` 纯中文、`subtitle` 英文原名、`heroAlt` 同步；正文首段英文原名保留
- [ ] 提交前**只暂存本工产物**（`tools/game-collector/**` + `workbuddy/src/assets/games/**` + `workbuddy/src/content/articles/game-*.md`），避开 `.scratch/site-branding-refresh/` 与根目录 `art.html` / `games*.html` 等他会话遗留文件

---

## 5. C 线 · 工单状态清理与剩余

`.scratch/game-collector/issues/` 下需处理的四张：

| 工单 | 建议动作 |
| --- | --- |
| 05 封面与配图高清化 | 与 B 线同一件事，代码在工作区；**与 01/08 合并处理**，避免重复劳动 |
| 08 中文译名保障（免密钥三层） | `bef363f` 已做五层降级；核对是否覆盖「Steam 官方名 → 站内译名表 → 中文维基」三层免密钥路径，满足则标 resolved |
| 11 存量采集稿重新生成 | 即 B-3；注意其 Blocked by 列出的 05/06/07/08/09/10 现只剩 05/08 存疑 |
| 12 文档、术语与部署配置 | 等 05/08/11 完成后做；产出物是两份 ADR（译名分层机制、游戏身份改为 appid）、完整 Secret 清单、术语表清理 |

---

## 6. 全局验收命令

```bash
cd tools/game-collector && pnpm install && pnpm check
cd tools/guide-collector && pnpm install && pnpm check
cd workbuddy && pnpm check && pnpm lint && SITE_URL=https://yuangames.github.io pnpm build
```

当前基线（2026-11-28）：游戏库采集器测试全绿；攻略采集器 89/89 通过；站点构建 16 页 Complete、`pnpm check` 0 errors。**任何改动不得让这三条回退。**

## 7. 工程约定备忘

- 提交作者统一 `-c user.name='WorkBuddy' -c user.email='hi@yuangames.github.io'`。
- 本仓库 Windows 下 `core.autocrlf=true`，编辑后 git 提示 `LF will be replaced by CRLF` 属正常。
- 推送若遇 `CRYPT_E_NO_REVOCATION_CHECK`（本机代理拦截 TLS），用
  `git -c http.proxy= -c https.proxy= -c http.sslBackend=schannel push origin main`。
- GitHub Pages 的 Source 必须是 **GitHub Actions**，否则内置 Jekyll 构建会扫到 `.astro` 的 `---` 并报 `Invalid YAML front matter`。
- 采集器推送依赖 `COLLECTOR_PUSH_TOKEN`（classic、repo 权限）；`GITHUB_TOKEN` 的 push 不会触发 `deploy.yml`。
