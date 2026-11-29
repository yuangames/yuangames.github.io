// 玩家动力（wanjiadongli.com）适配器。
// 实测（2026-11）：官网是 Nuxt SPA，直接抓 HTML 只能拿到加载占位；公开列表/详情走
// api.wanjiadongli.com/www 的 JSON 接口，普通 UA 可访问，未观察到反爬拦截：
//   游戏搜索   GET /search/suggestions/games?keyword=<名>
//   单游戏列表 GET /games/<gameId>/mods?size=20[&marker=<游标>]（hasNext + marker 游标分页）
//   全站列表   GET /mods?current=<页>&size=<条>（current 才是页码参数）
//   详情       GET /mods/<id>
// mod 文件需登录并在 Windows 客户端内入库（game-tools/storage-log），网页侧拿不到匿名直链；
// 按 ADR-0006「来源页 URL 可展示」，下载入口统一记录详情页本身，不解析客户端协议。
import { config } from '../config.js';
import { fetchJson } from '../http.js';
import { matchGame } from '../games.js';

export const adapterId = 'playerpower';

const absolute = (value, base = config.playerpowerBase) => {
  if (!value) return '';
  try {
    return new URL(String(value).trim(), base).href;
  } catch {
    return '';
  }
};

const hostOf = (value) => {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return '';
  }
};

const toDate = (seconds) => {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '';
  return new Date(value * 1000).toISOString().slice(0, 10);
};

