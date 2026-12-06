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
  sourceBase: process.env.COLLECTOR_SOURCE_BASE ?? 'https://byrutgame.org',
  // 单轮扫描的列表页窗口；全站已积累上千页，逐页抓取全部详情会让每日任务失去可运行性。
  listPages: int(process.env.COLLECTOR_LIST_PAGES, 8),
  // 单次运行最多新增或更新几篇；每日固定 20 款，保持持续采集。
  perRunLimit: int(process.env.COLLECTOR_LIMIT, 20),

  steam: {
    language: 'schinese',
    country: 'CN',
    // appdetails 对部分成熟内容会插年龄确认页，带这三个 cookie 直接过闸。
    cookies: 'birthtime=0; lastagecheckage=1-January-1970; mature_content=1',
  },

  llm: {
    baseUrl: process.env.COLLECTOR_LLM_BASE_URL ?? '',
    apiKey: process.env.COLLECTOR_LLM_API_KEY ?? '',
    model: process.env.COLLECTOR_LLM_MODEL ?? '',
    timeoutMs: 90_000,
  },

  mapping: {
    // 每日扫 Steam 发售列表的页数；单页上限实测 100 条。
    steamListPages: int(process.env.COLLECTOR_MAPPING_PAGES, 3),
    steamPageSize: 100,
    // 商店接口按社区惯例约 1 req/s，加指数退避。
    requestIntervalMs: 1_000,
    // 已收录条目超过这个天数才回补，避免每天重刷全部 appdetails。
    refreshAfterDays: 7,
    // 单轮回补与英文名补齐的上限，防止映射规模变大后拖垮任务。
    refreshLimit: int(process.env.COLLECTOR_MAPPING_REFRESH_LIMIT, 200),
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
    // 宽度下限：封面 1920（Steam 库横图与截图都是 1920 宽），截图 1280。
    // 低于下限的候选直接淘汰，不放大发布，避免头版发虚。
    coverMinWidth: 1920,
    shotMinWidth: 1280,
    quality: 90,
    maxBytes: 500 * 1024,
    // 固定六图：1 封面 + 4 截图 + 1 Logo，不允许配置缩减画廊。
    screenshotCount: 4,
    // 整个图床目录的累计上限，超过就停止下载新图。
    repoBudget: 500 * 1024 * 1024,
  },
};
