# 游戏基础映射 · 规格

状态：设计共识已确认；采集器代码尚未按本规范实现。

相关决策见 [ADR-0008](../../docs/adr/0008-game-mapping-source-and-identity.md)。

## 目标

新增一份以 **Steam appid** 为主键的**游戏基础映射**，记录游戏的中英文名与发售事实，作为 game-collector、mod-collector、trainer-collector 共享的基础数据。

用途优先级：

1. **中文译名基础映射**：任意英文名都能查到官方中文名，覆盖尚未收录进站内游戏库的游戏。
2. **游戏身份映射**：mod/trainer 的 `game` 字段可解析到站内游戏条目。
3. **新游候选池**：`coming-soon.json` 作为发售观察名单，发售后再进入正式映射与候选。

## 数据源

- **主源**：Steam 官方商店接口（与现有 appid 身份一致）。
  - 列表：`https://store.steampowered.com/search/results/?query&start=N&count=M&sort_by=Released_DESC&category1=998&infinite=1&l=schinese&cc=CN`，从 `results_html` 解析 `data-ds-appid`、游戏名、`.search_released`。
  - 字段补齐：`https://store.steampowered.com/api/appdetails?appids=<id>&l=schinese|english&cc=CN`。
- **补充源**：游民星空 `https://www.gamersky.com/z/list_hot/`，仅提供中文名与专题 slug，用于中文名补充与未发售观察。
- **合规**：两站 `robots.txt` 均不禁止上述路径；Steam 请求约 1 req/s，指数退避，失败重试有上限。

## 数据模型

### `tools/game-collector/data/game-list.json`

主映射，只收已正式发售的 PC 游戏。

```json
{
  "comment": "游戏基础映射：appid 为主键，Steam 官方为主源，游民星空补充中文名",
  "updatedAt": "2026-11-30",
  "games": [
    {
      "appid": "1091500",
      "nameEn": "Cyberpunk 2077",
      "nameCn": "赛博朋克 2077",
      "nameCnSource": "steam",
      "releaseDate": "2020-12-09",
      "platforms": ["Windows", "macOS"],
      "genres": ["角色扮演"],
      "categories": [{ "id": 2, "description": "单人" }],
      "singlePlayer": true,
      "gamerskyUrl": "",
      "delisted": false,
      "updatedAt": "2026-11-30"
    }
  ]
}
```

- `nameCnSource` 取值：`steam` / `gamersky` / `wiki` / `existing-article` / `llm` / `translator`。只有 `steam`、`wiki`、`existing-article` 视为可信正式名；`gamersky`、`llm`、`translator` 进待核对区。
- `singlePlayer` 由 `categories` 是否含 `id: 2`（单人）推导，只记录不过滤。
- `platforms`、`genres`、`categories` 保留 Steam 原值，不翻译不改写。
- 未发售游戏**不进入**主映射。

### `tools/game-collector/data/coming-soon.json`

新游观察名单，与主映射同构，另加：

- `matchStatus`：`matched` / `unmatched`；
- 允许 `appid: null`、`nameEn: ""`（游民条目未匹配到 Steam 时）。

### `tools/game-collector/data/name-map.json`

保留，但降级为**纯待核对区**：只写 `pending`，不再写 `confirmed`；人工确认后把结论写回主映射。

## 收录与更新规则

- 仅收正式发售的 PC 游戏（`platforms` 含 Windows，`release_date.coming_soon` 为 false）。
- **每日**（`Collect games` 顺带执行）：
  - 抓 Steam `Released_DESC` 前 2–3 页，按已收录 appid 集合做水位线，新增条目补 `appdetails`；
  - 抓游民 list_hot 全量快照，与上一轮 diff；
  - 水位线 = 已收录 appid 集合 + 每条 `updatedAt`。
- **每周**：对已收录条目回补一次（改名、分类、发售日变化）。
- **初始种子**：一次性回填 `state.json` 全部 appid（当前 12 款）+ byrutgame TOP 250。
- **只增不删**：下架游戏保留条目并标 `delisted: true`，不物理删除。
- **游民匹配**：先按中文名查映射，查不到再 `storesearch(cc=CN)`；命中一律进待核对区；匹配不到标 `unmatched`，**不猜**。
- 单条失败只记原因并保留旧数据，不阻断整轮；结构变化导致整表为空时必须显式失败。

## 集成点

- **读取方**：game-collector、mod-collector、trainer-collector。站点构建期**不读**，保持离线。
- **译名层顺序**（game-collector）：
  `Steam appdetails 官方名 → 映射(steam) → 已有条目名 → 映射(gamersky, 待核对) → 维基 → LLM → 翻译`。
- **身份解析**（mod/trainer）：英文名 → 映射得 appid → game-collector `state.json` 得 slug。
- **存储**：两个 JSON 随 `Collect games` 的提交一起推送，与 `state.json` 同一版本。

## 工单

| 工单 | 标题 | 阻塞关系 |
| --- | --- | --- |
| 01 | 映射数据模型与读写模块 | 无 |
| 02 | Steam 列表采集与字段补齐 | 01 |
| 03 | 游民星空快照与匹配 | 01 |
| 04 | 初始种子回填 | 01、02 |
| 05 | 每日增量、每周回补与 workflow 接入 | 02、03、04 |
| 06 | game-collector 译名层接入 | 01 |
| 07 | mod/trainer 身份解析接入 | 01 |
| 08 | 文档、术语与验收收口 | 05、06、07 |

## 验收

- 02–05 可在 `--dry-run` 下只演算、不写文件。
- 未收录游戏能命中映射中文名；游民来源只进待核对区。
- trainer 文章的 `game` 在站内有对应游戏时解析为 slug 并可点击。
- 映射只增不删，下架条目保留 `delisted` 标记。
- `pnpm check && pnpm build` 通过；`Collect games` 提交包含两个 JSON 且触发 Pages 部署。