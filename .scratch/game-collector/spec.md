# 游戏采集定时任务 · 规格

状态：首轮已实现并上线；第二轮优化（译名保障、去重强化、模板调整、图片高清化）已定稿，待审批。

实施工单为垂直切片，共 8 张，见 `issues/05` 到 `issues/12`；前六张互不阻塞可并行，`11`、`12` 受其余切片阻塞。

## 目标

在 `yuangames.github.io` 上跑一个 GitHub Actions 定时任务，周期性从指定数据源采集游戏条目，翻译/撰写为中文资讯文章并发布到本站「游戏库」栏目，图片以本仓库作为图床。

## 数据源

- 主源：`https://byrutgame.org/`（列表 `/page/N/`，详情 `/{id}-{slug}.html`）。
- 元数据与图片补强源：Steam 商店 API（`storesearch` / `appdetails`，`l=schinese&cc=CN`）。
- Steam 命中失败时：自建映射表兜底。

## 内容边界（硬约束）

纳入：中英文名、开发商、发行商、发售日、类型、平台、正版获取入口、官方最低/推荐配置、正版安装与运行指引、官方图与截图、AI 原创中文正文。

排除：任何 BT/磁力/网盘下载链接；破解与绕过 DRM 的安装启动步骤；对源站俄文简介的逐字翻译转载。

## 流水线阶段

1. 抓取列表页，解析条目（标题、详情 URL、年份、封面、热度）。
2. 3A 过滤 + 按发售年排序（旧→新），首期取前 50 款。
3. 读取 `state.json`，跳过已发布条目；每轮最多发布 2–3 篇。
4. 逐条抓详情页补充字段。
5. 调 Steam API 取中文名、结构化元数据、配置、官方图。
6. 下载并压缩图片到 `workbuddy/src/assets/games/<slug>/`。
7. 生成中文正文：优先 LLM（OpenAI 兼容），失败回退模板。
8. 写 Markdown 文章到 `workbuddy/src/content/articles/<slug>.md`。
9. 更新 `state.json`，提交并推送；由现有 `deploy.yml` 部署 Pages。

## 状态与去重

`tools/game-collector/state.json` 随仓库提交。记录 `source_id`、`slug`、内容哈希、配图路径、发布时间。内容哈希变化视为更新：只刷新正文与配图，不重复占用首页。

## 图片

每篇 1 张封面 + 至多 4 张截图；长边 ≤1600px、单张 ≤300KB、WebP；累计超 300MB 时停止下载新图并告警。

## 容错

单点失败不中断整体：某条目失败则记录原因并跳过；无变更时不提交；Steam 不可达时用源站数据 + 模板正文继续。

## 验收标准

- `pnpm build` 通过，`/games` 正常渲染。
- `guides` / `mods` 空栏目不崩，显示空态。
- 手动触发可产出至少 1 篇文章，且重复运行不重复发帖。

## 第二轮：译名保障（已定稿）

中文名必须保证，主标题一律为中文，英文名固定在副标题位置。解析按以下顺序降级，命中即停：

1. Steam 官方中文名（`appdetails` + `l=schinese`），来源标记 `steam`。
2. 内置译名表 `data/name-map.json` 的 `confirmed` 分区，来源标记 `map`。
3. 中文维基百科条目检索，取条目标题，来源标记 `wiki`。
4. LLM 翻译（需配置 `COLLECTOR_LLM_*`），一次要求返回 3 个候选，来源标记 `llm`。
5. 公共翻译接口（默认关闭，见下），来源标记 `translator`。

任一来源失败都继续降级，不中断整轮；五层全失败时仍必须给出中文主标题，不允许以英文冒充。来源标记随条目落库到 `state.json` 与 `name-map.json`。词表只接收可信来源：`steam` 与 `wiki` 自动写入 `confirmed`；`llm` 与 `translator` 写入 `pending` 分区，人工核对后提升。

### 公共翻译兜底层的配置方式

- Secret 名：`COLLECTOR_TRANSLATOR_URL`，留空即关闭该层。
- 值形态：完整接口地址，例如 `https://api.mymemory.translated.net/get`。
- 请求：POST 表单 `q=<英文名>`、`langpair=en|zh-CN`。
- 解析：依次取 `responseData.translatedText`、`translatedText`；多候选用 `responseData.matches[].translation`。
- 自建服务：若使用 LibreTranslate 等，把地址指向其 `/translate`，请求体为 JSON `{q, source:"en", target:"zh"}`，响应 `translatedText`，两种形态在实现中各做一次尝试。
- 开关建议：GitHub Actions 的 Collect 步骤需同步注入该 Secret，否则即使仓库配了也不生效。

## 第二轮：去重强化（已定稿）

- 同一款游戏以 **Steam appid** 为主键；源站 `sourceId` 降为辅助索引，记录于 `state.aliases`。
- `state.games` 的键由 `sourceId` 改为 `appid`，并保留 `slug`、内容哈希与首次发布日期。
- 内容哈希变化视为更新：原地重写 frontmatter 与正文，保持文件路径与发布日期不变，不新增文章。
- 增加待重试队列：解析失败的 `sourceId` 记入 `state.retry`，下一轮优先补偿；连续失败 3 次转入 `state.abandoned` 并记录原因。

## 第二轮：模板调整（已定稿）

- `title` 恒为中文名，`subtitle` 恒为英文名（原 `deck` 里的英文名前缀移入副标题）。
- 获取途径固定两个按钮：左 `Steam 商店页`，右 `源站页面`（指向 byrutgame 详情页）。
- 删除文章末尾的资料来源小字段（`sourceName` / `sourceUrl` 渲染块），资料出处改由获取途径的源站按钮承担。
- 删除正文中的「获取方式」小节，正文只保留概览、介绍与配置需求。
- 术语变更：`GLOSSARY.md` 的「资料来源行」词条随渲染块一并移除（保留 `sourceLine` 字段，它服务于攻略系列）。

## 第二轮：图片高清化（已定稿）

封面不再使用 231x87 小胶囊图，改为按以下顺序尝试：

1. Steam `capsule_616x353`（616x353，横版安全）
2. Steam `library_hero`（1920x620，最清晰，超宽）
3. 源站详情页封面（约 450x675，竖幅）
4. Steam `header`（460x215，最后兜底）

每一层先用 HTTP HEAD 或等价方式确认存在再下载，避免把 404 页面当图。压缩上限 `maxWidth` 由 1600 提到 1920，单张体积上限维持 300KB，累计预算维持 300MB。

## 第二轮：符号规范（已定稿）

发布内容（frontmatter 与正文）与 i18n 界面文案中不得出现 emoji 与「」、『』。实现采用三重手段：提示词约束、生成后机械剥离、校验失败回退模板正文。源码注释与 README 顺手清理，不作硬性验收项。

## 第二轮：存量处理（已定稿）

现有 6 篇采集稿全部按新管线重新生成，一次性收敛格式，避免新旧并存；已上线的 3 篇同样重生成，保持 URL 不变。

