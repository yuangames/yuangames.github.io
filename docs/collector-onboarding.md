# 新增采集器接入清单

周五至周日的 cron 槽位目前是预留：`news / reviews / esports` 是编辑手写栏目，不需要采集器。
真正的第五个采集器出现时，按本清单接入；共享采集基础设施（http/state/images/commit）暂不抽包，
先按 trainer-collector 的最小骨架复制。

## 站点侧

1. `site/src/content/desks.json`：注册栏目（`id` 同时是路由段）。
2. `site/src/config.ts`：`nav.header` 加导航项；需要页脚再改 `nav.footer`。
3. `site/src/content/authors.json`：新增 byline 作者（如「XX 数据组」）。
4. `site/src/content.config.ts`：结构化字段（若有）与质量校验。
5. `site/src/components/article/ArticleView.astro`：desk 分支与 meta 组件挂载。
6. `site/src/pages/[desk]/[slug].astro` 与 `[desk]/[slug]/[page].astro`：所属游戏等关联解析。
7. `site/src/assets/<desk>/`：图片目录；`site/src/data/`（如需要索引投影）。
8. `site/src/lib/feedback-widget.ts` 与 `site/src/i18n/{zh-CN,en,ko}.ts`：反馈类型与文案。
9. 根 `README.md`、`site/README.md`：采集命令、字段语义、排期说明。

## 采集器侧

1. 复制 `tools/trainer-collector` 骨架：`src/{index,config,state,http,images,article,quality,games}.js`、`channels/`、`scripts/commit-collection.sh`。
2. `config.js` 的路径全部指向 `site/src/content/articles`、`site/src/assets/<desk>`、本目录 `state.json`。
3. state 必须原子写（临时文件 + rename）；逐条发布后保存，崩溃可恢复。
4. HTTP 层：30s 超时、429/5xx 退避、详情抓取间隔 ≥500ms。
5. 图片：宽度下限、二维码检测、staging/backup/rollback 事务；封面宽度 ≥1920 才能进首页头版，
   低分辨率封面仍可发布，但不能当 lead。
6. 质量门：区分永久失败与暂时失败；暂时失败不累计弃用次数。
7. 暂存文案与 deck 由结构化字段生成，不把来源页整行英文元数据当正文。

## 工作流

1. `.github/workflows/collect-<desk>.yml`：主 cron 占用周五/周六/周日之一（北京时间凌晨），
   并加次日补跑 cron + guard（30 小时内成功则跳过）。
2. `concurrency.group` 独立；`timeout-minutes: 120`。
3. 推送只用 `COLLECTOR_PUSH_TOKEN`（PAT）并禁止回退 GITHUB_TOKEN。
4. 发布前跑 `pnpm --dir tools/<collector> check` 与 `pnpm check && pnpm build`（site）。
5. 单轮上限走仓库变量（如 `COLLECTOR_<DESK>_LIMIT`），映射扫描页走 `COLLECTOR_MAPPING_PAGES`。
6. 复制 `Record head` 与 `Notify WeCom` 两个步骤，并在 `tools/ci/notify-qywx.sh` 的标签映射里登记新的提交前缀。

## 通知

1. 采集成功的消息由 `deploy.yml` 的 `notify` 作业汇总发出：数据量取触发提交在 `site/src/content/articles` 下的新增与更新文件数，不读采集器日志。
2. 无变更与采集失败由采集器自报，采集器不需要自己统计发布量。
3. 提交信息必须以 `collect(<desk>):` 开头，否则部署侧认不出来源，整轮静默。映射规则见 ADR-0012。
4. 密钥是仓库 secret `QYWX_WEBHOOK_URL`；缺失时只打 warning，不影响采集与部署。

## 反馈接入

1. `tools/feedback/src/parse.js`：`TYPE_TO_WORKFLOW` 与 `TYPE_TO_EVENT` 增加类型→工作流/事件。
2. 采集 workflow 增加 `repository_dispatch.types: [feedback-<desk>]`。
3. 定向刷新：目前只有攻略采集器支持 `--force <series>`；其余采集器收到反馈时执行普通轮
   （会刷新已发布条目）。若需要严格定向，需为采集器增加 force 参数并在工作流读取
   `github.event.client_payload`。
4. 质量门硬失败与配额：参考 `tools/feedback/src/quota.js`，配额只在成功派发并完成采集后落盘。

## 验收

- [ ] `pnpm check`、`pnpm test`、`pnpm lint`、`pnpm check:contrast` 全绿
- [ ] 采集器测试覆盖解析、质量门、state 与提交脚本
- [ ] `workflow_dispatch` dry-run 通过后再开 cron
- [ ] 首页头版、栏目页、文章页、sitemap、RSS、反馈入口各验证一次
