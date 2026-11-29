# T08 · 中文译名保障（免密钥三层）

原始工单：`.scratch/game-collector/issues/08-name-resolution-free.md`
权威规格：`.scratch/game-collector/spec.md`「第二轮：译名保障」

## 目标

一款游戏只要存在可靠中文名就一定能拿到。解析按三级降级：Steam 官方中文名 → 站内译名表 `confirmed` 分区 → 中文维基条目检索；命中即停，任一来源失败都不影响后续尝试。每次命中的来源被标记落库，可信来源的译名自动沉淀进正式译名表，后续运行直接命中。整个过程不依赖任何外部密钥。

## 当前事实（已核对）

- `src/index.js` 已实现 `chineseName()` 五层降级：`steam` → `map` → `wiki` → `llm` → `translator`，五层全失败返回 `null`，本条不发布（不允许英文冒充中文主标题）。
- `src/namemap.js`：`confirmed` / `pending` 双分区，`absorbName()` 按来源分流；`literal` 不入表。
- `src/wiki.js`：维基条目检索 + 消歧义后缀剥离。
- `src/translate.js`：LLM 多候选 + 公共翻译接口（默认关闭）。
- `src/steam.js`：`nameCn` 取 `l=schinese` 官方名；`nameEn` 经 `stripExpansion()` 还原本体名。
- 测试 17/17 通过，含：
  - `词表回写按来源分流，机翻只进待核对区`
  - `维基条目名去掉消歧义后缀`
  - `公共翻译通道未配置地址时明确关闭`
- 工单文件仍为 `ready-for-agent` 且四个复选框未勾，与代码实际状态不一致。

## 待办

- [ ] 补测试：Steam 命中、map 命中、wiki 命中，以及各层失败后的降级路径（用注入或 fake fetch，勿触网）。
- [ ] 确认 `nameSource` 随条目落库到 `state.json` 与 `data/name-map.json`，可追溯。
- [ ] 确认未配置任何密钥时流程正常完成，不降级为英文主标题。
- [ ] 勾选工单四个验收项，Status 改为 `resolved`。
- [ ] 复核 `pureChinese()`：它会剔除 DLC/资料片后缀与「名 (后缀)」残渣，确认不误伤本体名。

## 验收

- [ ] 三级来源各自的命中与失败路径有测试覆盖。
- [ ] 来源标记随条目落库，可追溯到具体层级。
- [ ] 可信来源自动写入正式译名表，人工核对区与正式区互不污染。
- [ ] 未配置任何密钥时流程正常完成，不降级为英文主标题。
- [ ] `cd tools/game-collector && pnpm check` 通过。
