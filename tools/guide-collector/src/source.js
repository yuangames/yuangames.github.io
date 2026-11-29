// 系列抓取：发现分页结构 → 逐页取正文 → 规范化为本站页序列。
// 两种切分方式：
//   source-page  源站本身就是多页，本站页码与源页码一一对应；
//   by-h2        源站是单页长文，按 h2 边界自动切页。
// 任一环节失败都抛出可识别错误，由上层 markSkipped 记录；本函数绝不返回半成品。
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { httpText } from './http.js';
import { sha256, stableStringify, normalizeText, sleep, keyOfUrl } from './util.js';
import { resolveChannel, pickEntryUrl } from './channels/index.js';
import {
  candidatePageLinks,
  buildPagePlan,
  extractContentRoot,
  extractTitle,
  cleanRoot,
  countImages,
} from './channels/common.js';
import { splitByH2 } from './split.js';
import {
  EmptyContentError,
  GuideFetchError,
  MissingEntryUrlError,
  PageFetchError,
  PaginationError,
} from './errors.js';

/** 清洗后正文的稳定哈希：只看页码、标题与纯文本，不看 HTML 标签写法，键序不敏感。 */
export function hashBlocks(blocks) {
  const payload = (blocks ?? []).map((block) => ({
    page: block.page,
    title: block.title,
    text: normalizeText(cheerio.load(block.html ?? '')('body').text()),
  }));
  return sha256(stableStringify(payload));
}

/**
 * 抓取一个系列的全部页面。
 *
 * @param {object} pick data/picks.json 条目；至少需要 channel 或 sourceUrl（seriesUrl/entryUrl 亦可）。
 * @param {object} [options]
 * @param {string} [options.channel] 显式渠道 id，覆盖 picks 推断。
 * @param {string} [options.entryUrl] 显式入口 URL（测试/调试用）。
 * @param {Function} [options.http] 可注入的传输函数 (url, options) => html，便于离线 fixture 驱动。
 * @returns {Promise<{sourceUrl:string, contentHash:string, pages:number, splitMode:'source-page'|'by-h2', channel:string, blocks:Array}>}
 */
export async function fetchSeries(pick, options = {}) {
  if (!pick || typeof pick !== 'object') {
    throw new GuideFetchError('fetchSeries 需要一个 picks 条目对象', 'invalid-pick');
  }

  const channel = resolveChannel(pick, options.channel ?? options.channelId ?? null);
  const entryUrl = options.entryUrl ?? pickEntryUrl(pick);
  if (!entryUrl) {
    throw new MissingEntryUrlError(
      `缺少入口 URL：请在 picks 条目补 sourceUrl/seriesUrl/entryUrl，或在调用时传 entryUrl`,
    );
  }

  const timeoutMs = options.timeoutMs ?? config.fetch.timeoutMs;
  const retries = options.retries ?? config.fetch.retries;
  const maxPages = options.maxPages ?? config.fetch.maxPages;
  const intervalMs = options.intervalMs ?? config.fetch.intervalMs;
  const pause = options.sleep ?? sleep;
  const transport = options.http ?? httpText;

  const load = (url, referer) => transport(url, { referer, timeoutMs, retries });

  let entryHtml;
  try {
    entryHtml = await load(entryUrl, entryUrl);
  } catch (error) {
    throw new PageFetchError(`入口页抓取失败（${entryUrl}）：${error.message}`, { cause: error });
  }

  const $entry = cheerio.load(entryHtml);
  const baseTitle = String(pick.title ?? pick.series ?? '攻略');

  // 先发现分页结构；没有多页就按单页长文走 h2 切分。
  const links = candidatePageLinks($entry, entryUrl, channel.pageSelectors);
  const plan = buildPagePlan(links, entryUrl, { maxPages });

  let splitMode;
  let blocks = [];

  if (plan) {
    splitMode = 'source-page';
    for (let index = 0; index < plan.length; index += 1) {
      const target = plan[index];
      if (index > 0) await pause(intervalMs);

      let html = entryHtml;
      if (keyOfUrl(target.url) !== keyOfUrl(entryUrl)) {
        try {
          html = await load(target.url, entryUrl);
        } catch (error) {
          throw new PageFetchError(
            `第 ${target.page} 页抓取失败（${target.url}）：${error.message}`,
            { cause: error },
          );
        }
      }

      const $ = cheerio.load(html);
      const root = extractContentRoot($, channel.contentSelectors);
      if (!root) {
        throw new EmptyContentError(`第 ${target.page} 页找不到正文容器（${target.url}）`);
      }
      const cleaned = cleanRoot($, root, channel.stripSelectors);
      const bodyHtml = (cleaned.html() ?? '').trim();
      const textLength = normalizeText(cleaned.text()).length;
      if (!textLength && countImages(cleaned) === 0) {
        throw new EmptyContentError(`第 ${target.page} 页正文为空（${target.url}）`);
      }
      const title = extractTitle($, channel.titleSelectors) || `${baseTitle}（第 ${target.page} 页）`;
      blocks.push({
        page: target.page,
        sourceUrl: target.url,
        title,
        html: bodyHtml,
        splitMode,
        textLength,
        headingCount:
          cleaned.find('h2').length
          + (channel.headingSelectors?.length ? cleaned.find(channel.headingSelectors.join(',')).length : 0),
      });
    }
  } else {
    splitMode = 'by-h2';
    const root = extractContentRoot($entry, channel.contentSelectors);
    if (!root) {
      throw new EmptyContentError(`入口页找不到正文容器（${entryUrl}）`);
    }
    const cleaned = cleanRoot($entry, root, channel.stripSelectors);
    const docTitle = extractTitle($entry, channel.titleSelectors) || baseTitle;
    const parts = splitByH2($entry, cleaned, {
      docTitle,
      fallbackTitle: baseTitle,
      headingSelectors: channel.headingSelectors,
    });
    blocks = parts.map((part, index) => ({
      page: index + 1,
      sourceUrl: entryUrl,
      title: part.title || `${docTitle}（第 ${index + 1} 页）`,
      html: part.html,
      splitMode,
      textLength: part.textLength,
      headingCount: part.headingCount,
    }));
  }

  if (blocks.length === 0) {
    throw new EmptyContentError(`系列没有任何可用页面（${entryUrl}）`);
  }
  if (blocks.length > maxPages) {
    throw new PaginationError(`页数异常：共 ${blocks.length} 页，超过上限 ${maxPages}`);
  }
  for (let index = 0; index < blocks.length; index += 1) {
    if (blocks[index].page !== index + 1) {
      throw new PaginationError(`页码异常：期望第 ${index + 1} 页，实际为第 ${blocks[index].page} 页`);
    }
  }

  return {
    sourceUrl: entryUrl,
    contentHash: hashBlocks(blocks),
    pages: blocks.length,
    splitMode,
    channel: channel.id,
    blocks,
  };
}
