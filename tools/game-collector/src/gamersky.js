// 游民星空「最新单机大作一览」快照：只提供中文名与专题 slug，
// 用于补充映射中文名与观察未发售新游；匹配不到时如实标记，绝不猜。
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { indexEntries } from './game-list.js';
import { fetchJson as defaultFetchJson } from './http.js';
import { nameKey } from './namemap.js';

const GAMERSKY_ORIGIN = 'https://www.gamersky.com';
const GAMERSKY_HOST = 'www.gamersky.com';
// 专题页只认 /z/<slug>/：单段 slug + 结尾斜杠，排除 /z/ 根、字母索引与文章页。
const TOPIC_PATH = /^\/z\/([^/]+)\/$/;

const STEAM_API = 'https://store.steampowered.com/api/';

const steamUrl = (path, params) => {
  const url = new URL(path, STEAM_API);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  return url.href;
};

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const toIsoDay = (value) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
};

/** 解析热榜页的专题链接；结构变化导致一条都解析不出时显式失败。 */
export function parseHotList(html) {
  const $ = cheerio.load(html ?? '');
  const entries = [];
  const seen = new Set();
  $('a[href*="/z/"]').each((_, el) => {
    const href = ($(el).attr('href') ?? '').trim();
    if (!href || href.startsWith('#')) return;
    let url;
    try {
      url = new URL(href, GAMERSKY_ORIGIN);
    } catch {
      return;
    }
    if (url.protocol !== 'https:' || url.hostname !== GAMERSKY_HOST) return;
    const match = url.pathname.match(TOPIC_PATH);
    if (!match || match[1] === 'list_letter') return;
    const nameCn = $(el).text().replace(/\s+/g, ' ').trim();
    if (!nameCn) return;
    const gamerskyUrl = `${GAMERSKY_ORIGIN}/z/${match[1]}/`;
    if (seen.has(gamerskyUrl)) return;
    seen.add(gamerskyUrl);
    entries.push({ nameCn, gamerskyUrl });
  });
  if (entries.length === 0) {
    throw new Error('游民星空热榜解析为空：页面结构可能已变化');
  }
  return entries;
}

const appdetailsUrl = (appid) =>
  steamUrl('appdetails', {
    appids: appid,
    l: config.steam.language,
    cc: config.steam.country,
  });

const storesearchUrl = (term) =>
  steamUrl('storesearch/', {
    term,
    l: config.steam.language,
    cc: config.steam.country,
  });

const unmatchedRecord = ({ appid = null, item, reason, detail = '' }) => ({
  appid,
  nameCn: item.nameCn,
  gamerskyUrl: item.gamerskyUrl,
  reason,
  detail,
});

const unmatchedEntry = ({ appid = null, nameEn = '', item, today }) => ({
  appid,
  nameEn,
  nameCn: item.nameCn,
  nameCnSource: 'gamersky',
  gamerskyUrl: item.gamerskyUrl,
  matchStatus: 'unmatched',
  updatedAt: today,
});

const baseEntry = ({ appid, nameEn = '', item, today }) => ({
  appid,
  nameEn,
  nameCn: item.nameCn,
  nameCnSource: 'gamersky',
  gamerskyUrl: item.gamerskyUrl,
  updatedAt: today,
});

/** 采集一轮游民快照：映射内匹配 → storesearch 反查 → appdetails 判发售状态。 */
export async function collectGamersky({
  html,
  games = [],
  fetchJson = defaultFetchJson,
  sleep = defaultSleep,
  now = () => new Date(),
} = {}) {
  const items = parseHotList(html);
  const { byName } = indexEntries(games);
  const today = toIsoDay(typeof now === 'function' ? now() : now);
  const main = [];
  const comingSoon = [];
  const pending = [];
  const unmatched = [];

  let requested = false;
  const request = async (url) => {
    if (requested) await sleep(config.mapping.requestIntervalMs);
    requested = true;
    return fetchJson(url);
  };

  for (const item of items) {
    const key = nameKey(item.nameCn);
    const hits = byName.get(key) ?? [];
    const appids = [...new Set(hits.filter((hit) => hit.appid != null).map((hit) => String(hit.appid)))];

    const fail = (reason, detail = '') => {
      unmatched.push(unmatchedRecord({ item, reason, detail }));
      comingSoon.push(unmatchedEntry({ item, today }));
    };

    let appid;
    let nameEn = '';
    if (appids.length === 1) {
      appid = appids[0];
      nameEn = hits.find((hit) => String(hit.appid) === appid)?.nameEn ?? '';
    } else if (appids.length > 1) {
      // 同名多条映射无法判定归属，不猜。
      fail('ambiguous-mapping', appids.join(','));
      continue;
    } else {
      let candidate;
      try {
        candidate = (await request(storesearchUrl(item.nameCn)))?.items?.[0];
      } catch (error) {
        fail('storesearch-failed', error.message);
        continue;
      }
      // 只认首条与游民中文名归一化后完全相等的命中，其余一律 unmatched。
      if (!candidate) {
        fail('storesearch-empty');
        continue;
      }
      if (nameKey(candidate.name ?? '') !== key) {
        fail('storesearch-mismatch', String(candidate.name ?? ''));
        continue;
      }
      appid = String(candidate.id);
    }

    const markAppdetailsFailure = (detail) => {
      unmatched.push(unmatchedRecord({ appid, item, reason: 'appdetails-failed', detail }));
      comingSoon.push(unmatchedEntry({ appid, nameEn, item, today }));
    };

    let node;
    try {
      node = (await request(appdetailsUrl(appid)))?.[appid];
    } catch (error) {
      markAppdetailsFailure(error.message);
      continue;
    }
    if (!node?.success || !node.data) {
      markAppdetailsFailure('appdetails 无有效数据');
      continue;
    }

    const entry = baseEntry({ appid, nameEn, item, today });
    const release = node.data.release_date;
    if (release?.coming_soon === true) {
      comingSoon.push({ ...entry, matchStatus: 'matched' });
      pending.push({ ...entry });
      continue;
    }
    if (release?.coming_soon !== false) {
      markAppdetailsFailure('appdetails 缺少发售状态');
      continue;
    }

    main.push(entry);
    pending.push({ ...entry });
  }

  return { main, comingSoon, pending, unmatched };
}