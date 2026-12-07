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
  // 踩蘑菇。主站 www.caimogu.cc 是旧站，MOD 列表/详情在 mod.caimogu.cc 的 Next.js App Router
  // 页面里以内联 RSC flight 数据下发；附件需打赏/影响力解锁（见 channels/caimogu.js）。
  caimoguBase: process.env.COLLECTOR_CAIMOGU_BASE ?? 'https://mod.caimogu.cc',
  // 骑砍中文站。门户 www.mountblade.com.cn 只发资讯，下载中心在 Discuz 论坛
  // bbs.mountblade.com.cn 的 xlwsq_down 插件：列表 download_list_0_0_0_xin.html，
  // 详情 download_<id>.html，下载入口走 plugin.php?id=xlwsq_down。
  mountbladeBase: process.env.COLLECTOR_MOUNTBLADE_BASE ?? 'https://www.mountblade.com.cn',
  mountbladeBbsBase: process.env.COLLECTOR_MOUNTBLADE_BBS_BASE ?? 'https://bbs.mountblade.com.cn',
  // 爱发电。Vue SPA，公开数据走 /api/post/get-list 与 /api/user/get-profile-by-slug；
  // 作者页canonical 入口是 /a/<url_slug>（旧站写作 /@<url_slug>）。
  afdianBase: process.env.COLLECTOR_AFDIAN_BASE ?? 'https://afdian.com',
  afdianApiBase: process.env.COLLECTOR_AFDIAN_API_BASE ?? 'https://afdian.com/api',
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
    // 宽度下限只保留 1px：来源站图普遍偏小（常见 546px），不再因分辨率淘汰整批 mod。
    coverMinWidth: 1,
    shotMinWidth: 1,
    quality: 85,
    maxBytes: 500 * 1024,
    screenshotCount: 4,
    // 封面候选池上限：在封面与全部截图里挑最清晰的一张当头图。
    coverPoolLimit: 12,
    // 图床累计上限；批量补库可用环境变量上调。
    repoBudget: int(process.env.COLLECTOR_MOD_IMAGE_REPO_BUDGET, 200 * 1024 * 1024),
  },

  paths: {
    articles: path.join(repoRoot, 'site', 'src', 'content', 'articles'),
    assets: path.join(repoRoot, 'site', 'src', 'assets', 'mods'),
    stateFile: path.join(repoRoot, 'tools', 'mod-collector', 'state.json'),
    sourcesFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'sources.json'),
    aliasesFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'game-aliases.json'),
    gameListFile: path.join(repoRoot, 'tools', 'game-collector', 'data', 'game-list.json'),
    publishedStateFile: path.join(repoRoot, 'tools', 'game-collector', 'state.json'),
    // 跨源合并的人工复核清单（工单 06）。
    mergeReviewFile: path.join(repoRoot, 'tools', 'mod-collector', 'data', 'merge-review.json'),
  },
};
