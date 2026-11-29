// 骑砍中文站（bbs.mountblade.com.cn）适配器。
// 实测（2026-11-29，工单 09）：下载中心是 Discuz 的 xlwsq_down 插件，服务端渲染：
//   列表（按最新） download_list_0_0_0_xin.html，分页 plugin.php?id=xlwsq_down&paixu=xin&page=N
//   详情            download_<id>.html
//   网盘弹窗        plugin.php?id=xlwsq_down&mod=viewmima&sid=<sid>&did=<did>（给出提取码）
//   下载跳转        plugin.php?id=xlwsq_down&mod=down&sid=<sid>&did=<did>（302 到网盘/直链/thunder）
// 普通 UA 可抓，未观察到反爬拦截。只收分类含 MOD 的骑马与砍杀系列资源，
// 游戏下载/游戏工具/其他一律不进候选（工单 09 的垂直范围）。
import { config } from '../config.js';
import { fetchText, resolveRedirect } from '../http.js';

export const adapterId = 'mountblade';

const absolute = (value, base = config.mountbladeBbsBase) => {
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
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const stripTags = (html) =>
  decodeEntities(String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();

const toHttps = (url) => String(url).replace(/^http:\/\//i, 'https://');

const DETAIL_HOSTS = /(?:^|\.)(?:mountblade\.com\.cn|mountblade\.top)$/i;

/** 在已折叠空白的文本里按「标签：值」取值，直到下一个已知标签。 */
const pick = (text, label, nextLabels) => {
  const pattern = new RegExp(`${label}：([\\s\\S]*?)(?=\\s(?:${nextLabels.join('|')})：|$)`);
  return (text.match(pattern)?.[1] ?? '').trim();
};

const LIST_LABELS = ['来源', '下载', '浏览', '时间', '大小', '版本', '作者', '简介'];

/** 列表页：dd.listItem 条目；分类不含 MOD 的直接丢弃。 */
export function parseModList(html = '') {
  const chunks = String(html).split('<dd class="listItem">').slice(1);
  const entries = [];
  for (const chunk of chunks) {
    const urlMatch = /href="(download_(\d+)\.html)"/i.exec(chunk);
    if (!urlMatch) continue;
    const title = stripTags((/<h3 class="name">[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/.exec(chunk) ?? [])[1]);
    const text = stripTags(chunk);
    const category = pick(text, '分类', LIST_LABELS);
    if (!/MOD/i.test(category)) continue;
    const cover = absolute((/<h2 class="picBox">[\s\S]*?<img[^>]*src="([^"]+)"/.exec(chunk) ?? [])[1]);
    const summary = pick(text, '简介', []);
    entries.push({
      sourceId: urlMatch[2],
      title,
      url: absolute(urlMatch[1]),
      gameName: gameNameFromCategory(category),
      gameEname: gameEnameFromCategory(category),
      cover,
      description: summary,
      size: pick(text, '大小', LIST_LABELS),
      modVersion: pick(text, '版本', LIST_LABELS),
      modAuthor: pick(text, '作者', LIST_LABELS),
      updatedAt: pick(text, '时间', LIST_LABELS),
      category,
    });
  }
  return entries.filter((entry) => entry.sourceId && entry.title && entry.url);
}

const gameNameFromCategory = (category) => {
  if (/战帆/.test(category)) return '骑马与砍杀2：战帆';
  if (/霸主/.test(category)) return '骑马与砍杀2：霸主';
  if (/战团/.test(category)) return '骑马与砍杀：战团';
  return '骑马与砍杀';
};

const gameEnameFromCategory = (category) => {
  if (/战帆|霸主/.test(category)) return 'Mount & Blade II: Bannerlord';
  if (/战团/.test(category)) return 'Mount & Blade: Warband';
  return 'Mount & Blade';
};

/** 找到 marker 之后第一个 layui-card-body 的内部 HTML（按 div 深度配对）。 */
const extractCardBody = (html, marker) => {
  const markerIndex = html.indexOf(marker);
  if (markerIndex < 0) return '';
  const bodyStart = html.indexOf('<div class="layui-card-body', markerIndex);
  if (bodyStart < 0) return '';
  const contentStart = html.indexOf('>', bodyStart) + 1;
  const token = /<div\b|<\/div>/gi;
  token.lastIndex = contentStart;
  let depth = 1;
  let found;
  while ((found = token.exec(html))) {
    if (found[0].toLowerCase() === '</div>') {
      depth -= 1;
      if (depth === 0) return html.slice(contentStart, found.index);
    } else {
      depth += 1;
    }
  }
  return html.slice(contentStart);
};

const extractMimaCode = (html) =>
  decodeEntities((/<th>提取码<\/th>\s*<td>([\s\S]*?)<\/td>/.exec(String(html)) ?? [])[1]).trim();

const isForbiddenProtocol = (url) => /^(?:thunder|magnet|ed2k):/i.test(url);

const NETDISK_HOSTS = new Set([
  'pan.baidu.com',
  'pan.xunlei.com',
  'pan.quark.cn',
  'www.aliyundrive.com',
  'www.alipan.com',
  'cloud.189.cn',
  'www.123pan.com',
  'pan.woozooo.com',
]);

/** 详情页：字段、正文、截图与原始下载入口（未解析跳转）。 */
export function parseModDetail(html = '', pageUrl = '') {
  const url = absolute(pageUrl, config.mountbladeBbsBase);
  const sourceId = (/\/download_(\d+)\.html/i.exec(url)?.[1] ?? '');
  const title = decodeEntities(
    (/(?:<h1[^>]*>)([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? ''),
  ).replace(/\s+/g, ' ').trim();
  const metaText = stripTags((/<div class="viewminimain">([\s\S]*?)<\/div>/.exec(html) ?? [])[1]);
  const content = extractCardBody(html, '>详细内容</div>');
  const contentText = stripTags(content);
  const cover = absolute((/<div id="viewminileft">[\s\S]*?<img[^>]*src="([^"]+)"/.exec(html) ?? [])[1]);
  const galleryBlock = (html.match(/<div class="u-tab_scroll_img">([\s\S]*?)<\/div>/) ?? [])[1] ?? '';
  const screenshotUrls = [
    ...galleryBlock.matchAll(/<img[^>]*src="([^"]+)"/g),
    ...content.matchAll(/<img[^>]*src="([^"]+)"/g),
  ].map((match) => toHttps(absolute(match[1]))).filter((value) => DETAIL_HOSTS.test(hostOf(value)));
  const screenshots = [...new Set(screenshotUrls)].filter((value) => value !== cover)
    .slice(0, config.image.screenshotCount);
  const downloadEntries = parseRawDownloadEntries(html);
  return {
    sourceId,
    title,
    url,
    gameName: gameNameFromCategory(pick(metaText, '分类', LIST_LABELS)),
    gameEname: gameEnameFromCategory(pick(metaText, '分类', LIST_LABELS)),
    modAuthor: pick(metaText, '作者', LIST_LABELS),
    modVersion: pick(metaText, '版本', LIST_LABELS),
    updatedAt: pick(metaText, '时间', LIST_LABELS),
    publishedAt: '',
    cover,
    screenshots,
    downloadEntries,
    originalUrl: '',
    content,
    directions: '',
    description: contentText,
    descriptionParagraphs: contentText ? [contentText] : [],
    descriptionSourceUrl: url,
    category: pick(metaText, '分类', LIST_LABELS),
    size: pick(metaText, '大小', LIST_LABELS),
  };
}

/** 资源列表里的 viewmima（网盘，需取提取码）与 down（本地下载/迅雷）入口。 */
const parseRawDownloadEntries = (html = '') => {
  const section = (/<div id="down-list">([\s\S]*?)<\/div>/.exec(html) ?? [])[1] ?? '';
  const entries = [];
  for (const match of section.matchAll(/<a\b[^>]*onclick="([^"]*)"[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const urlMatch = /'(plugin\.php\?[^']+)'/.exec(match[1]);
    if (!urlMatch) continue;
    // onclick 属性里的 & 被 HTML 转义成 &amp;，解析回真实查询串。
    const url = decodeEntities(urlMatch[1]);
    const sid = (/(?:\?|&)sid=(\d+)/.exec(url) ?? [])[1] ?? '';
    const did = (/(?:\?|&)did=(\d+)/.exec(url) ?? [])[1] ?? '';
    if (!sid || !did) continue;
    const kind = /mod=viewmima/.test(url) ? 'viewmima' : (/mod=down/.test(url) ? 'down' : '');
    if (!kind) continue;
    const label = decodeEntities(match[2] || match[3]).trim();
    entries.push({ kind, label, url, sid, did, size: '', version: '' });
  }
  return entries;
};

/**
 * 解析下载入口：网盘取提取码后跟到 pan 链接；直链保留为 page；
 * thunder/magnet 等禁止协议直接丢弃（ADR-0006）。单个入口失败只跳过该入口。
 */
export async function resolveDownloadEntries(entries = [], {
  fetchText: fetcher = fetchText,
  resolveUrl = resolveRedirect,
} = {}) {
  const resolved = [];
  for (const entry of entries) {
    try {
      if (entry.kind === 'viewmima') {
        let code = '';
        try {
          code = extractMimaCode(await fetcher(absolute(entry.url)));
        } catch {
          // 取不到提取码时仍保留入口，码留空。
        }
        const downUrl = `${config.mountbladeBbsBase}/plugin.php?id=xlwsq_down&mod=down&sid=${entry.sid}&did=${entry.did}`;
        const final = absolute(await resolveUrl(downUrl));
        if (!final || isForbiddenProtocol(final)) continue;
        const netdisk = NETDISK_HOSTS.has(hostOf(final));
        resolved.push({
          kind: netdisk ? 'netdisk' : 'direct',
          label: entry.label || (netdisk ? '百度网盘' : '本地下载'),
          url: final,
          code,
          size: entry.size,
          version: entry.version,
          host: hostOf(final),
          name: entry.label,
          desc: code ? `提取码：${code}` : '',
          latest: true,
        });
        continue;
      }
      const final = absolute(await resolveUrl(absolute(entry.url)));
      if (!final || isForbiddenProtocol(final)) continue;
      const netdisk = NETDISK_HOSTS.has(hostOf(final));
      resolved.push({
        kind: netdisk ? 'netdisk' : 'direct',
        label: entry.label || (netdisk ? '百度网盘' : '本地下载'),
        url: final,
        size: entry.size,
        version: entry.version,
        host: hostOf(final),
        name: entry.label,
        desc: '',
        latest: true,
      });
    } catch {
      // 单个入口解析失败不影响其余入口。
    }
  }
  return resolved;
}

/** 扫描列表窗口：按最新逐页抓取，按 sourceId 去重截断。 */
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
    const url = page === 1
      ? `${config.mountbladeBbsBase}/download_list_0_0_0_xin.html`
      : `${config.mountbladeBbsBase}/plugin.php?id=xlwsq_down&paixu=xin&page=${page}`;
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

/** 抓单个详情页并解析下载跳转。失败抛出，由调用方记入 detailFailed。 */
export async function fetchModDetail(sourceId, {
  fetchText: fetcher = fetchText,
  resolveUrl = resolveRedirect,
} = {}) {
  const url = `${config.mountbladeBbsBase}/download_${sourceId}.html`;
  const detail = parseModDetail(await fetcher(url), url);
  detail.downloadEntries = await resolveDownloadEntries(detail.downloadEntries, {
    fetchText: fetcher,
    resolveUrl,
  });
  return detail;
}
