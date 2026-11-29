// 游侠网补丁/Mod 频道适配器。
// 站点是服务端渲染的传统列表：列表页 /showclass/class16_<n>.html（游戏 MOD 频道），
// 详情页 /showpatch/<id>.html。普通 UA 可直接抓取，未观察到反爬拦截。
// 下载入口：详情页的「本地下载」按钮目标由 JS 混淆（/search?key=...），按 ADR-0006
// 只把详情页本身作为 page 入口记录，不解析混淆地址。
import { config } from '../config.js';
import { fetchText } from '../http.js';

export const adapterId = 'ali213';

const absolute = (value, base = config.ali213Base) => {
  if (!value) return '';
  try {
    return new URL(value, base).href;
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

const decodeEntities = (text) =>
  String(text ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const stripTags = (html) =>
  decodeEntities(String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();

const match = (pattern, text) => {
  const result = pattern.exec(text);
  return result ? decodeEntities(result[1]).trim() : '';
};

/** 找到 startMarker 对应 div 的内部 HTML（按 div 深度配对，容忍嵌套）。 */
function extractDivContent(html, startMarker) {
  const start = html.indexOf(startMarker);
  if (start < 0) return '';
  const from = start + startMarker.length;
  const token = /<div\b|<\/div>/gi;
  token.lastIndex = from;
  let depth = 1;
  let found;
  while ((found = token.exec(html))) {
    if (found[0].toLowerCase() === '</div>') {
      depth -= 1;
      if (depth === 0) return html.slice(from, found.index);
    } else {
      depth += 1;
    }
  }
  return html.slice(from);
}

/** 列表页：只取事实字段；游戏名从标题的《游戏名》前缀提取。 */
export function parseModList(html = '') {
  const chunks = String(html).split('<div class="c-list"').slice(1);
  const entries = [];
  for (const chunk of chunks) {
    const end = chunk.indexOf('<div class="fenye">');
    const body = end >= 0 ? chunk.slice(0, end) : chunk;
    const href = match(/href="(\/showpatch\/(\d+)\.html)"/, body);
    const title = match(/<a title="([^"]*)"[^>]*class="title"/, body);
    if (!href || !title) continue;
    const cover = absolute(match(/class="pic"><img[^>]*src="([^"]+)"/, body));
    const size = match(/大小：([^<]+)/, body);
    const updatedAt = match(/更新时间：([^<]+)/, body);
    const gameName = match(/^《([^》]+)》/, title);
    entries.push({
      sourceId: String(match(/showpatch\/(\d+)\.html/, href) || ''),
      title,
      url: absolute(href),
      gameName,
      gameEname: '',
      cover,
      size,
      updatedAt,
    });
  }
  return entries.filter((entry) => entry.sourceId && entry.url);
}

/** 详情页下载按钮：本地下载/网盘下载等，统一作为 page 入口（详情页 URL）。 */
function parseDownloadEntries(html, pageUrl) {
  const entries = [];
  const button = /<a[^>]*class="normalDownContainer\d+"[^>]*>([\s\S]*?)<\/a>/g;
  let found;
  while ((found = button.exec(html))) {
    const paragraphs = [...found[1].matchAll(/<p>([\s\S]*?)<\/p>/g)].map((item) => stripTags(item[1]));
    const format = paragraphs[0] || '本地下载';
    const sizeText = paragraphs.find((item) => /文件大小/.test(item)) || '';
    const size = sizeText.replace(/文件大小[:：]\s*/, '').trim();
    entries.push({
      label: '游侠下载页',
      format,
      url: pageUrl,
      size,
      version: '',
      host: hostOf(pageUrl),
      kind: 'direct',
      name: '',
      desc: '',
      latest: true,
    });
  }
  if (!entries.length && pageUrl) {
    entries.push({
      label: '游侠下载页',
      format: '本地下载',
      url: pageUrl,
      size: '',
      version: '',
      host: hostOf(pageUrl),
      kind: 'direct',
      name: '',
      desc: '',
      latest: true,
    });
  }
  return entries;
}

const AUTHOR_PATTERNS = [
  /由\s*([^\s，。、；;：:（）()【】\[\]<>]{1,30}?)\s*制作并上传/,
  /作者为?\s*(?:bilibili|微博|Youtube|YouTube|B站)?\s*[:：]?\s*([^\s，。、；;（）()【】\[\]<>]{1,30})/,
  /作者\s*[:：]\s*([^\s，。、；;（）()【】\[\]<>]{1,30})/,
  /上传者\s*[:：]\s*([^\s，。、；;（）()【】\[\]<>]{1,30})/,
];

const extractAuthor = (text) => {
  for (const pattern of AUTHOR_PATTERNS) {
    const value = match(pattern, text);
    if (value) return value;
  }
  return '';
};

/** 详情页：字段、正文、截图与原始下载入口。 */
export function parseModDetail(html = '', pageUrl = '') {
  const sourceId = match(/var global_id=(\d+)/, html);
  const title = match(/<h1>([\s\S]*?)<\/h1>/, html);
  const cover = absolute(match(/class="gamePic"[^>]*>\s*<img[^>]*src="([^"]+)"/, html));
  const updatedAt = match(/更新时间：<span>([^<]*)<\/span>/, html);
  const gameName = match(/所属游戏：<span>\s*<a[^>]*>([\s\S]*?)<\/a>/, html);
  const keyword = match(/sKeyword='([^']*)'/, html);
  const [keywordGame, keywordEname] = keyword.split(',');
  const content = extractDivContent(html, '<div class="pluginContent">');
  const contentText = stripTags(content);
  const screenshots = [...new Set(
    [...content.matchAll(/<img[^>]*src="([^"]+)"/g)].map((item) => absolute(item[1])),
  )].filter((url) => /^https:\/\//.test(url)).slice(0, config.image.screenshotCount);
  return {
    sourceId,
    title,
    url: absolute(pageUrl),
    gameName: gameName || (keywordGame || '').trim(),
    gameEname: (keywordEname || '').trim(),
    modAuthor: extractAuthor(contentText),
    modVersion: match(/当前版本\s*([0-9]+(?:\.[0-9A-Za-z]+)*)/, contentText),
    updatedAt,
    publishedAt: '',
    cover,
    screenshots,
    downloadEntries: parseDownloadEntries(html, pageUrl),
    originalUrl: '',
    content,
    directions: '',
    description: '',
    descriptionParagraphs: contentText ? [contentText] : [],
    descriptionSourceUrl: absolute(pageUrl),
  };
}

/** 扫描列表页窗口：逐页抓取 class16_<n>.html，按 sourceId 去重后截断。 */
export async function collectCandidates({
  window: windowSize = config.window,
  fetchText: fetcher = fetchText,
  sleep = async () => {},
  maxPages = 10,
} = {}) {
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new Error(`候选窗口无效：${windowSize}`);
  }
  const seen = new Map();
  for (let page = 1; seen.size < windowSize && page <= maxPages; page += 1) {
    const url = `${config.ali213Base}/showclass/class16_${page}.html`;
    const entries = parseModList(await fetcher(url));
    if (!entries.length) break;
    const before = seen.size;
    for (const entry of entries) {
      if (!seen.has(entry.sourceId)) seen.set(entry.sourceId, entry);
    }
    if (seen.size === before) break;
    if (seen.size < windowSize) await sleep(config.fetch.intervalMs);
  }
  return [...seen.values()].slice(0, windowSize);
}

/** 抓单个详情页。失败抛出，由调用方记入 detailFailed。 */
export async function fetchModDetail(sourceId, { fetchText: fetcher = fetchText } = {}) {
  const url = `${config.ali213Base}/showpatch/${sourceId}.html`;
  return parseModDetail(await fetcher(url), url);
}
