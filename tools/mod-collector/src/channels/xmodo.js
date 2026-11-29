// 魔岛游戏（xmodo.cn）适配器占位。
// 探测结论（2026-11-29，工单 08）：域名已改版为 ThinkAI 资讯站；旧 MOD 路由
// （/zh/games/<id>、/game/<game>/mod/<slug>、/mods/<modId>-<gameId>）实测全部 307 → /home，
// 原 API 主机 api.xmodo.cn 已无法连接。按 spec 的降级策略，data/sources.json 登记
// enabled:false；待源站恢复或运营方确认新域名后，用下方契约重新启用并复核选择器。
//
// 既有契约：列表页 + 详情页 + 分页。旧站页面是 Next.js 客户端渲染，列表条目与详情字段
// 需要真实页面样本才能定死选择器；本文件只实现「识别不了就明确失败」，绝不把首页壳
// 当成 MOD 列表产出候选。
import { config } from '../config.js';
import { fetchText } from '../http.js';

export const adapterId = 'xmodo';

/** 站点迁移/下线时抛出，runRound 记为单源失败，不阻断整轮。 */
export class XmodoUnavailableError extends Error {
  constructor(message = '魔岛游戏网页站不可用（域名已改版，旧 MOD 路由不再提供内容）') {
    super(message);
    this.name = 'XmodoUnavailableError';
  }
}

const absolute = (value, base = config.xmodoBase) => {
  if (!value) return '';
  try {
    return new URL(String(value).trim(), base).href;
  } catch {
    return '';
  }
};

// 旧版详情页有两种 URL：/game/<游戏>/mod/<slug> 与 /mods/<modId>-<gameId>。
const DETAIL_HREF = /href="(\/(?:game\/[^"/]+\/mod\/[^"/]+|mods\/\d+-\d+))"/i;

/** 列表页必须能看出 MOD 条目，否则视为已迁移的首页壳。 */
export function isModListPage(html = '') {
  return DETAIL_HREF.test(String(html));
}

/** 列表页：从旧版详情链接提取条目。样本缺失，字段只取链接可见的标题。 */
export function parseModList(html = '') {
  const source = String(html);
  if (!isModListPage(source)) return [];
  const entries = [];
  const seen = new Set();
  for (const match of source.matchAll(/<a\b[^>]*href="(\/(?:game\/[^"/]+\/mod\/[^"/]+|mods\/\d+-\d+))"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = absolute(match[1]);
    const title = match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    entries.push({
      sourceId: url,
      title,
      url,
      gameName: '',
      gameEname: '',
      cover: '',
      description: '',
      updatedAt: '',
    });
  }
  return entries;
}

/**
 * 扫描列表窗口：逐页抓取游戏页。旧站没有公开的「全部 MOD」列表入口，
 * 需要调用方提供游戏 id（gameId）；未提供时探测文档示例页确认站点是否恢复。
 */
export async function collectCandidates({
  window: windowSize = config.window,
  gameIds = [],
  fetchText: fetcher = fetchText,
  sleep = async () => {},
  maxPages = 10,
} = {}) {
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new Error(`候选窗口无效：${windowSize}`);
  }
  const ids = [...gameIds];
  if (!ids.length) ids.push('1151');
  const seen = new Map();
  for (const gameId of ids) {
    for (let page = 1; seen.size < windowSize && page <= maxPages; page += 1) {
      const suffix = page > 1 ? `?page=${page}` : '';
      const html = await fetcher(`${config.xmodoBase}/zh/games/${gameId}${suffix}`);
      if (!isModListPage(html)) {
        throw new XmodoUnavailableError(`魔岛游戏 ${gameId} 列表页不含 MOD 条目（站点可能已迁移）`);
      }
      const entries = parseModList(html);
      if (!entries.length) break;
      const before = seen.size;
      for (const entry of entries) {
        if (!seen.has(entry.sourceId)) seen.set(entry.sourceId, entry);
      }
      if (seen.size === before) break;
      if (seen.size < windowSize) await sleep(config.fetch.intervalMs);
    }
  }
  return [...seen.values()].slice(0, windowSize);
}

/** 详情页：旧站详情字段需要真实样本复核，这里只保证 URL 与标题可用。 */
export function parseModDetail(html = '', pageUrl = '') {
  const source = String(html);
  const title = (/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(source)?.[1] ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    sourceId: pageUrl,
    title,
    url: absolute(pageUrl),
    gameName: '',
    gameEname: '',
    modAuthor: '',
    modVersion: '',
    updatedAt: '',
    publishedAt: '',
    cover: absolute((/<meta[^>]*property="og:image"[^>]*content="([^"]+)"/i.exec(source) ?? [])[1]),
    screenshots: [],
    downloadEntries: pageUrl ? [{
      label: '魔岛游戏详情页',
      format: '详情页',
      url: absolute(pageUrl),
      size: '',
      version: '',
      host: '',
      kind: 'page',
      name: '',
      desc: '',
      latest: true,
    }] : [],
    originalUrl: '',
    content: '',
    directions: '',
    description: '',
    descriptionParagraphs: [],
    descriptionSourceUrl: absolute(pageUrl),
  };
}

/** 抓单个详情页。失败抛出，由调用方记入 detailFailed。 */
export async function fetchModDetail(sourceId, { fetchText: fetcher = fetchText } = {}) {
  const url = absolute(sourceId);
  if (!url) throw new Error(`缺少魔岛游戏详情页 URL：${sourceId}`);
  return parseModDetail(await fetcher(url), url);
}
