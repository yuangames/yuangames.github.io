// 源站解析：只取事实性字段，不碰下载表单、磁力链与破解说明。
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { fetchText } from './http.js';
import { parseRequirements } from './requirements.js';
import { extractDescriptionParagraphs } from './description.js';

const absolute = (href) => (href ? new URL(href, config.sourceBase).href : '');

/** 列表页里带分页路径的数字 id，如 /4483-the-witcher-3.html -> 4483。 */
export const sourceIdFromUrl = (url) => {
  const match = /\.html$/i.test(url) ? url.match(/\/(\d+)-[^/]*\.html$/i) : url.match(/\/(\d+)\/?$/);
  return match?.[1] ?? null;
};

const splitValues = (text) => [...new Set((text ?? '').split(/[,;、，；]|\s+\/\s+/).map((value) => value.trim()).filter(Boolean))];

function parseLanguages($) {
  const languageValue = (prefix) => {
    const label = $('.ul-details__label').filter((_, el) => {
      const text = $(el).text().toLowerCase();
      return text.startsWith(prefix);
    }).first();
    // 只认详情字段表；版本说明、补丁名单中的俄语不是游戏全部语言支持。
    return label.parent().clone().children('.ul-details__label').remove().end().text();
  };
  const languages = {
    interface: splitValues(languageValue('язык интерфейса')),
    audio: splitValues(languageValue('язык озвучки')),
    subtitles: splitValues(languageValue('язык субтитров')),
    source: 'byrutgame',
  };
  return Object.values(languages).some((value) => Array.isArray(value) && value.length) ? languages : undefined;
}

function parseRequirementsSections($) {
  const result = {};
  const section = (pattern) => {
    const heading = $('.sistreq, .system-requirements, .sysreq, .requirements').find('h3, h4, h5')
      .filter((_, el) => pattern.test($(el).text())).first();
    const html = heading.nextUntil('h3, h4, h5').map((_, el) => $.html(el)).get().join('');
    return parseRequirements(html, 'byrutgame');
  };
  result.pcMinimum = section(/минималь|minimum/i);
  result.pcRecommended = section(/рекоменду|recommended/i);
  return result;
}

const number = (text) => {
  const digits = (text ?? '').replace(/[^\d]/g, '');
  return digits ? Number.parseInt(digits, 10) : 0;
};

/**
 * 一页列表。条目的外层是 article.short_item；置顶轮播区里的条目是编辑推荐的重复项，
 * 排除掉，否则同一款游戏会在候选池里反复出现。
 */
export function parseListPage(html) {
  const $ = cheerio.load(html);
  const entries = [];

  $('article.short_item')
    .not('.pinned_line article, .carusel-box article, .fixnews article')
    .each((_, el) => {
      const $el = $(el);
      const link = $el.find('.short_title a').first();
      const url = absolute(link.attr('href') ?? '');
      if (!url) return;

      const sourceId = sourceIdFromUrl(url);
      if (!sourceId) return;

      const img = $el.find('.short_img img').first();
      const cover = img.attr('data-src') ?? img.attr('src') ?? '';
      const appid = $el.find('.short_img').attr('data-appid');

      entries.push({
        sourceId,
        url,
        // 源站标题基本就是英文原名，正好用作副标题。
        title: (link.text() ?? '').trim(),
        year: number($el.find('.short_year').first().text()),
        downloads: number($el.find('.downloads').first().text()),
        sizeText: ($el.find('.short_size').first().text() ?? '').trim(),
        appid: appid && /^\d+$/.test(appid) ? appid : null,
        cover: cover.startsWith('data:') ? '' : absolute(cover),
      });
    });

  return entries;
}

/** TOP 250 页面有多个榜单，只认 data-tab-key=top 的「全部时间榜」。 */
export function parseTopPage(html) {
  const $ = cheerio.load(html);
  const pane = $('.cat-pane[data-tab-key="top"]').first();
  if (!pane.length) return [];
  return parseListPage(pane.html() ?? '').map((entry, index) => ({
    ...entry,
    topRank: index + 1,
  }));
}

