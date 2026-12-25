# 修改器条目模板

适用范围：flingtrainer.com 发布的、免费下载且无需激活的 PC 游戏修改器。内容边界见 [ADR-0007](adr/0007-trainer-content-boundary.md)。

## 字段矩阵

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 是 | 修改器标题，去掉结尾 “Trainer” 后仍为完整名称 |
| `deck` | 是 | 一句话说明 |
| `desk` | 是 | 固定 `trainers` |
| `kicker` | 是 | 固定 `修改器条目` |
| `byline` | 是 | `['yuangames-trainers']` |
| `date` | 是 | 来源页发布日期 |
| `hero` / `heroAlt` / `heroCredit` | 是 | 来源头图，中文 alt，来源署名 |
| `game` | 是 | 命中游戏库条目时存其 slug，否则保留所属游戏展示名文本 |
| `steamAppid` | 否 | 解析到游戏身份时写入的 Steam appid；解析不出时省略，由展示名兜底 |
| `modAuthor` | 是 | 修改器作者 |
| `sourceName` | 是 | `FLiNG Trainer` |
| `sourceUrl` | 是 | 来源详情页 |
| `modVersion` | 否 | 游戏版本范围 |
| `sourceUpdatedAt` | 是 | 来源页 Last Updated |
| `downloadLinks` | 是 | 只允许 `type: page`，指向来源详情页 |
| `descriptionParagraphs` | 是 | 来源简介，可保留英文 |
| `descriptionSourceUrl` | 否 | 来源详情页 |

## 页面顺序

1. 头版与标题
2. 修改器资料区：所属游戏、作者、来源、下载信息、版本、更新时间、简介、来源地址
3. 相关阅读

## 下载信息

只记录 `https://flingtrainer.com/trainer/<slug>/` 作为 `page` 入口。不解析直链、不镜像文件、不绕过来源站下载流程。

## 验收

- `game` 允许不在站内游戏库；命中时页面显示站内链接，未命中时只显示文本。
- 命中磁力/BT、破解/激活、付费/购买、捆绑本体时整条跳过并记入 `state.json` 的 `abandoned`。
- 无头图不发布。
- `pnpm check && pnpm build` 后 `/trainers` 可在导航进入，文章路由为 `/trainers/<slug>`。
