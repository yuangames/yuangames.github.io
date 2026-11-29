# 站点品牌与联系入口刷新 · 规格

状态：已实施（集成分支 spec/site-branding-refresh @ d0fec4c，4 张工单 resolved，待整支合并与部署）

## 背景

站点源码位于 `workbuddy/`（Astro 7 + Halftone）。当前存在三处名实不符：

1. 自我描述（`site.description`、`/colophon`）宣称「新闻、评测与电竞报道，稿件基于实际游玩或赛事观察写成」，但实际供给以游戏库条目为主（采集器产出的事实性资料），`news / reviews / esports` 三栏目零稿件。
2. 全站联系入口为 GitHub 与 RSS，其中 GitHub 链接为未验证地址、RSS 在零持续更新频率下无实际订阅价值。
3. 首页 `nameplate={false}`，向下滚动时导航栏左端始终为空，缺少品牌锚点。

## 决策记录（已确认）

| # | 决策 | 结论 |
| --- | --- | --- |
| Q1 | 站点定位 | **A** 游戏资料与实用信息站（游戏库 + 正版获取 + 配置需求，辅以攻略 / MOD；不宣称评测与电竞原创报道） |
| Q2 | 首页导航副标题排版 | **A** 主标题保持 `text-lg`，右侧紧邻 `text-sm` 的「YuanGames」，同 baseline |
| Q3 | GitHub / RSS 清理边界 | **B** 全清：UI 与机器入口一并移除（含 `<head>` RSS 声明与 `/rss.xml` 路由） |
| Q4 | 滚动显示行为 | **A** 仅首页：越过封面刊头后左端淡入「游戏源生 + YuanGames」，回到顶部隐藏 |
| Q5 | 二维码与邮箱落位 | **A** 页脚替换原 social 图标区，关于页同步展示；图片入 `src/assets/wechat-qr.png` |
| Q6 | 关于页「采写方式」 | **A** 改写为「内容边界」，对齐 ADR-0001 与游戏条目自述 |
| Q7 | 描述字段 | **C** 保持单一 `site.description`，由我起草短版 + 长版供逐字审校 |

## 改造范围

| 需求 | 落点 |
| --- | --- |
| 1 首页左上角英文副标题 | `Base.astro` header 品牌块（仅首页、滚动后可见） |
| 2 去掉 GitHub / RSS，换二维码 + 邮箱 | `config.ts`、`SEO.astro`、`Base.astro` footer、`pages/colophon.astro`、删 `pages/rss.xml.ts` |
| 3 滚动显示中文主标题 + 英文副标题 | `Base.astro` header + 内联脚本 + `index.astro` 哨兵元素 |
| 4 重生成「关于本站」与底部描述 | `config.ts` 的 `site.description` + `colophon.astro` |

## 实施批次

### 批次 B1 · 结构与入口（低风险，可独立验收）

- **B1-1 清理 GitHub / RSS**：`config.ts` 删除 `nav.social`（并同步改 `Base.astro`、`colophon.astro` 引用）、`nav.footer` 移除「RSS 订阅」；`SEO.astro` 删除 `<link rel="alternate" type="application/rss+xml">`；删除 `src/pages/rss.xml.ts`。保留 `@astrojs/rss` 依赖于 `package.json`（恢复成本低，未来可加回路由）。sitemap 不受影响。
- **B1-2 联系入口替换**：新增 `config.ts` 的 `contact = { email: 'yuan62387@qq.com', wechatLabel: '微信公众号', qr: wechatQr }`（`qr` 为 `src/assets/wechat-qr.png` 导入）。`Base.astro` 页脚原 social `<ul>` 替换为二维码（固定 `84px`、白底、`format="png"` 避免有损压缩模糊码点）+ `mailto:` 邮箱链接。`colophon.astro`「联系方式」同步渲染二维码与邮箱。`authors.json` 编辑部邮箱 `hi@yuangames.github.io` → `yuan62387@qq.com`（文章页脚作者卡片会复用该链接）。