/** 接口给的是字节数，转成站点常见的 KB/MB 展示文本。 */
const formatSize = (bytes) => {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

const gamePageUrl = (id) => `${config.playerpowerBase}/mods/${id}`;

const nonempty = (value) => String(value ?? '').trim();

/** 游戏搜索结果：列表接口与搜索接口都返回 { id, name, alias, icon, modCount }。 */
export function parseGameList(payload) {
  const list = Array.isArray(payload?.result) ? payload.result : [];
  return list.map((game) => ({
    gameId: String(game.id ?? ''),
    name: nonempty(game.name),
    ename: nonempty(game.alias),
    icon: absolute(game.icon, config.playerpowerApiBase),
    modCount: Number(game.modCount ?? 0),
  })).filter((game) => game.gameId && game.name);
}

/** 列表条目：全站列表带 game/author/text，单游戏列表只有基础字段，详情再补齐。 */
export function parseModList(payload) {
  const list = Array.isArray(payload?.result?.data) ? payload.result.data : [];
  return list.map((mod) => ({
    sourceId: String(mod.id ?? ''),
    title: nonempty(mod.name),
    url: mod.id ? gamePageUrl(mod.id) : '',
    gameName: nonempty(mod.game?.name),
    gameEname: nonempty(mod.game?.alias),
    cover: absolute(mod.cover, config.playerpowerApiBase),
    description: nonempty(mod.text),
    modAuthor: nonempty(mod.author?.nickname),
    size: formatSize(mod.size),
    updatedAt: toDate(mod.updatedTime),
    publishedAt: '',
    storageCount: Number(mod.storageCount ?? 0),
  })).filter((entry) => entry.sourceId && entry.url && entry.title);
}

const splitParagraphs = (html) =>
  String(html ?? '')
    .replace(/<\/p\s*>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

/** 详情页：正文、截图、版本与作者；下载入口回退为详情页 URL（page）。 */
export function parseModDetail(payload, pageUrl = '') {
  const mod = payload?.result ?? {};
  const url = absolute(pageUrl, config.playerpowerBase);
  const content = nonempty(mod.content);
  const cover = absolute(mod.cover, config.playerpowerBase);
  const screenshots = [...new Set(
    [...content.matchAll(/<img[^>]*src="([^"]+)"/g)]
      .map((match) => absolute(match[1], config.playerpowerBase))
      .filter((value) => value && value !== cover),
  )].slice(0, config.image.screenshotCount);
  return {
    sourceId: String(mod.id ?? ''),
    title: nonempty(mod.name),
    url,
    gameName: nonempty(mod.game?.name),
    gameEname: nonempty(mod.game?.alias),
    modAuthor: nonempty(mod.author?.nickname) || '匿名作者',
    modVersion: nonempty(mod.mainVersion?.name),
    updatedAt: toDate(mod.updatedTime),
    publishedAt: toDate(mod.postTime),
    cover,
    screenshots,
    downloadEntries: url ? [{
      label: '玩家动力详情页',
      format: '详情页',
      url,
      size: formatSize(mod.mainVersion?.size),
      version: nonempty(mod.mainVersion?.name),
      host: hostOf(url),
      kind: 'page',
      name: '',
      desc: '',
      latest: true,
    }] : [],
    originalUrl: '',
    content,
    directions: nonempty(mod.instruction),
    description: '',
    descriptionParagraphs: splitParagraphs(content),
    descriptionSourceUrl: url,
  };
}

/** 扫描全站列表窗口：按 current 翻页，按 sourceId 去重后截断。 */
export async function collectCandidates({
  window: windowSize = config.window,
  fetchJson: fetcher = fetchJson,
  sleep = async () => {},
  pageSize = config.fetch.maxPageSize,
  maxPages = 10,
} = {}) {
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new Error(`候选窗口无效：${windowSize}`);
  }
  const size = Math.min(Math.max(Number(pageSize) || config.fetch.maxPageSize, 1), 100);
  const seen = new Map();
  for (let page = 1; seen.size < windowSize && page <= maxPages; page += 1) {
    const payload = await fetcher(`${config.playerpowerApiBase}/mods?current=${page}&size=${size}`);
    const entries = parseModList(payload);
    if (!entries.length) break;
    const before = seen.size;
    for (const entry of entries) {
      if (!seen.has(entry.sourceId)) seen.set(entry.sourceId, entry);
    }
    if (seen.size === before) break;
    const last = Number(payload?.result?.last ?? 0);
    if (last && page >= last) break;
    if (seen.size < windowSize) await sleep(config.fetch.intervalMs);
  }
  return [...seen.values()].slice(0, windowSize);
}

/**
 * 按已收录游戏逐游戏扫列表：先搜索本站游戏名，命中后拉该游戏的 MOD 游标列表。
 * 单个游戏搜索/分页失败只跳过该游戏，不影响其他游戏。
 */
export async function collectGameCandidates({
  gameIndex = [],
  aliases = {},
  window: perGameWindow = config.perGameWindow,
  fetchJson: fetcher = fetchJson,
  sleep = async () => {},
  pageSize = 20,
  maxPages = 10,
} = {}) {
  if (!gameIndex.length) return { games: [], entries: [] };
  const size = Math.min(Math.max(Number(pageSize) || 20, 1), 50);
  const games = [];
  const entries = [];
  const seen = new Set();
  const errors = [];

  const findGame = async (keyword, slug) => {
    const payload = await fetcher(`${config.playerpowerApiBase}/search/suggestions/games?keyword=${encodeURIComponent(keyword)}`);
    const suggestions = parseGameList(payload);
    return suggestions
      .map((suggestion) => ({
        suggestion,
        match: matchGame({ gameName: suggestion.name, gameEname: suggestion.ename }, gameIndex, aliases),
      }))
      // 只接受匹配到当前游戏条目的结果，避免模糊搜索把候选挂错游戏。
      .find(({ match }) => match && match.slug === slug);
  };

  for (const game of gameIndex) {
    let hit = null;
    try {
      hit = await findGame(game.title, game.slug);
      // 标题搜不到时用副标题再试一次（例如本站《邪恶黎明》在玩家动力叫「恐怖黎明」）。
      if (!hit && game.subtitle) hit = await findGame(game.subtitle, game.slug);
    } catch (error) {
      errors.push({ slug: game.slug, stage: 'search', error: error.message });
      continue;
    }
    if (!hit) continue;
    games.push({
      gameId: hit.suggestion.gameId,
      slug: game.slug,
      title: game.title,
      matchedBy: hit.match.matchedBy,
    });

    let marker = '';
    let count = 0;
    for (let page = 1; count < perGameWindow && page <= maxPages; page += 1) {
      const suffix = marker ? `&marker=${encodeURIComponent(marker)}` : '';
      let payload;
      try {
        payload = await fetcher(`${config.playerpowerApiBase}/games/${hit.suggestion.gameId}/mods?size=${size}${suffix}`);
      } catch (error) {
        errors.push({ slug: game.slug, stage: 'mods', error: error.message });
        break;
      }
      const items = parseModList(payload).map((entry) => ({
        ...entry,
        gameName: hit.suggestion.name,
        gameEname: hit.suggestion.ename,
      }));
      for (const item of items) {
        if (count >= perGameWindow) break;
        if (seen.has(item.sourceId)) continue;
        seen.add(item.sourceId);
        entries.push(item);
        count += 1;
      }
      marker = String(payload?.result?.marker ?? '');
      if (!payload?.result?.hasNext || !marker || !items.length) break;
      await sleep(config.fetch.intervalMs);
    }
    await sleep(config.fetch.intervalMs);
  }
  return { games, entries, errors };
}

/** 抓单个详情页。失败抛出，由调用方记入 detailFailed。 */
export async function fetchModDetail(sourceId, { fetchJson: fetcher = fetchJson } = {}) {
  const payload = await fetcher(`${config.playerpowerApiBase}/mods/${sourceId}`);
  return parseModDetail(payload, gamePageUrl(sourceId));
}
