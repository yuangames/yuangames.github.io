# game-collector

定时采集游戏条目并生成中文资讯文章，写入站点「游戏库」栏目。独立于 Astro 站点源码，有自己的依赖与锁文件。

## 运行

```bash
cd tools/game-collector
pnpm install
pnpm collect          # 正式运行
pnpm collect -- --dry-run   # 只演算，不写文件
```

GitHub Actions 每日自动跑一次（见 `.github/workflows/collect.yml`），也支持手动触发。

## 流水线

每日全量扫描榜单与列表候选，按 appid 去重 → 重试优先 → Steam 取中文名与官方素材 → 压缩图片入库 → 撰写中文正文 → 生成或原地更新 Markdown → 更新 `state.json` → 提交推送。

除 Metacritic 外，必填字段、中文简介和六图齐全后才允许发布。任一环节失败只跳过当前条目并记录原因，不影响整轮；已有文章不会被残缺数据覆盖。

## 配置

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `COLLECTOR_LIST_PAGES` | 8 | 每日抓取的前几页列表，与 TOP 250 合并扫描 |
| `COLLECTOR_LIMIT` | 10 | 单次最多新增或更新篇数；Actions 可用同名仓库变量覆盖 |
| `COLLECTOR_LLM_BASE_URL` / `_API_KEY` / `_MODEL` | 空 | OpenAI 兼容接口；留空则用模板正文 |

## 内容边界

只采集事实性元数据与正版信息，写入 Steam 正版商店链接、官方配置需求与官方图。**不采集也不发布任何下载链接、种子、破解或绕过 DRM 的安装步骤**。详见 `docs/adr/0001-collection-content-boundary.md`。

## 幂等

`state.json` 随仓库提交，以 Steam appid 为主键、sourceId 为别名，记录每款的 slug、资料哈希、首次发布时间与内容更新时间。重复运行不会重复发帖；资料变化时只刷新已有文章，URL 与首次发布日期不变。临时失败进入待重试队列，连续三次失败后转入放弃清单并保留原因。
