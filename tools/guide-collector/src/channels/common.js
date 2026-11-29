// 渠道解析的公共引擎：分页链接发现、正文容器选择、标题提取与轻量清洗。
// 各渠道适配器只提供选择器与域名，真实站点结构变化时改适配器即可，不动采集主流程。
import * as cheerio from 'cheerio';
import { normalizeText, keyOfUrl } from '../util.js';
import { PaginationError } from '../errors.js';

const BASE_PAGE_SELECTORS = [
  '.pagination a',
  '.pagelist a',
  '.page-list a',
  '.pager a',
  '.pages a',
  '.page a',
  '#pages a',
  '.pagebar a',
  '.split-pages a',
  '.detail-page a',
  '.page-nav a',
  '.chapter-list a',
];

const BASE_CONTENT_SELECTORS = ['article', '.content', '#content', '.article-content'];
const BASE_TITLE_SELECTORS = ['h1'];

const STRIP_SELECTORS = [
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'nav',
  'footer',
  'aside',
  '.ad',
  '.ads',
  '.advert',
  '.advertisement',
  '.ad-box',
  '.share',
  '.share-box',
  '.related',
  '.recommend',
  '.copyright',
  '.statement',
  '.author-box',
  '.tags',
  '.pagelist',
  '.pagination',
  '.pages',
  '.page-detail',
  '.crumb',
  '.bread-crumb',
];

export function absUrl(href, base) {
  if (!href) return '';
  try {
    return new URL(String(href).trim(), base).href;
  } catch {
    return '';
  }
}

function sameOrigin(a, b) {
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    return (
      ua.hostname.toLowerCase().replace(/^www\./, '') ===
      ub.hostname.toLowerCase().replace(/^www\./, '')
    );
  } catch {
    return false;
  }
}

/**
 * 从 URL 反推页码。只认「短数字页码」写法，避免把文章 ID（如 /1562001.shtml）当页码。
 * 入口自身永远算第 1 页。
 */