### 批次 B2 · 视觉行为

- **B2-1 品牌块**：新增 `components/common/BrandMark.astro`，输出「主标 `text-lg font-black tracking-[-0.035em]` + 副题 `text-sm text-muted`」的 baseline 组合。非首页沿用现有静态主标（不加副题，保持「其他导航页不受影响」）；首页改为滚动触发版本。
- **B2-2 滚动触发**：`index.astro` 在 `<main>` 起始处放哨兵 `<span id="plate-top" aria-hidden="true" class="block h-px" />`；`Base.astro` 末尾加内联脚本，用 `IntersectionObserver` 观察哨兵，越界即给 header 打 `data-scrolled`，CSS 过渡控制左端品牌块的淡入 / 位移；`prefers-reduced-motion` 下禁用过渡。无哨兵（空站首页）时降级为常驻显示，避免左端永久空白。

### 批次 B3 · 文案

以下为草案，需逐字审校后落地。

**`site.description`（短版，约 40 字，驱动页脚 / meta / og / JSON-LD）**

> 游戏资料与实用信息站：收录游戏条目、配置需求与正版获取途径，辅以攻略与 MOD 指南。

**`/colophon` PageHead lede（长版）**

> 游戏源生（YuanGames）是一处游戏资料与实用信息站。游戏库条目以资料整理为主，核对开发商、发行商、发售日、配置需求与正版获取途径，数据均注明来源；攻略与 MOD 提供流程与改动指南，正在逐步填充。本站只提供正版获取途径，不收录任何下载、破解或绕过 DRM 的内容。

**「采写方式」→「内容边界」（两段）**

> 游戏库的条目是资料性整理，不是评测。元数据与配置需求以官方页面为准，正文注明来源；无法核实的数字不写入正文。
>
> 本站只提供正版获取途径，不收录 BT、磁力、网盘下载链接，也不提供破解或绕过 DRM 的安装步骤（见 ADR-0001）。

**「配图说明」微调**

> 本站每张配图都在图片旁注明来源。图片不做合成处理，后期仅限曝光、对比度与裁切。
>
> 游戏条目配图取自 Steam 官方素材；编辑头像与开站封面目前仍为主题自带的占位图，将在正式内容就绪后替换，并在图说中标注授权方式。

## 已知取舍与残留待确认

1. **`authors.json` 存在双邮箱来源**：编辑部 `links` 与 `config.contact.email`。本方案选择同步更新（保留文章页脚的邮箱露出）；若追求单一来源，可删除 `authors.json` 的 `links` 字段，代价是作者卡片不再显示邮箱。
2. **页脚「更多」分组**：RSS 移除后仅剩「关于本站」一条，建议保留分组标题不变；如嫌单薄可整组删除（品牌块 + 二维码已足够）。
3. **其他页面左侧不加副题**：严格遵循「其他导航页不要受到影响」，非首页维持现状单主标。若你希望全站统一带副题，需另行确认。
4. **仓库根 `art.html` / `games.html` / `games2.html`**：未纳入 git 的构建产物副本，与线上站点无关，本次不动。
5. **GLOSSARY / ADR**：本次未产生难以逆转的新决策；删除 RSS 可由 git 历史回溯，暂不新建 ADR。

## 验收

每个批次完成后执行：

```bash
cd workbuddy
pnpm check            # 类型检查
pnpm lint             # ESLint
pnpm check:contrast   # WCAG AA
SITE_URL=https://yuangames.github.io pnpm build
```

并对以下行为做人工核对：首页顶部导航左端无副题；向下滚动越过刊头后出现「游戏源生 + YuanGames」，回顶消失；任一非首页导航左端与现状一致；页脚与关于页可见二维码与 `yuan62387@qq.com`，无 GitHub / RSS 入口；`<head>` 不再输出 RSS `<link>`。