/** 详情页：提取事实字段，不碰下载表单、磁力链与破解说明。 */
export function parseDetailPage(html, pageUrl = '') {
  const $ = cheerio.load(html);
  const title = $('h1').first().text().trim();
  const clean = (value) => (value ?? '').replace(/\s+/g, ' ').trim();
  const detailValue = (label) => $('.ul-details li')
    .filter((_, el) => clean($(el).find('.ul-details__label').first().text()).startsWith(label))
    .first()
    .clone()
    .children('.ul-details__label')
    .remove()
    .end()
    .text();
  const developer = detailValue('Разработчик');
  const publisher = detailValue('Издатель');
  const imageUrl = (el) => {
    const $el = $(el);
    const value = $el.attr('data-src') ?? $el.attr('src') ?? '';
    if (value.startsWith('data:')) return '';
    const url = absolute(value);
    return /^https?:\/\//.test(url) ? url : '';
  };
  const content = $('article.main_content');
  const contentImages = content.length > 0 ? content : $('body');
  const images = [...new Set(
    contentImages.find('div.game-window__body img, .full-story img, .news-text img, .scrblock img, .poster-imgbox img')
      .map((_, el) => imageUrl(el))
      .get()
      .filter(Boolean),
  )];
  const coverImage = contentImages.find('div.game-window__body img, .poster-imgbox img').first();
  const cover = imageUrl(coverImage);
  const logoImage = $('img')
    .filter((_, el) => /логотип|logo/i.test($(el).attr('alt') ?? '') || /(?:^|[/_-])logo\.(webp|png|jpe?g)$/i.test($(el).attr('src') ?? ''))
    .first();
  const logo = imageUrl(logoImage);
  const screenshotUrl = (el) => {
    const $el = $(el);
    const link = $el.is('a') ? $el : $el.closest('a');
    // 缩略图只用于页面展示，下载可点击的原图；推荐位指向其他页面的链接不能当截图。
    const href = link.attr('href') ?? '';
    const isImageLink = /\.(?:avif|webp|png|jpe?g)(?:[?#]|$)/i.test(href);
    const full = isImageLink
      ? new URL(href, href.startsWith('/') ? 'https://img.byrutgame.org' : config.sourceBase).href
      : link.length ? '' : imageUrl($el);
    return /^https?:\/\//.test(full) && full !== cover && full !== logo ? full : '';
  };
  const screenshots = [...new Set(
    contentImages.find('.scrblock img, .screenshots img, .game-screenshots img, a[href] img')
      .map((_, el) => screenshotUrl(el))
      .get(),
  )].filter((src) => src && !/\/thumbs\//.test(src));
  const downloadSizes = [...new Set(
    $('.itemdown_size, .dist_size')
      .map((_, el) => ($(el).text() ?? '').replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean),
  )];
  const releaseText = ($('.dateym').first().text() ?? '').trim();
  const statusText = $('.subver, .subver_info, .info-basictor__value, .hv-badge, .status-badge')
    .map((_, el) => `${$(el).attr('data-info') ?? ''} ${$(el).text() ?? ''}`)
    .get()
    .join(' ');
  const url = absolute($('link[rel="canonical"]').attr('href') ?? pageUrl);
  const description = extractDescriptionParagraphs($, $('.game_desc').first());
  return {
    title,
    url,
    sourceVersion: clean($('.subhnamever.js-ver').first().text()),
    sourceUpdatedAt: clean($('.tquote time').first().text()),
    developer: clean(developer),
    publisher: clean(publisher),
    images,
    cover,
    screenshots,
    logo,
    descriptionParagraphs: description.paragraphs,
    descriptionError: description.error,
    descriptionSourceUrl: url,
    downloadSizes,
    releaseText,
    languages: parseLanguages($),
    ...parseRequirementsSections($),
    earlyAccess: /ранний доступ|early access/i.test(statusText),
    // “без эмулятора” 表示无模拟器，是原生移植的正面信号，不能当成排除理由。
    unofficialPort: /неофиц|unofficial|эмулятор|emulat/i.test(statusText.replace(/без\s+эмулятора/gi, '')),
  };
}

/** 抓全 TOP 250：首屏来自页面，其余分片走页面自身的 AJAX 接口。 */
export async function collectTopCandidates({ fetchPage = fetchText } = {}) {
  const pageUrl = `${config.sourceBase}/top-torrent-games/`;
  const html = await fetchPage(pageUrl);
  const $ = cheerio.load(html);
  const nav = $('.cat-pane[data-tab-key="top"] .cat-more').first();
  const query = {
    mod: 'taby_kategorij',
    cat: nav.attr('data-cat') ?? '',
    tab: nav.attr('data-tab') ?? '',
    v: nav.attr('data-v') ?? '',
  };
  const seen = new Map();
  const add = (entry) => {
    if (seen.size >= 250 || seen.has(entry.sourceId)) return;
    seen.set(entry.sourceId, { ...entry, topRank: seen.size + 1 });
  };
  parseTopPage(html).forEach(add);

  // 首屏按钮可能只渲染少数页码；顺序请求到 250 或空页，避免导航显示造成隐性截断。
  if (nav.length) {
    for (let page = 2; seen.size < 250; page += 1) {
      const url = new URL('/engine/ajax/controller.php', config.sourceBase);
      for (const [key, value] of Object.entries({ ...query, page })) url.searchParams.set(key, String(value));
      const fragment = await fetchPage(url.href);
      const entries = parseListPage(fragment);
      if (!entries.length) break;
      const before = seen.size;
      entries.forEach(add);
      if (seen.size === before) break;
    }
  }
  return [...seen.values()];
}

/** 游戏名去重键：忽略大小写、空格与标点，中文名和英文名都能用。 */
const titleKey = (value) => String(value ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

// 防止站点把越界页码重定向回首页造成死循环；正常站点远达不到这个上限。
const MAX_SCAN_PAGES = 5000;

/**
 * 扫描列表页。pages=0 表示不限页，一直翻到没有下一页（空页或 404）。
 * 每一页都按「源站 ID + 游戏名」去重，跨页重复只保留第一次出现的条目；
 * 已发布游戏也在结果里，交给 runDaily 刷新。固定 pages>0 时与传统窗口行为一致：
 * 只扫该窗口，任一分页失败即整轮失败。
 */
export async function collectCandidates({ pages = config.listPages, fetchPage = fetchText } = {}) {
  const fixed = Number.isInteger(pages) && pages > 0;
  const limit = fixed ? pages : Number.POSITIVE_INFINITY;
  const seenIds = new Set();
  const seenTitles = new Set();
  const entries = new Map();
  let duplicatePages = 0;
  for (let page = 1; page <= limit; page += 1) {
    const url = page === 1 ? `${config.sourceBase}/` : `${config.sourceBase}/page/${page}/`;
    let html;
    try {
      html = await fetchPage(url);
    } catch (error) {
      // 不限页时，翻过最后一页的 404 就是自然结束；固定窗口仍按失败处理。
      if (!fixed && page > 1 && error?.status === 404) break;
      throw error;
    }
    const items = parseListPage(html);
    if (!items.length) break;
    let fresh = 0;
    for (const entry of items) {
      const key = titleKey(entry.title);
      const duplicate = seenIds.has(String(entry.sourceId))
        || Boolean(entry.appid && seenIds.has(String(entry.appid)))
        || (key && seenTitles.has(key));
      if (!duplicate) fresh += 1;
      seenIds.add(String(entry.sourceId));
      if (entry.appid) seenIds.add(String(entry.appid));
      if (key) seenTitles.add(key);
      // 重复项不进入候选，避免同一款游戏在报告与队列里出现多次。
      if (!duplicate && !entries.has(entry.sourceId)) entries.set(entry.sourceId, entry);
    }
    if (!fixed) {
      // 连续两页都没有新条目，通常是越界页码被重定向回首页，正常结束。
      duplicatePages = fresh === 0 ? duplicatePages + 1 : 0;
      if (duplicatePages >= 2) {
        console.log(`[source] 连续两页没有新游戏，停止翻页（累计 ${entries.size} 条）`);
        break;
      }
      if (page >= MAX_SCAN_PAGES) {
        console.warn(`[source] 已达到单轮扫描上限 ${MAX_SCAN_PAGES} 页，提前停止`);
        break;
      }
      if (page % 50 === 0) console.log(`[source] 已扫描 ${page} 页，累计 ${entries.size} 条`);
    }
  }
  return [...entries.values()];
}

export async function fetchDetail(url) {
  return parseDetailPage(await fetchText(url), url);
}
