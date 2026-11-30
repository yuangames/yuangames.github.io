// Steam 商店 API：中文名、开发商/发行商、发售日、类型、平台、配置需求与官方图片。
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { fetchJson, fetchText } from './http.js';
import { parseRequirements } from './requirements.js';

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

function reviewsUrl(appid) {
  const url = new URL(`https://store.steampowered.com/appreviews/${appid}`);
  url.searchParams.set('json', '1');
  url.searchParams.set('language', 'all');
  url.searchParams.set('purchase_type', 'all');
  url.searchParams.set('num_per_page', '0');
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

/** Steam 托管的透明游戏标识；失败即缺少 Logo 素材，不用截图冒充。 */
export function logoCandidatesFor(appid) {
  return appid ? [`https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/logo.png`] : [];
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

/** Steam 语言表：兼容支持标记表格与旧版带语言附注的列表。 */
export function parseLanguages(html = '') {
  const $ = cheerio.load(Array.isArray(html) ? html.join('') : html);
  const languages = { interface: [], audio: [], subtitles: [], source: 'steam' };
  const add = (kind, name) => {
    if (name && !languages[kind].includes(name)) languages[kind].push(name);
  };

  $('tr').each((_, row) => {
    const cells = $(row).find('td');
    if (cells.length < 4) return;
    const name = cells.eq(0).text().trim();
    ['interface', 'audio', 'subtitles'].forEach((kind, index) => {
      if (/[✔✓√]|yes|支持/i.test(cells.eq(index + 1).text())) add(kind, name);
    });
  });

  if (languages.interface.length || languages.audio.length || languages.subtitles.length) return languages;

  if (!$('li').length) {
    $('br').replaceWith('\n');
    const fullAudio = /完整音频|完全音频|full audio/i.test($.text());
    const plain = $('body').text().replace(/\r/g, '').split(/\n|<br\s*\/?>/i)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line && !/^\*/.test(line) && !/完整音频|完全音频|full audio/i.test(line));
    const names = plain.flatMap((line) => line.split(/[,，、]/).map((name) => name.replace(/\*+$/, '').trim())).filter(Boolean);
    for (const name of names) {
      add('interface', name);
      add('subtitles', name);
      if (fullAudio) add('audio', name);
    }
    if (languages.interface.length) return languages;
  }

  $('p, li').each((_, el) => {
    if ($(el).parents('li').length) return;
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (/完整音频|full audio/i.test(text)) return;
    const name = $(el).find('b, strong').first().text().trim();
    if (name) {
      const note = $(el).find('li').text().replace(/\s+/g, ' ');
      add('interface', name);
      add('subtitles', name);
      if (/不支持配音|not voice|no voice|не озвуч/i.test(note)) return;
      if (/仅[^。]*字幕|subtitles only|только субтитр/i.test(note)) return;
      if (/配音|voice|озвуч/i.test(note)) add('audio', name);
    } else if (/^[^<>]+$/.test($.html(el)) && !/完整音频|full audio|不支持/i.test(text)) {
      add('interface', text);
      add('subtitles', text);
      if (/完整音频|完全音频|full audio/i.test($.text())) add('audio', text);
    }
  });
  return languages.interface.length || languages.audio.length || languages.subtitles.length ? languages : undefined;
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
  // Steam 偶尔直接返回 ISO 日期，原样保留。
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  let match = value.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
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

function normalize(data, fallbackName, reviewSummary) {
  if (!data || data.success === false) return null;
  const release = data.release_date?.date ?? '';
  const yearMatch = release.match(/\d{4}/);
  const positive = reviewSummary?.total_positive;
  const negative = reviewSummary?.total_negative;
  const total = positive + negative;

  return {
    appid: String(data.steam_appid ?? ''),
    // schinese 下的 name 即官方中文名；未本地化时退回英文，此时与副标题相同。
    // 副标题保留来源站完整英文名，冒号、重制版与资料片后缀都属于游戏名。
    nameCn: (data.name ?? fallbackName ?? '').trim(),
    nameEn: (fallbackName ?? data.name ?? '').trim(),
    developer: firstOf(data.developers) ?? '',
    publisher: firstOf(data.publishers) ?? '',
    releaseText: release,
    releaseDate: toIsoDate(release),
    releaseYear: yearMatch ? Number.parseInt(yearMatch[0], 10) : null,
    // 来源站的 0.0 不是评分；Steam 未提供或分数无效时保持缺失。
    criticRating: Number.isInteger(data.metacritic?.score) && data.metacritic.score > 0 && data.metacritic.score <= 100
      ? data.metacritic.score
      : undefined,
    steamRating: Number.isInteger(positive) && Number.isInteger(negative) && positive > 0 && negative >= 0 && total > 0
      ? Math.round((positive / total) * 1000) / 10
      : undefined,
    steamReviewCount: Number.isInteger(total) && total > 0 ? total : undefined,
    genres: (data.genres ?? []).map((g) => g.description).filter(Boolean),
    languages: parseLanguages(data.languages ?? data.supported_languages ?? ''),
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
    pcMinimum: parseRequirements(data.pc_requirements?.minimum, 'steam'),
    pcRecommended: parseRequirements(data.pc_requirements?.recommended, 'steam'),
    capsule: data.capsule_image ?? data.header_image ?? '',
    header: data.header_image ?? '',
    // 价格不参与候选判定；正式发售的 PC 游戏仍按榜单、白名单或体积信号处理。
    isFree: Boolean(data.is_free),
    coverCandidates: coverCandidatesFor(String(data.steam_appid ?? ''), data.capsule_image ?? ''),
    screenshots: (data.screenshots ?? [])
      .map((shot) => shot.path_full ?? '')
      .filter(Boolean)
      .slice(0, config.image.screenshotCount),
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

const validReviewSummary = (summary) =>
  Number.isInteger(summary?.total_positive) && Number.isInteger(summary?.total_negative)
  && summary.total_positive > 0 && summary.total_negative >= 0;

/** 当前商店页把全部评价汇总放在 app_reviews_hash 的 data-props，接口异常时作为官方兜底。 */
export function parseStoreReviewSummary(html) {
  const $ = cheerio.load(html);
  const raw = $('[data-featuretarget="appreviews"]').first().attr('data-props');
  if (!raw) return undefined;
  try {
    const props = JSON.parse(raw);
    const totalPositive = props.summary_num_positive_reviews;
    const total = props.summary_num_reviews;
    if (!Number.isInteger(totalPositive) || !Number.isInteger(total) || totalPositive <= 0 || total < totalPositive) return undefined;
    return { total_positive: totalPositive, total_negative: total - totalPositive };
  } catch {
    return undefined;
  }
}

async function reviewSummary(appid) {
  try {
    const payload = await fetchJson(reviewsUrl(appid));
    const summary = payload?.success === 1 ? payload.query_summary : undefined;
    if (validReviewSummary(summary)) return summary;
  } catch (error) {
    console.warn(`[steam] appid ${appid} 评价汇总接口失败：${error.message}`);
  }
  try {
    const html = await fetchText(`https://store.steampowered.com/app/${appid}/?l=${config.steam.language}`, {
      headers: { Cookie: config.steam.cookies },
    });
    const summary = parseStoreReviewSummary(html);
    if (validReviewSummary(summary)) return summary;
  } catch (error) {
    console.warn(`[steam] appid ${appid} 商店页评价汇总兜底失败：${error.message}`);
  }
  // 评分缺失不能抹掉已取得的商店资料；resolveGame 会把缺项送入待审。
  return undefined;
}

/** 先按 appid 直取，失败再按名字搜索；strictAppid 用于必须保持既有身份的迁移。 */
export async function resolve({ appid, title }, options = {}) {
  if (options.strictAppid) {
    if (!/^\d+$/.test(String(appid ?? ''))) return null;
    try {
      const data = await appDetails(appid);
      if (!data || String(data.steam_appid) !== String(appid)) return null;
      return normalize(data, title, await reviewSummary(appid));
    } catch (error) {
      console.warn(`[steam] appid ${appid} 严格查询失败：${error.message}`);
      return null;
    }
  }
  try {
    if (appid) {
      const data = await appDetails(appid);
      if (data) return normalize(data, title, await reviewSummary(appid));
    }
  } catch (error) {
    console.warn(`[steam] appid ${appid} 查询失败：${error.message}`);
  }

  try {
    const { items } = await fetchJson(searchUrl(title));
    const hit = items?.[0];
    if (!hit?.id) return null;
    const data = await appDetails(hit.id);
    return normalize(data, title, await reviewSummary(hit.id));
  } catch (error) {
    console.warn(`[steam] 按名称搜索「${title}」失败：${error.message}`);
    return null;
  }
}
