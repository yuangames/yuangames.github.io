// Steam 新发售列表：Released_DESC 搜索接口负责发现，appdetails 逐条补齐字段，
// 产出游戏基础映射可直接写入的条目。只做映射所需的最小采集，不改动现有 steam.js。
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { fetchJson } from './http.js';
import { toIsoDate } from './steam.js';

const SEARCH_URL = 'https://store.steampowered.com/search/results/';
const DETAILS_URL = 'https://store.steampowered.com/api/appdetails';

const cleanText = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/** 无限加载搜索接口：按发售日倒序、只取游戏（category1=998），中文区返回中文名。 */
export function searchResultsUrl({ start = 0, count = config.mapping.steamPageSize } = {}) {
  const url = new URL(SEARCH_URL);
  url.searchParams.set('query', '');
  url.searchParams.set('start', String(start));
  url.searchParams.set('count', String(count));
  url.searchParams.set('sort_by', 'Released_DESC');
  url.searchParams.set('category1', '998');
  url.searchParams.set('infinite', '1');
  url.searchParams.set('l', 'schinese');
  url.searchParams.set('cc', 'CN');
  return url.href;
}

/**
 * 解析搜索接口的 results_html。结构变化导致一条都解析不出时抛错，
 * 不能把空数组当成「今天没有新游戏」静默通过。
 */
export function parseSearchPage(jsonTextOrObject) {
  let payload = jsonTextOrObject;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch (error) {
      throw new Error(`Steam 搜索接口返回不是合法 JSON：${error.message}`, { cause: error });
    }
  }
  const $ = cheerio.load(payload?.results_html ?? '');
  const items = [];
  $('a[data-ds-appid]').each((_, element) => {
    // 合集行会给出逗号分隔的多个 appid，映射只认主 appid。
    const appid = String($(element).attr('data-ds-appid') ?? '').split(',')[0].trim();
    if (!/^\d+$/.test(appid)) return;
    items.push({
      appid,
      name: cleanText($(element).find('.title').first().text()),
      releaseText: cleanText($(element).find('.search_released').first().text()),
    });
  });
  if (items.length === 0) {
    throw new Error('Steam 搜索页解析为空：results_html 结构可能已变化');
  }
  return { totalCount: Number(payload?.total_count ?? 0), items };
}

/** 单条 appdetails：appid 键下 success 为 true 才有 data；失败与缺 data 一律返回 null。 */
export function parseAppDetails(jsonTextOrObject, appid) {
  let payload = jsonTextOrObject;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  const node = payload?.[String(appid)];
  if (!node || node.success === false || !node.data) return null;
  const data = node.data;
  const release = data.release_date ?? {};
  return {
    appid: String(data.steam_appid ?? appid),
    name: cleanText(data.name ?? ''),
    type: data.type ?? '',
    releaseDate: {
      date: cleanText(release.date ?? ''),
      comingSoon: release.coming_soon === true,
    },
    platforms: {
      windows: data.platforms?.windows === true,
      mac: data.platforms?.mac === true,
      linux: data.platforms?.linux === true,
    },
    genres: (data.genres ?? []).map((genre) => cleanText(genre?.description ?? '')).filter(Boolean),
    categories: (data.categories ?? [])
      .filter((category) => Number.isInteger(Number(category?.id)))
      .map((category) => ({ id: Number(category.id), description: cleanText(category.description ?? '') })),
  };
}

const MAX_RETRIES = 3;
// 防止异常情况下无限翻页；正常会在 totalCount 或整页已收录时停止。
const MAX_MAPPING_PAGES = 5000;
const PLATFORM_FIELDS = [['windows', 'Windows'], ['mac', 'macOS'], ['linux', 'Linux']];

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const defaultNow = () => new Date().toISOString().slice(0, 10);
// 退避统一由本模块负责，默认不再叠加 http.js 内部的重试。
const defaultFetchJson = (url) => fetchJson(url, {}, 0);

export function appDetailsUrl(appid, language) {
  const url = new URL(DETAILS_URL);
  url.searchParams.set('appids', String(appid));
  url.searchParams.set('l', language);
  url.searchParams.set('cc', 'CN');
  return url.href;
}

/** 中英文 appdetails 合成一条映射条目；中文名与英文名相同说明未本地化，不标 nameCnSource。 */
export function buildMappingEntry({ appid, cn, en, releaseDate = '', today }) {
  const nameEn = en.name || cn.name;
  const nameCn = cn.name || nameEn;
  return {
    appid,
    nameEn,
    nameCn,
    ...(cn.name && cn.name !== en.name ? { nameCnSource: 'steam' } : {}),
    releaseDate,
    platforms: PLATFORM_FIELDS.filter(([key]) => cn.platforms[key] === true).map(([, label]) => label),
    genres: cn.genres,
    categories: cn.categories,
    singlePlayer: cn.categories.some((category) => category.id === 2),
    gamerskyUrl: '',
    delisted: false,
    updatedAt: today,
  };
}

