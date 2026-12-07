// 攻略采集任务的单一配置入口。路径全部相对仓库根解析，脚本从任何工作目录调用都指向同一处。
// 环境变量沿用游戏库采集器的 COLLECTOR_* 前缀，Secrets 可直接复用。
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SITE_NAME_VARIANTS, WATERMARK_PATTERNS } from './filters.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..', '..', '..');

const int = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const config = {
  // 来源渠道（仅登记用；真实抓取在 03 接入）。
  sources: ['gamersky', '3dmgame', 'ali213', '17173', 'tgbus', 'taptap'],

  // 本轮最多发布几个系列，避免一次性刷屏。
  perRunLimit: int(process.env.COLLECTOR_LIMIT, 3),
  // 默认环境变量名是 GUIDES_LIMIT，语义与上面对齐（工单口径）。
  guidesLimit: int(process.env.GUIDES_LIMIT, int(process.env.COLLECTOR_GUIDES_LIMIT, 3)),

  // 补库期加速：系列库存低于该阈值时允许一轮多发（阈值回落由 04 的调度编排处理）。
  backlogThreshold: int(process.env.COLLECTOR_BACKLOG_THRESHOLD, 30),

  // 抓取节奏：单页串行、页间 sleep，避免把源站打出限流。
  fetch: {
    timeoutMs: int(process.env.COLLECTOR_FETCH_TIMEOUT_MS, 30_000),
    retries: int(process.env.COLLECTOR_FETCH_RETRIES, 2),
    intervalMs: int(process.env.COLLECTOR_FETCH_INTERVAL_MS, 800),
    maxPages: int(process.env.COLLECTOR_MAX_PAGES, 120),
  },

  llm: {
    baseUrl: process.env.COLLECTOR_LLM_BASE_URL ?? '',
    apiKey: process.env.COLLECTOR_LLM_API_KEY ?? '',
    model: process.env.COLLECTOR_LLM_MODEL ?? '',
    timeoutMs: 90_000,
  },

  paths: {
    articles: path.join(repoRoot, 'site', 'src', 'content', 'articles'),
    assets: path.join(repoRoot, 'site', 'src', 'assets', 'guides'),
    stateFile: path.join(repoRoot, 'tools', 'guide-collector', 'state.json'),
    picksFile: path.join(repoRoot, 'tools', 'guide-collector', 'data', 'picks.json'),
  },

  // 质量门：只保留「有正文、有封面」两条底线，字数与分节不再阻断发布。
  quality: {
    totalChars: int(process.env.COLLECTOR_MIN_TOTAL_CHARS, 0),
    minPageChars: int(process.env.COLLECTOR_MIN_PAGE_CHARS, 0),
    minHeadings: int(process.env.COLLECTOR_MIN_H2, 0),
    minImages: int(process.env.COLLECTOR_MIN_IMAGES, 1),
  },

  // 清洗词表：站名变体与水印/版权角标。可整体替换（测试或新渠道）。
  clean: {
    siteNames: [...SITE_NAME_VARIANTS],
    watermarks: WATERMARK_PATTERNS.map((re) => re.source),
  },

  steam: {
    cookies: process.env.COLLECTOR_STEAM_COOKIES ?? 'birthtime=0; lastagecheckage=1-January-1970; mature_content=1',
  },

  image: {
    maxWidth: 1920,
    // 宽度下限只保留 1px：任何可用图片都收录，不再因为分辨率拒绝整轮。
    coverMinWidth: 1,
    shotMinWidth: 1,
    quality: 80,
    maxBytes: 300 * 1024,
    maxPerSeries: int(process.env.COLLECTOR_MAX_IMAGES, 12),
    // 图床目录累计上限，超过就停止下载新图（沿用游戏库采集器口径）。
    repoBudget: int(process.env.COLLECTOR_IMAGE_REPO_BUDGET, 300 * 1024 * 1024),
  },
};
