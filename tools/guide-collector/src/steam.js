// Steam appdetails：拿官方元数据与素材地址（胶囊图/头图/截图）。
// 传输层可注入（离线测试用假 JSON），生产走真实 API。失败返回 null，由调用方回退游戏库条目。
import { config } from './config.js';

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  'янв': 1, 'фев': 2, 'мар': 3, 'апр': 4, 'мая': 5, 'май': 5, 'июн': 6, 'июл': 7, 'авг': 8,
  'сен': 9, 'окт': 10, 'ноя': 11, 'дек': 12,
};

export function toIsoDate(text = '') {
  const value = String(text ?? '').trim();
  let match = value.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  const monthNumber = (name) => {
    const lower = name.toLowerCase();
    return MONTHS[lower] ?? MONTHS[lower.slice(0, 3)];
  };
  match = value.match(/(\d{1,2})\s+([A-Za-zА-Яа-я]+),?\s+(\d{4})/);
  if (match && monthNumber(match[2])) {
    return `${match[3]}-${String(monthNumber(match[2])).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  }
  match = value.match(/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (match && monthNumber(match[1])) {
    return `${match[3]}-${String(monthNumber(match[1])).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
  }
  return '';
}

const detailsUrl = (appid) => {
  const url = new URL('https://store.steampowered.com/api/appdetails');
  url.searchParams.set('appids', String(appid));
  url.searchParams.set('l', 'schinese');
  url.searchParams.set('cc', 'CN');
  return url.href;
};

/** @returns {Promise<object|null>} appdetails 的 data 节点；查不到返回 null。 */
export async function fetchSteamDetails({ appid, fetcher, timeoutMs = config.fetch.timeoutMs }) {
  if (!appid) return null;
  const transport = fetcher ?? (async (url) => {
    const res = await fetch(url, {
      headers: { Cookie: 'birthtime=0; lastagecheckage=1-January-1970; mature_content=1' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
  try {
    const payload = await transport(detailsUrl(appid));
    const node = payload?.[String(appid)];
    if (!node || node.success === false) return null;
    return node.data ?? null;
  } catch (error) {
    console.warn(`[steam] appid ${appid} 查询失败：${error.message}`);
    return null;
  }
}

/** data → 本站 meta + 官方素材地址。 */
export function normalizeSteamData(data, fallbackTitle = '') {
  if (!data) return { meta: {}, assets: {} };
  const release = String(data.release_date?.date ?? '');
  return {
    meta: {
      nameCn: String(data.name ?? fallbackTitle),
      nameEn: fallbackTitle || String(data.name ?? ''),
      developer: (data.developers ?? [])[0] ?? '',
      publisher: (data.publishers ?? [])[0] ?? '',
      ...(toIsoDate(release) ? { releaseDate: toIsoDate(release) } : {}),
      genres: (data.genres ?? []).map((genre) => genre?.description).filter(Boolean),
      platforms: [
        data.platforms?.windows ? 'Windows' : '',
        data.platforms?.mac ? 'macOS' : '',
        data.platforms?.linux ? 'Linux' : '',
      ].filter(Boolean),
    },
    assets: {
      capsule: data.capsule_image ?? data.header_image ?? '',
      header: data.header_image ?? '',
      screenshots: (data.screenshots ?? []).map((shot) => shot?.path_full ?? '').filter(Boolean),
    },
  };
}