/**
 * 统一的资格判定：released 进主映射，coming-soon 进观察名单，
 * excluded 带原因码便于报告复核。PC 优先，非 Windows 一律排除。
 */
export function classifyDetails(cn) {
  if (cn.type && cn.type !== 'game') return { status: 'excluded', reason: 'not-a-game', detail: cn.type };
  if (!cn.platforms.windows) return { status: 'excluded', reason: 'not-windows' };
  if (cn.releaseDate.comingSoon) return { status: 'coming-soon' };
  if (!cn.releaseDate.date) return { status: 'excluded', reason: 'missing-release-date' };
  const releaseDate = toIsoDate(cn.releaseDate.date);
  if (!releaseDate) return { status: 'excluded', reason: 'unparseable-release-date', detail: cn.releaseDate.date };
  return { status: 'released', releaseDate };
}

/**
 * 抓 Released_DESC 前若干页，对不在映射里的 appid 逐条补 appdetails。
 * 请求按 intervalMs 串行限速，失败指数退避至多 MAX_RETRIES 次；单条失败只记原因。
 */
export async function collectNewReleases({
  pages = config.mapping.steamListPages,
  knownAppids = [],
  fetchJson: requestJson = defaultFetchJson,
  sleep = defaultSleep,
  now = defaultNow,
  intervalMs = config.mapping.requestIntervalMs,
  pageSize = config.mapping.steamPageSize,
} = {}) {
  const seen = new Set([...knownAppids].map(String));
  const entries = [];
  const excluded = [];
  const today = now();
  let firstRequest = true;

  const request = async (url) => {
    let wait = firstRequest ? 0 : intervalMs;
    firstRequest = false;
    for (let attempt = 0; ; attempt += 1) {
      if (wait > 0) await sleep(wait);
      try {
        return await requestJson(url);
      } catch (error) {
        if (attempt >= MAX_RETRIES) throw error;
        wait = intervalMs * 2 ** attempt;
      }
    }
  };

  const fixed = Number.isInteger(pages) && pages > 0;
  const limit = fixed ? pages : Number.POSITIVE_INFINITY;
  for (let index = 0; index < limit; index += 1) {
    const start = index * pageSize;
    let page;
    try {
      page = parseSearchPage(await request(searchResultsUrl({ start, count: pageSize })));
    } catch (error) {
      // 不限页时，翻到列表末尾的 404 视为自然结束；固定窗口仍按失败处理。
      if (!fixed && index > 0 && error?.status === 404) break;
      throw error;
    }
    let fresh = 0;
    for (const item of page.items) {
      if (seen.has(item.appid)) continue;
      fresh += 1;
      seen.add(item.appid);
      const exclude = (reason, detail) => {
        excluded.push({ appid: item.appid, name: item.name, reason, ...(detail ? { detail } : {}) });
      };

      let cn;
      try {
        cn = parseAppDetails(await request(appDetailsUrl(item.appid, 'schinese')), item.appid);
      } catch (error) {
        exclude('details-failed', `schinese: ${error.message}`);
        continue;
      }
      if (!cn) {
        exclude('no-data', 'schinese');
        continue;
      }

      let en;
      try {
        en = parseAppDetails(await request(appDetailsUrl(item.appid, 'english')), item.appid);
      } catch (error) {
        exclude('details-failed', `english: ${error.message}`);
        continue;
      }
      if (!en) {
        exclude('no-data', 'english');
        continue;
      }

      const classified = classifyDetails(cn);
      if (classified.status === 'excluded') {
        exclude(classified.reason, classified.detail);
        continue;
      }
      if (classified.status === 'coming-soon') {
        exclude('coming-soon');
        continue;
      }
      if (!cn.name && !en.name) {
        exclude('missing-name');
        continue;
      }

      entries.push(buildMappingEntry({ appid: item.appid, cn, en, releaseDate: classified.releaseDate, today }));
    }
    if (page.totalCount > 0 && start + page.items.length >= page.totalCount) break;
    // 整页 appid 都已收录：发售列表按日期倒序，继续翻只会进入更旧的历史区，直接停止。
    if (!fixed && index > 0 && fresh === 0) break;
    if (!fixed && index + 1 >= MAX_MAPPING_PAGES) {
      console.warn(`[mapping] 已达到单轮扫描上限 ${MAX_MAPPING_PAGES} 页，提前停止`);
      break;
    }
  }

  return { entries, excluded };
}