export function inferPageNumber(url, entryUrl) {
  if (keyOfUrl(url) === keyOfUrl(entryUrl)) return 1;
  const patterns = [
    /[_-](\d{1,4})\.(?:s?html?|php|asp(?:x)?|jsp)(?:[?#].*)?$/i,
    /[?&](?:page|p)=(\d{1,4})(?:&.*)?$/i,
    /\/(?:page|p)[-_]?(\d{1,4})(?:\.\w+)?(?:[?#].*)?$/i,
    /[,/](\d{1,4})\.(?:s?html?|php|asp(?:x)?|jsp)(?:[?#].*)?$/i,
    /[_-](\d{1,4})$/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) {
      const page = Number.parseInt(match[1], 10);
      if (page >= 1) return page;
    }
  }
  return null;
}

/**
 * 收集入口页里候选分页链接。锚文本是纯数字时优先按文本，否则按 URL 形态推断。
 * 同一 URL 被标成两个页码时保守忽略，交给 buildPagePlan 去重。
 */
export function candidatePageLinks($, entryUrl, extraSelectors = []) {
  const selectors = [...new Set([...extraSelectors, ...BASE_PAGE_SELECTORS])];
  const byKey = new Map();
  for (const selector of selectors) {
    $(selector).each((_, element) => {
      const $el = $(element);
      const href = ($el.attr('href') ?? '').trim();
      if (!href || /^javascript:/i.test(href) || href.startsWith('#')) return;
      const url = absUrl(href, entryUrl);
      if (!url || !sameOrigin(url, entryUrl)) return;
      const text = normalizeText($el.text());
      let page = null;
      if (/^\d{1,4}$/.test(text)) page = Number.parseInt(text, 10);
      else page = inferPageNumber(url, entryUrl);
      if (!page || page < 1 || page > 999) return;
      const key = keyOfUrl(url);
      const previous = byKey.get(key);
      if (previous && previous.page !== page) return;
      byKey.set(key, { page, url });
    });
  }
  return [...byKey.values()];
}

/** 用相邻页的 URL 形态补齐省略号分页（如 1 2 3 … 8 中的缺页）。 */
function applyPageTemplate(sampleUrl, samplePage, targetPage) {
  const templates = [
    new RegExp(`([_-])${samplePage}(\\.\\w+)?`, 'i'),
    new RegExp(`([?&](?:page|p)=)${samplePage}(&|$)`, 'i'),
    new RegExp(`(/page[-_/]?)${samplePage}(/|\\.|$)`, 'i'),
    new RegExp(`([,/])${samplePage}(\\.\\w+)`, 'i'),
  ];
  for (const template of templates) {
    if (!template.test(sampleUrl)) continue;
    const next = sampleUrl.replace(template, (match, head, tail) => `${head}${targetPage}${tail ?? ''}`);
    if (next !== sampleUrl) return next;
  }
  return null;
}

function fillMissingPages(byPage) {
  const max = Math.max(...byPage.keys());
  const missing = [];
  for (let page = 1; page <= max; page += 1) {
    if (!byPage.has(page)) missing.push(page);
  }
  if (!missing.length) return;
  const samples = [...byPage.entries()].filter(([page]) => page !== 1);
  for (const target of missing) {
    let filled = null;
    for (const [samplePage, sampleUrl] of samples) {
      filled = applyPageTemplate(sampleUrl, samplePage, target);
      if (filled) break;
    }
    if (!filled) {
      throw new PaginationError(`分页不连续：第 ${target} 页缺失，且无法从已有链接推断`);
    }
    byPage.set(target, filled);
  }
}

/**
 * 把候选链接整理成有序页清单。返回 null 表示源站只有单页（应走 h2 切分）。
 * 页码必须从 1 连续；同页多链接、同链接多页码、超出上限都会抛 PaginationError。
 */
export function buildPagePlan(links, entryUrl, { maxPages = 120 } = {}) {
  const byPage = new Map();
  for (const link of links) {
    const page = Number(link?.page);
    const url = typeof link?.url === 'string' ? link.url : '';
    if (!Number.isInteger(page) || page < 1 || !url) continue;
    const existing = byPage.get(page);
    if (existing && keyOfUrl(existing) !== keyOfUrl(url)) {
      throw new PaginationError(`第 ${page} 页对应两个不同链接：${existing} / ${url}`);
    }
    byPage.set(page, url);
  }

  // “首页/当前页”这类与入口同址的链接不算独立分页。
  const entryKey = keyOfUrl(entryUrl);
  for (const [page, url] of [...byPage.entries()]) {
    if (page !== 1 && keyOfUrl(url) === entryKey) byPage.delete(page);
  }

  if (byPage.size === 0) return null;
  if (byPage.size === 1 && byPage.has(1)) return null;
  if (!byPage.has(1)) byPage.set(1, entryUrl);

  const max = Math.max(...byPage.keys());
  if (max > maxPages) {
    throw new PaginationError(`分页数异常：检测到 ${max} 页，超过上限 ${maxPages}`);
  }

  fillMissingPages(byPage);

  const numbers = [...byPage.keys()].sort((a, b) => a - b);
  for (let index = 0; index < numbers.length; index += 1) {
    if (numbers[index] !== index + 1) {
      throw new PaginationError(
        `分页不连续：期望第 ${index + 1} 页，实际为第 ${numbers[index]} 页`,
      );
    }
  }

  const seenUrls = new Set();
  return numbers.map((page) => {
    const url = byPage.get(page);
    const key = keyOfUrl(url);
    if (seenUrls.has(key)) {
      throw new PaginationError(`第 ${page} 页与其它页指向同一链接：${url}`);
    }
    seenUrls.add(key);
    return { page, url };
  });
}

/** 选正文容器：按渠道选择器顺序找第一个「有内容」的节点。 */
export function extractContentRoot($, selectors = []) {
  const ordered = [...new Set([...selectors, ...BASE_CONTENT_SELECTORS])];
  for (const selector of ordered) {
    const el = $(selector).first();
    if (!el.length) continue;
    const text = normalizeText(el.text());
    if (text.length > 0 || el.find('img').length > 0) return el;
  }
  return null;
}

/** 轻量清洗：只去掉脚本/样式/导航/广告/分页等噪声，不改写任何正文句子。04 会再做 HTML→Markdown 清洗。 */
export function cleanRoot($, root, extraSelectors = []) {
  const $clone = root.clone();
  const selectors = [...new Set([...extraSelectors, ...STRIP_SELECTORS])];
  $clone.find(selectors.join(',')).remove();
  // 源站尾部的专题引导段（「更多相关内容请关注：X专区」）没有 class，按文本特征整节点删除。
  $clone.find('p').each((_, el) => {
    if (/^更多相关内容请关注[：:]/.test(normalizeText($(el).text()))) $(el).remove();
  });
  $clone
    .find('*')
    .addBack()
    .contents()
    .filter((_, node) => node.type === 'comment')
    .remove();
  return $clone;
}

export function extractTitle($, selectors = []) {
  const ordered = [...new Set([...selectors, ...BASE_TITLE_SELECTORS])];
  for (const selector of ordered) {
    const el = $(selector).first();
    const text = normalizeText(el.text());
    if (text) return text;
  }
  return '';
}

export function countImages($el) {
  return $el.find('img').length + ($el.is('img') ? 1 : 0);
}
