// 游民星空下载中心「游戏MOD」频道适配器。
// 实测（2026-11）：专用 MOD 频道 https://down.gamersky.com/oth/mod/ 服务端渲染，
// 每页 60 条，按发布时间倒序；第 2 页起由站点自身的 JSONP 接口
// https://db2.gamersky.com/LabelJsonpAjax.aspx 返回（nodeId=427）。
// 搜索页 https://so.gamersky.com/pc_tv/down/mod 不带关键词时是空态，带 ?s=MOD 时
// 返回按相关度排序的旧结果，不适合做「最新 mod」候选，因此列表走专用频道。
// 详情页 /pc/YYYYMM/<id>.shtml：标题、元信息、正文（intr）、下载按钮（a.down2）。
// 下载按钮 href 是游民自己的 ShowDownloadUrl.aspx 跳转器，按 ADR-0006 只记录该入口
// 与正文里的城通访问密码，不解析网盘页面、不绕过验证。普通 UA 可抓，未观察到反爬拦截。
import { config } from '../config.js';
import { fetchText } from '../http.js';

export const adapterId = 'gamersky';

const absolute = (value, base = config.gamerskyBase) => {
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

const decodeEntities = (text) =>
  String(text ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const stripTags = (html) =>
  decodeEntities(String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();

const toHttps = (url) => String(url).replace(/^http:\/\//i, 'https://');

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

const LIST_URL = `${config.gamerskyBase}/oth/mod/`;
const NODE_ID_FALLBACK = 427;

/** 列表页的 data-nodeId 是分页接口的频道节点，随站点改版可能变，因此从首页现取。 */
const extractNodeId = (html) => (/\bdata-nodeId="(\d+)"/.exec(String(html))?.[1]) ?? '';

/** 列表页/JSONP body 都是 <li class="li3"> 条目：标题、详情 URL、大小、发布时间。 */
export function parseModList(html = '') {
  const entries = [];
  for (const item of String(html).matchAll(/<li class="li3">([\s\S]*?)<\/li>/g)) {
    const body = item[1];
    const anchor = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(body);
    if (!anchor) continue;
    const url = absolute(decodeEntities(anchor[1]));
    const id = /(\d+)\.shtml/.exec(url);
    if (!id || !url) continue;
    const title = stripTags(anchor[2]) || stripTags((/title="([^"]*)"/.exec(anchor[0]) ?? [])[1]);
    if (!title) continue;
    entries.push({
      sourceId: id[1],
      title,
      url,
      // 列表标题形如《游戏名》MOD 名，游戏名从这里取；详情页会再给出中文/英文名。
      gameName: (/^《([^》]+)》/.exec(title)?.[1]) ?? '',
      gameEname: '',
      cover: '',
      size: stripTags((/<div class="size">([\s\S]*?)<\/div>/.exec(body) ?? [])[1]),
      updatedAt: stripTags((/<div class="time">([\s\S]*?)<\/div>/.exec(body) ?? [])[1]),
    });
  }
  return entries;
}

const extractInfo = (html, label) => {
  const pattern = new RegExp(`<div class="tt">${label}：</div><div class="txt">([\\s\\S]*?)</div>`, 'i');
  return stripTags(pattern.exec(html)?.[1] ?? '');
};

const nonempty = (value) => (value && value !== '--' ? value : '');

const AUTHOR_PATTERNS = [
  /<p>\s*By\s+([\s\S]*?)\s*<\/p>/i,
  /作者\s*[:：]\s*([^\s，。、；;（）()【】\[\]<>]{1,40})/,
  /上传者\s*[:：]\s*([^\s，。、；;（）()【】\[\]<>]{1,40})/,
];

/** 详情页正文没有作者栏，作者通常写在正文的「By xxx」段落；缺失时以发布站点名义收录。 */
const extractAuthor = (content) => {
  for (const pattern of AUTHOR_PATTERNS) {
    const value = stripTags(pattern.exec(content)?.[1] ?? '');
    if (value) return value;
  }
  return '';
};

/** 城通网盘访问密码写在正文里（城通网盘访问密码：GamerSky）。 */
const extractChengtongCode = (content) => {
  const text = stripTags(content);
  return (/(?:城通网盘)?访问密码\s*[:：]\s*([A-Za-z0-9]{4,12})/i.exec(text)?.[1]) ?? '';
};

/** 下载按钮：a.down2 的 label 含「网盘」，按 netdisk 记录；href 是游民跳转器。 */
function parseDownloadEntries(html, pageUrl, { size = '', chengtongCode = '' } = {}) {
  const entries = [];
  const anchor = /<a class="down2[^"]*"[^>]*href="(https?:\/\/[^"]+)"[^>]*>([^<]+)<\/a>/g;
  let found;
  while ((found = anchor.exec(html))) {
    const url = absolute(decodeEntities(found[1]));
    const label = decodeEntities(found[2]).trim();
    if (!url || !label) continue;
    const netdisk = /网盘|netdisk/i.test(label);
    const chengtong = netdisk && /城通/.test(label);
    entries.push({
      label,
      format: label,
      url,
      size,
      version: '',
      host: hostOf(url),
      kind: netdisk ? 'netdisk' : 'page',
      name: label,
      // download.js 的 extractCode 从 desc/label 里按「密码：」提码，这里喂给它带关键词的原文。
      desc: chengtong && chengtongCode ? `城通网盘访问密码：${chengtongCode}` : '',
      code: chengtong ? chengtongCode : '',
      latest: true,
    });
  }
  if (!entries.length && pageUrl) {
    entries.push({
      label: '游民下载页',
      format: '本地下载',
      url: pageUrl,
      size,
      version: '',
      host: hostOf(pageUrl),
      kind: 'page',
      name: '',
      desc: '',
      latest: true,
    });
  }
  return entries;
}

/**
 * 逐 <p> 块去掉作者署名、专区广告与网盘密码段。按块判断，避免跨块正则把正文一起删掉。
 * 非 <p> 包裹的说明文字（如「使用说明：」）保留。
 */
const cleanContent = (html) => {
  const pattern = /<p\b[^>]*>[\s\S]*?<\/p>/gi;
  const keep = [];
  let lastIndex = 0;
  let found;
  while ((found = pattern.exec(html))) {
    keep.push(html.slice(lastIndex, found.index));
    const block = found[0];
    const text = stripTags(block);
    const drop = /^\s*By\s+/i.test(text) || text.includes('点击进入') || text.includes('访问密码');
    if (!drop) keep.push(block);
    lastIndex = found.index + block.length;
  }
  keep.push(html.slice(lastIndex));
  return keep.join('');
};

const splitParagraphs = (html) =>
  String(html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n\n')
    .split(/\n{2,}/)
    .map((paragraph) => stripTags(paragraph))
    .filter(Boolean);

/** 详情页：字段、正文、截图与原始下载入口。 */
export function parseModDetail(html = '', pageUrl = '') {
  const url = absolute(pageUrl, config.gamerskyBase);
  const sourceId = (/\/(\d+)\.shtml/.exec(url)?.[1])
    ?? (decodeEntities((/data-generalid="(\d+)"/.exec(html)?.[1]) ?? ''));
  // 详情页可见标题带「下载 …使用方法」后缀，正文数据里的 title 属性更接近列表页的原始命名。
  const title = stripTags((/id="jcjbContentData"[^>]*title="([^"]*)"/.exec(html)?.[1]) ?? '')
    || stripTags((/<div class="Mid2L_actdl2">[\s\S]*?<div class="tit">([\s\S]*?)<\/div>/.exec(html)?.[1]) ?? '');
  const cover = toHttps(absolute((/<div class="game">[\s\S]*?<div class="img">[\s\S]*?<img[^>]*src="([^"]+)"/.exec(html)?.[1]) ?? ''));
  const gameName = extractInfo(html, '中文名称');
  const gameEname = extractInfo(html, '英文名称');
  const publishedAt = extractInfo(html, '发布日期');
  const updatedAt = nonempty(extractInfo(html, '更新日期')) || publishedAt;
  const size = extractInfo(html, '文件大小');
  const content = extractDivContent(html, '<div class="intr">');
  const contentText = stripTags(content);
  const chengtongCode = extractChengtongCode(content);
  const modAuthor = extractAuthor(content) || '游民星空';
  // 简介只留模组说明：去掉作者段落、专区广告段与网盘密码段。
  const descriptionHtml = cleanContent(content);
  const screenshots = [...new Set(
    [...content.matchAll(/<img[^>]*src="([^"]+)"/g)]
      .map((item) => toHttps(absolute(item[1])))
      .filter((value) => hostOf(value).endsWith('gamersky.com')),
  )].slice(0, config.image.screenshotCount);
  return {
    sourceId,
    title,
    url,
    gameName,
    gameEname,
    modAuthor,
    modVersion: '',
    updatedAt,
    publishedAt,
    cover,
    screenshots,
    downloadEntries: parseDownloadEntries(html, url, { size, chengtongCode }),
    originalUrl: '',
    content: descriptionHtml,
    directions: '',
    description: '',
    descriptionParagraphs: splitParagraphs(descriptionHtml),
    descriptionSourceUrl: url,
    // 原始正文（含密码/广告）供排查；候选报告与简介清洗用 content。
    rawContent: content,
    contentText,
  };
}

const jsonpUrl = (page, nodeId) => {
  const data = encodeURIComponent(JSON.stringify({
    type: 'updatenodelabel', isCache: true, cacheTime: 60, nodeId, isNodeId: true, page,
  }));
  return `${config.gamerskyJsonpBase}?jsondata=${data}&callback=cb`;
};

const parseJsonp = (text) => {
  const match = /^[A-Za-z_$][\w$]*\(([\s\S]*)\)\s*;?\s*$/.exec(String(text).trim());
  if (!match) throw new Error('游民星空分页 JSONP 响应无法解析');
  return JSON.parse(match[1]);
};

/** 扫描列表窗口：首页走服务端渲染列表页，后续页走站点 JSONP 接口，按 sourceId 去重截断。 */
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
  let nodeId = NODE_ID_FALLBACK;
  for (let page = 1; seen.size < windowSize && page <= maxPages; page += 1) {
    let html;
    if (page === 1) {
      html = await fetcher(LIST_URL);
      const current = extractNodeId(html);
      if (current) nodeId = current;
    } else {
      const payload = parseJsonp(await fetcher(jsonpUrl(page, nodeId)));
      html = typeof payload?.body === 'string' ? payload.body : '';
    }
    const entries = parseModList(html);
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

/**
 * 抓单个详情页。详情 URL 带发布月份目录，无法从 sourceId 还原，
 * 因此调用方必须把列表条目里的完整 url 传进来。失败抛出，由调用方记入 detailFailed。
 */
export async function fetchModDetail(sourceId, { fetchText: fetcher = fetchText, url = '' } = {}) {
  const pageUrl = absolute(url, config.gamerskyBase);
  if (!pageUrl) throw new Error(`缺少游民星空详情页 URL：${sourceId}`);
  return parseModDetail(await fetcher(pageUrl), pageUrl);
}
