// 采集任务的单一配置入口。路径全部相对仓库根解析，脚本从任何工作目录调用都指向同一处。
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..', '..', '..');

const int = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// 0 表示不限页：一直翻到最后一页，或整页都是已收录游戏时停止。
const pageLimit = (value, fallback) => {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return fallback;
  if (text === 'all' || text === '0' || text === 'unlimited') return 0;
  const n = Number.parseInt(text, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const config = {
  sourceBase: process.env.COLLECTOR_SOURCE_BASE ?? 'https://byrutgame.org',
  // 日常只扫最近新内容（默认 8 页）；批量补库时用 all 翻完全站。
  listPages: pageLimit(process.env.COLLECTOR_LIST_PAGES, 8),
  // 单次运行最多新增或更新几篇；每日固定 20 款，保持持续采集。
  perRunLimit: int(process.env.COLLECTOR_LIMIT, 20),
  // 新增与刷新额度互相隔离：存量一多时，刷新不再把新游戏挤到队尾。
  addLimit: int(process.env.COLLECTOR_ADD_LIMIT, 10),
  refreshLimit: int(process.env.COLLECTOR_REFRESH_LIMIT, 10),

  steam: {
    language: 'schinese',
    country: 'CN',
    // appdetails 对部分成熟内容会插年龄确认页，带这三个 cookie 直接过闸。
    cookies: 'birthtime=0; lastagecheckage=1-January-1970; mature_content=1',
  },

  mapping: {
    // 默认扫描全部 Steam 发售列表页，整页都是已收录 appid 时停止；单页上限实测 100 条。
    steamListPages: pageLimit(process.env.COLLECTOR_MAPPING_PAGES, 0),
    steamPageSize: 100,
    // 商店接口按社区惯例约 1 req/s，加指数退避；基线 1200 毫秒留出限流余量。
    requestIntervalMs: 1_200,
    // 1. 抖动上限：固定节奏更易被 Steam 判定为机器流量，叠加随机间隔降低 429。
    jitterMs: int(process.env.COLLECTOR_MAPPING_JITTER_MS, 300),
    // 2. 回补周期与单轮上限配对：40 条/轮下约 71 天覆盖 2833 条库存。
    refreshAfterDays: 30,
    // 单轮回补与英文名补齐的上限，防止映射规模变大后拖垮任务。
    refreshLimit: int(process.env.COLLECTOR_MAPPING_REFRESH_LIMIT, 40),
    enrichLimit: int(process.env.COLLECTOR_MAPPING_ENRICH_LIMIT, 20),
    gamerskyUrl: 'https://www.gamersky.com/z/list_hot/',
  },

  paths: {
    articles: path.join(repoRoot, 'site', 'src', 'content', 'articles'),
    assets: path.join(repoRoot, 'site', 'src', 'assets', 'games'),
    stateFile: path.join(repoRoot, 'tools', 'game-collector', 'state.json'),
    nameMap: path.join(repoRoot, 'tools', 'game-collector', 'data', 'name-map.json'),
    gameList: path.join(repoRoot, 'tools', 'game-collector', 'data', 'game-list.json'),
    comingSoon: path.join(repoRoot, 'tools', 'game-collector', 'data', 'coming-soon.json'),
    genreMap: path.join(repoRoot, 'tools', 'game-collector', 'data', 'genre-map.json'),
    majorStudios: path.join(repoRoot, 'tools', 'game-collector', 'data', 'major-studios.json'),
    confirmed3A: path.join(repoRoot, 'tools', 'game-collector', 'data', 'confirmed-3a.json'),
    backfillData: path.join(repoRoot, 'tools', 'game-collector', 'data', 'backfill'),
    backfillInputArticles: path.join(repoRoot, 'tools', 'game-collector', 'data', 'backfill', 'articles'),
    backfillTranslations: path.join(repoRoot, 'tools', 'game-collector', 'data', 'backfill', 'translations'),
    backfillManifest: path.join(repoRoot, '.scratch', 'game-collector', 'backfill', 'manifest.json'),
    backfillReview: path.join(repoRoot, '.scratch', 'game-collector', 'backfill', 'review.md'),
    siteData: {
      gameIndex: path.join(repoRoot, 'site', 'src', 'data', 'game-index.json'),
    },
  },

  image: {
    // 封面走 1920×620 库横图，故上限对齐其宽度；配图保持 1600 亦足够。
    maxWidth: 1920,
    // 宽度下限只保留 1px：来源站与 Steam 素材分辨率不一（常见 300-600px），
    // 不再因分辨率淘汰整款游戏；与 MOD 采集器口径一致。
    coverMinWidth: 1,
    shotMinWidth: 1,
    quality: 90,
    maxBytes: 500 * 1024,
    // 固定六图：1 封面 + 4 截图 + 1 Logo，不允许配置缩减画廊。
    screenshotCount: 4,
    // 整个图床目录的累计上限，超过就停止下载新图；批量补库可用环境变量上调。
    repoBudget: int(process.env.COLLECTOR_IMAGE_REPO_BUDGET, 500 * 1024 * 1024),
  },
};
