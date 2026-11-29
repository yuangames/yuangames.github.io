// 采集任务的单一配置入口。路径全部相对仓库根解析，脚本从任何工作目录调用都指向同一处。
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..', '..', '..');

const int = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const config = {
  // 3DM MOD 站。列表与详情走站点自身的 JSON 接口，见 src/channels/3dmgame.js。
  sourceBase: process.env.COLLECTOR_SOURCE_BASE ?? 'https://mod.3dmgame.com',
  assetsBase: process.env.COLLECTOR_ASSETS_BASE ?? 'https://assets-mod.3dmgame.com',
  // 游侠网补丁/Mod 频道。列表 /showclass/class16_<n>.html，详情 /showpatch/<id>.html。
  ali213Base: process.env.COLLECTOR_ALI213_BASE ?? 'https://patch.ali213.net',
  // 游民星空下载中心「游戏MOD」频道。列表 /oth/mod/，详情 /pc/YYYYMM/<id>.shtml。
  gamerskyBase: process.env.COLLECTOR_GAMERSKY_BASE ?? 'https://down.gamersky.com',
  // 游民星空列表分页 JSONP 接口（第 2 页起）。
  gamerskyJsonpBase: process.env.COLLECTOR_GAMERSKY_JSONP_BASE ?? 'https://db2.gamersky.com/LabelJsonpAjax.aspx',
  // 魔岛游戏。旧站已改版（见 channels/xmodo.js），入口保留供恢复后使用。
  xmodoBase: process.env.COLLECTOR_XMODO_BASE ?? 'https://www.xmodo.cn',
  // 玩家动力。官网是 Nuxt SPA，公开列表/详情走 api.wanjiadongli.com/www 的 JSON 接口；
  // mod 文件需登录并在客户端入库，网页侧只提供详情页入口。
  playerpowerBase: process.env.COLLECTOR_PLAYERPOWER_BASE ?? 'https://www.wanjiadongli.com',
  playerpowerApiBase: process.env.COLLECTOR_PLAYERPOWER_API_BASE ?? 'https://api.wanjiadongli.com/www',
  // 候选窗口：每轮从来源列表页取前 N 条 mod 扫描。
  window: int(process.env.COLLECTOR_MOD_WINDOW, 20),
  // 按已收录游戏逐游戏扫列表时，每个游戏取前 N 条候选。
  perGameWindow: int(process.env.COLLECTOR_PER_GAME_WINDOW, 5),
  // 单轮最多发布或更新几条。
  perRunLimit: int(process.env.COLLECTOR_LIMIT, 10),
  // 单轮最多抓多少条详情，避免逐游戏扫描把请求量放大到不可运行。
  scanLimit: int(process.env.COLLECTOR_SCAN_LIMIT, 80),

  fetch: {
    timeoutMs: int(process.env.COLLECTOR_FETCH_TIMEOUT_MS, 30_000),
    retries: int(process.env.COLLECTOR_FETCH_RETRIES, 2),
    intervalMs: int(process.env.COLLECTOR_FETCH_INTERVAL_MS, 800),
    maxPageSize: 100,
  },

  image: {
    maxWidth: 1920,
    quality: 85,
    maxBytes: 500 * 1024,
    screenshotCount: 4,
    repoBudget: 200 * 1024 * 1024,
  },

  paths: {
    articles: path.join(repoRoot, 'site', 'src', 'content', 'articles'),
    assets: path.join(repoRoot, 'site', 'src', 'assets', 'mods'),
    stateFile: path.join(repoRoot, 'tools', 'mod-collector', 'state.json'),
    sourcesFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'sources.json'),
    aliasesFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'game-aliases.json'),
    // 跨源合并的人工复核清单（工单 06）。
    mergeReviewFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'merge-review.json'),
  },
};
