// Steam 商店 API：中文名、开发商/发行商、发售日、类型、平台、配置需求与官方图片。
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { fetchJson } from './http.js';

const apiUrl = (path) => new URL(path, 'https://store.steampowered.com/api/');

function searchUrl(term) {
  const url = apiUrl('storesearch/');
  url.searchParams.set('term', term);
  url.searchParams.set('l', config.steam.language);
  url.searchParams.set('cc', config.steam.country);
  return url.href;
}

function detailsUrl(appid) {
  const url = apiUrl('appdetails');
  url.searchParams.set('appids', String(appid));
  url.searchParams.set('l', config.steam.language);
  url.searchParams.set('cc', config.steam.country);
  return url.href;
}

const cdn = (appid, file) =>
  `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/${file}`;

/**
 * 封面候选链：库横图（1920×620）最清晰，header（460×215）次之，胶囊大图再次，
 * API 的 capsule_image（231×87）只作末位兜底——放大到头版会明显发虚。
 */
export function coverCandidatesFor(appid, capsule = '') {
  const list = ['library_hero.jpg', 'header.jpg', 'capsule_616x353.jpg'].map((file) =>
    cdn(appid, file),
  );
  return [...list, capsule].filter(Boolean);
}

/** pc_requirements 是 HTML 片段，拆成一行一条的纯文本。 */
export function parseSpecLines(html = '') {
  if (!html) return [];
  const $ = cheerio.load(html);
  const lines = [];
  $('li').each((_, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text) lines.push(text);
  });
  if (lines.length === 0) {
    $('p, div, strong').each((_, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text && !lines.includes(text)) lines.push(text);
    });
  }
  // 去掉 Steam 惯常附带的「*32 位与 64 位」脚注之外的冗余空行。
  return lines.filter((line) => line.length > 1).slice(0, 12);
}

function firstOf(list) {
  return Array.isArray(list) && list.length > 0 ? list[0] : undefined;
}

const MONTHS = {
  // 英语月份顺带覆盖 Steam 的英文返回。
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  // 俄语：俄历日期常用第二格（18 мая），也保留第一格写法。
  янв: 1, фев: 2, мар: 3, апр: 4, май: 5, июн: 6, июл: 7, авг: 8, сен: 9, окт: 10, ноя: 11, дек: 12,
  января: 1, февраля: 2, марта: 3, апреля: 4, мая: 5, июня: 6, июля: 7, августа: 8,
  сентября: 9, октября: 10, ноября: 11, декабря: 12,
  январь: 1, февраль: 2, март: 3, апрель: 4, июнь: 6, июль: 7, август: 8,
  сентябрь: 9, октябрь: 10, ноябрь: 11, декабрь: 12,
};

/** "2015年5月18日" / "18 мая 2015" / "May 18, 2015" -> YYYY-MM-DD；解析不出返回空串。 */
export function toIsoDate(text = '') {
  const value = text.trim().replace(/([A-Za-zА-Яа-я]+)\./g, '$1');
  let match = value.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;

  const monthNumber = (name) => {
    const lower = name.toLowerCase();
    return MONTHS[lower] ?? MONTHS[lower.slice(0, 3)];
  };

  match = value.match(/(\d{1,2})\s+([A-Za-zА-Яа-я]+),?\s+(\d{4})/);
  if (match) {
    const month = monthNumber(match[2]);
    if (month) return `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  }

  match = value.match(/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (match) {
    const month = monthNumber(match[1]);
    if (month) return `${match[3]}-${String(month).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
  }
  return '';
}

/** 资料片与 DLC 名不属于游戏本体，副标题统一还原为本体名。 */
function stripExpansion(name) {
  return String(name ?? '')
    .replace(/\s*(?:Expansion\s*|—\s*|- |:\s*).+$/i, '')
    .trim();
}

function normalize(data, fallbackName) {
  if (!data || data.success === false) return null;
  const release = data.release_date?.date ?? '';
  const yearMatch = release.match(/\d{4}/);

  return {
    appid: String(data.steam_appid ?? ''),
    // schinese 下的 name 即官方中文名；未本地化时退回英文，此时与副标题相同。
    // 源站标题可能带 DLC/资料片后缀，作为副标题时要还原为本体名。
    nameCn: (data.name ?? fallbackName ?? '').trim(),
    nameEn: stripExpansion(fallbackName ?? data.name ?? ''),
    developer: firstOf(data.developers) ?? '',
    publisher: firstOf(data.publishers) ?? '',
    releaseText: release,
    releaseDate: toIsoDate(release),
    releaseYear: yearMatch ? Number.parseInt(yearMatch[0], 10) : null,
    genres: (data.genres ?? []).map((g) => g.description).filter(Boolean),
    shortDescription: (data.short_description ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300),
    platforms: [
      data.platforms?.windows ? 'Windows' : '',
      data.platforms?.mac ? 'macOS' : '',
      data.platforms?.linux ? 'Linux' : '',
    ].filter(Boolean),
    pcMinimum: parseSpecLines(data.pc_requirements?.minimum),
    pcRecommended: parseSpecLines(data.pc_requirements?.recommended),
    capsule: data.capsule_image ?? data.header_image ?? '',
    header: data.header_image ?? '',
    // 免费游玩通常不在「3A 大作」范围内，采集时直接排除。
    isFree: Boolean(data.is_free),
    coverCandidates: coverCandidatesFor(String(data.steam_appid ?? ''), data.capsule_image ?? ''),
    screenshots: (data.screenshots ?? [])
      .map((shot) => shot.path_full ?? '')
      .filter(Boolean)
      .slice(0, config.image.maxPerEntry),
    storeUrl: `https://store.steampowered.com/app/${data.steam_appid}/?l=schinese`,
  };
}

async function appDetails(appid) {
  const payload = await fetchJson(detailsUrl(appid), {
    headers: { Cookie: config.steam.cookies },
  });
  const node = payload?.[String(appid)];
  if (!node || node.success === false) return null;
  return node.data;
}

/** 正式发售且支持 PC 才允许进入发布流程；日期缺失不能视为已发售。 */
export function isReleasedPcGame(game, currentDate = new Date().toISOString().slice(0, 10)) {
  const releaseDate = game.releaseDate || toIsoDate(game.releaseText ?? '');
  return game.platforms?.includes('Windows') === true && Boolean(releaseDate) && releaseDate <= currentDate;
}

/** 先按 appid 直取，失败再按名字搜索。源站条目自带 data-appid 时最稳。 */
export async function resolve({ appid, title }) {
  try {
    if (appid) {
      const data = await appDetails(appid);
      if (data) return normalize(data, title);
    }
  } catch (error) {
    console.warn(`[steam] appid ${appid} 查询失败：${error.message}`);
  }

  try {
    const { items } = await fetchJson(searchUrl(title));
    const hit = items?.[0];
    if (!hit?.id) return null;
    const data = await appDetails(hit.id);
    return normalize(data, title);
  } catch (error) {
    console.warn(`[steam] 按名称搜索「${title}」失败：${error.message}`);
    return null;
  }
}
