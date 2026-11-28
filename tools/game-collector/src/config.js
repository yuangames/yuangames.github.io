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
  // 列表页抓取深度。首页 + 前 N 页构成候选池，足以覆盖 50 款 3A 的首期目标。
  listPages: int(process.env.COLLECTOR_LIST_PAGES, 8),
  // 首期只收录这么多款；之后进入增量模式，仅补录源站新出现的条目。
  seedPoolSize: int(process.env.COLLECTOR_SEED_POOL_SIZE, 50),
  maxPool: int(process.env.COLLECTOR_MAX_POOL, 200),
  // 单次运行最多发布几篇，避免一次性刷屏。
  perRunLimit: int(process.env.COLLECTOR_LIMIT, 10),
  // 早于该年份的条目不收录：再往前多是复刻、重制与老游戏，不在「3A」范围。
  minYear: int(process.env.COLLECTOR_MIN_YEAR, 2015),
  // 评分阶段最多考察多少条候选（按源站热度取前 N）。
  scorePoolSize: int(process.env.COLLECTOR_SCORE_POOL_SIZE, 120),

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

  paths: {
    articles: path.join(repoRoot, 'workbuddy', 'src', 'content', 'articles'),
    assets: path.join(repoRoot, 'workbuddy', 'src', 'assets', 'games'),
    stateFile: path.join(repoRoot, 'tools', 'game-collector', 'state.json'),
    nameMap: path.join(repoRoot, 'tools', 'game-collector', 'data', 'name-map.json'),
    genreMap: path.join(repoRoot, 'tools', 'game-collector', 'data', 'genre-map.json'),
    majorStudios: path.join(repoRoot, 'tools', 'game-collector', 'data', 'major-studios.json'),
    confirmed3A: path.join(repoRoot, 'tools', 'game-collector', 'data', 'confirmed-3a.json'),
  },

  image: {
    // 封面走 1920×620 库横图，故上限对齐其宽度；配图保持 1600 亦足够。
    maxWidth: 1920,
    // 低于此宽度的来源站封面/截图回退 Steam，Logo 不受此限制。
    minWidth: 960,
    quality: 90,
    maxBytes: 500 * 1024,
    // 固定六图：1 封面 + 4 截图 + 1 Logo，不允许配置缩减画廊。
    screenshotCount: 4,
    // 整个图床目录的累计上限，超过就停止下载新图。
    repoBudget: 500 * 1024 * 1024,
  },
};

const requirementLines = (group) => {
  if (!group) return [];
  if (Array.isArray(group)) return group;
  const labels = {
    os: '操作系统', processor: '处理器', memory: '内存', graphics: '显卡',
    storage: '存储空间', directx: 'DirectX', notes: '附注事项',
  };
  return Object.entries(labels).filter(([key]) => group[key]).map(([key, label]) => `${label}: ${group[key]}`);
};

const preferredRequirements = (game) => {
  const recommended = requirementLines(game.pcRecommended);
  return recommended.length ? recommended : requirementLines(game.pcMinimum);
};

/** 正文没有 LLM 时的兜底文案模板；有 LLM 时这段只作为校验失败的退路。 */
export const fallbackBody = (g) =>
  [
    `## 一句话概览`,
    '',
    `${g.nameCn}（${g.nameEn}）由 ${g.developer || '原开发团队'} 开发、${g.publisher || '发行方'} 发行，` +
      `${g.releaseDate ? `于 ${g.releaseDate} 发售` : '已发售'}，平台为 ${g.platforms?.join(' / ') || 'PC'}。` +
      `本作属于 ${g.genres?.slice(0, 3).join(' / ') || '动作'} 类型。`,
    '',
    `## 这是什么游戏`,
    '',
    `${g.nameCn}是${g.genres?.[0] ? `一款${g.genres[0]}题材` : '一款'}的 PC 作品。` +
      `本条为目的性资料整理：官方商店页提供了完整的截图、配置需求与版本信息，` +
      `想了解实际手感与通关体验，建议以官方页面与实机评测为准。`,
    '',
    `## 配置需求`,
    '',
    preferredRequirements(g).map((line) => `- ${line}`).join('\n') ||
      '- 官方尚未公布文本配置需求，请以商店页为准。',
  ].join('\n');
