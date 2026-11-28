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

列表抓取 → 3A 评分选池 → Steam 取中文名与官方素材 → 压缩图片入库 → 撰写中文正文 → 生成 Markdown → 更新 `state.json` → 提交推送。

任一环节失败只跳过当前条目并记录原因，不影响整轮。

## 配置

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `COLLECTOR_LIST_PAGES` | 8 | 抓前几页列表构成候选池 |
| `COLLECTOR_SEED_POOL_SIZE` | 50 | 首期收录上限 |
| `COLLECTOR_MAX_POOL` | 200 | 增量模式下池子上限 |
| `COLLECTOR_LIMIT` | 3 | 单次最多发布篇数 |
| `COLLECTOR_MIN_YEAR` | 2015 | 早于该年份不收录 |
| `COLLECTOR_MAX_IMAGES` | 5 | 每篇图片上限（含封面） |
| `COLLECTOR_LLM_BASE_URL` / `_API_KEY` / `_MODEL` | 空 | OpenAI 兼容接口；留空则用模板正文 |

## 内容边界

只采集事实性元数据与正版信息，写入 Steam 正版商店链接、官方配置需求与官方图。**不采集也不发布任何下载链接、种子、破解或绕过 DRM 的安装步骤**。详见 `docs/adr/0001-collection-content-boundary.md`。

## 幂等

`state.json` 随仓库提交，记录每款的 slug、资料哈希与发布时间。重复运行不会重复发帖；资料变化时只刷新已有文章。文件名占用同样参与去重。
