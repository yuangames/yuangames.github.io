# T12 · 文档、术语与部署配置

原始工单：`.scratch/game-collector/issues/12-docs-glossary-adr-secrets.md`

## 目标

让下一个接手的人照着文档就能配齐并理解整条流水线：采集器与站点两侧说明同步到最终行为；译名分层机制与游戏身份决策各写一份 ADR，记录取舍与备选方案而不只是结论；GitHub Actions 的 Secret 清单完整可照抄，包含新增的翻译接口开关；因资料区改版而失效的术语得到清理，其余术语保持稳定。

## 当前事实（已核对）

- `README.md` 已含 LLM 三项（`COLLECTOR_LLM_BASE_URL` / `_API_KEY` / `_MODEL`），但**缺 `COLLECTOR_TRANSLATOR_URL`** 的说明。
- `tools/game-collector/README.md` 的环境变量表同样**缺 translator 行**。
- `.github/workflows/collect.yml` 第 61 行已注入 `COLLECTOR_TRANSLATOR_URL: ${{ secrets.COLLECTOR_TRANSLATOR_URL }}`（代码侧就绪）。
- `GLOSSARY.md` 仍保留「**资料来源行（Source Line）**」，定义为「文章末尾固定的一行灰色小字」；该实体实际已迁移为攻略系列的 `sourceLine` 字段（见 `docs/adr/0003`），属幽灵词条。
- `docs/adr/` 现有 0001（内容边界）、0002（图片入仓）、0003（攻略来源）；**缺**「译名分层机制」与「游戏身份改用 appid」两份。

## 待办

- [ ] 新建 `docs/adr/0004-*-name-resolution.md`：记录五层降级顺序、`confirmed`/`pending` 双分区、机翻只进待核对区、五层全失败不发布等取舍与被否方案。
- [ ] 新建 `docs/adr/0005-*-appid-identity.md`：记录主键由 `sourceId` 改为 `appid`、旧数据迁移、原地更新不改 URL、重试/放弃阈值（3 次）等取舍。
- [ ] `README.md` 与 `tools/game-collector/README.md` 补 `COLLECTOR_TRANSLATOR_URL`：
  - 留空即关闭该层；
  - POST 表单 `q=<英文名>`、`langpair=en|zh-CN`；
  - 响应依次取 `responseData.translatedText`、`translatedText`，多候选 `responseData.matches[].translation`；
  - LibreTranslate 类自建服务指向 `/translate`，请求体 JSON `{q, source:"en", target:"zh"}`，响应 `translatedText`。
- [ ] 清理 `GLOSSARY.md` 的「资料来源行」词条，或改写为指向 `sourceLine`（攻略系列）的正确条目。
- [ ] 补一份完整 Secrets 清单（含 `COLLECTOR_PUSH_TOKEN` 与 `COLLECTOR_TRANSLATOR_URL`），确保照抄即可跑通。
- [ ] 校对 README 与代码实际行为一致（环境变量名、默认值、脚本命令）。

## 验收

- [ ] 按文档配齐 Secrets 后可完整跑通，含可选层的开关说明。
- [ ] ADR 记录了决策理由与被否方案。
- [ ] 术语表中不再存在没有对应实体的词条。
- [ ] README 与代码实际行为一致。
