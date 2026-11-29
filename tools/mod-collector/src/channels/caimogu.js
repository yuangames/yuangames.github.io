// 踩蘑菇（mod.caimogu.cc）适配器。
// 实测（2026-11-29，工单 09）：主站是 Next.js App Router，直接请求 /mods 或 /games/<slug>/posts/<id>
// 只能拿到空壳 HTML，列表与详情字段都由页面内联的 RSC flight 数据下发（self.__next_f.push）。
// 普通 UA 可抓，未观察到反爬拦截。
//
// 内容边界：详情页与列表卡片都标注「需 1 影响力」「打赏后可下载本帖全部附件」，附件没有匿名可得的
// 免费直链。按 ADR-0006 与工单 09 的降级策略，本适配器只解析公开字段（标题/游戏/作者/封面/正文/时间），
// 不解析、不绕过任何打赏/影响力验证，也不产出下载入口；data/sources.json 登记 enabled:false。
import { config } from '../config.js';
import { fetchText } from '../http.js';

export const adapterId = 'caimogu';

const FLIGHT_PUSH = /self\.__next_f\.push\(\[1,\s*"((?:[^"\\]|\\.)*)"\]\)/g;

const absolute = (value, base = config.caimoguBase) => {
  if (!value) return '';
  try {
    return new URL(String(value).trim(), base).href;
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

const htmlToParagraphs = (html) =>
  String(html ?? '')
    .replace(/<\/p\s*>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split(/\n{2,}/)
    .map((paragraph) => decodeEntities(paragraph).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/** 还原页面内联的 RSC flight 字符串：每个 push 的第二个参数都是一段 JSON 字符串。 */
export function extractFlight(html = '') {
  let out = '';
  for (const match of String(html).matchAll(FLIGHT_PUSH)) {
    try {
      out += JSON.parse(`"${match[1]}"`);
    } catch {
      // 单块坏数据不影响其余块。
    }
  }
  return out;
}

/** 从 start 处的开括号配对到闭括号，返回闭括号下标（容忍字符串内的括号与转义）。 */
const matchBracket = (text, start, open, close) => {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === open) {
      depth += 1;
    } else if (char === close) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
};

/** 按 key 找第一个可解析的 JSON 对象；找不到返回 null。 */
const extractObject = (text, key) => {
  const marker = `"${key}":`;
  let from = text.indexOf(marker);
  while (from >= 0) {
    const start = from + marker.length;
    if (text[start] === '{') {
      const end = matchBracket(text, start, '{', '}');
      if (end > 0) {
        try {
          return JSON.parse(text.slice(start, end + 1));
        } catch {
          // 继续找下一个同名字段。
        }
      }
    }
    from = text.indexOf(marker, from + 1);
  }
  return null;
};

/** 按 key 找第一个可解析的 JSON 数组；找不到返回 null。 */
const extractArray = (text, key) => {
  const marker = `"${key}":`;
  let from = text.indexOf(marker);
  while (from >= 0) {
    const start = from + marker.length;
    if (text[start] === '[') {
      const end = matchBracket(text, start, '[', ']');
      if (end > 0) {
        try {
          return JSON.parse(text.slice(start, end + 1));
        } catch {
          // 继续找下一个同名字段。
        }
      }
    }
    from = text.indexOf(marker, from + 1);
  }
  return null;
};

/** 附件是否需要影响力/打赏：列表与详情都给出 min_price，附件自身也带 price。 */
export function isAttachmentGated(post = {}) {
  const minPrice = Number(post.min_price ?? 0);
  const attachmentPrice = (Array.isArray(post.attachments) ? post.attachments : [])
    .reduce((max, item) => Math.max(max, Number(item?.price ?? 0)), 0);
  return minPrice > 0 || attachmentPrice > 0;
}

const gatingReason = (post) => {
  const minPrice = Number(post.min_price ?? 0);
  if (minPrice > 0) return `attachments-require-points:${minPrice}`;
  return 'attachments-require-reward';
};

const toEntry = (post) => {
  const sourceId = String(post?.id ?? '');
  const game = post?.game ?? {};
  return {
    sourceId,
    title: String(post?.title ?? '').trim(),
    url: game.slug && sourceId ? `${config.caimoguBase}/games/${game.slug}/posts/${sourceId}` : '',
    gameName: String(game.name ?? '').trim(),
    gameEname: '',
    modAuthor: String(post?.author?.displayName ?? '').trim(),
    cover: absolute(post?.coverUrl),
    description: String(post?.summary ?? '').trim() || stripTags(post?.bodyHtml),
    publishedAt: String(post?.createdAt ?? '').trim(),
    updatedAt: String(post?.updatedAt ?? '').trim(),
    gated: isAttachmentGated(post),
    gatingReason: gatingReason(post),
    minPrice: Number(post?.min_price ?? 0),
    attachmentCount: Array.isArray(post?.attachments) ? post.attachments.length : 0,
  };
};

/** 列表页：从 /mods 或首页的 RSC `posts` 数组提取公开字段；只要 kind=mod。 */
export function parseModList(html = '') {
  const posts = extractArray(extractFlight(html), 'posts');
  if (!Array.isArray(posts)) return [];
  return posts
    .filter((post) => String(post?.kind ?? '') === 'mod')
    .map(toEntry)
    .filter((entry) => entry.sourceId && entry.title && entry.url);
}

/** 详情页：从 RSC `post` 对象提取公开字段；下载入口始终为空（匿名无免费附件直链）。 */
export function parseModDetail(html = '', pageUrl = '') {
  const post = extractObject(extractFlight(html), 'post') ?? {};
  const url = absolute(pageUrl, config.caimoguBase);
  const content = String(post.bodyHtml ?? '').trim();
  const gallery = [...new Set(
    (Array.isArray(post.gallery) ? post.gallery : [])
      .map((value) => absolute(value))
      .filter((value) => /^https:\/\//.test(value)),
  )].slice(0, config.image.screenshotCount);
  return {
    sourceId: String(post.id ?? ''),
    title: String(post.title ?? '').trim(),
    url,
    gameName: String(post.game?.name ?? '').trim(),
    gameEname: '',
    modAuthor: String(post.author?.displayName ?? '').trim(),
    modVersion: String(post.attachments?.[0]?.version ?? '').trim(),
    updatedAt: String(post.updatedAt ?? '').trim(),
    publishedAt: String(post.createdAt ?? '').trim(),
    cover: absolute(post.coverUrl),
    screenshots: gallery,
    // 附件需打赏/影响力，页面不给匿名直链；绝不把详情页伪装成下载入口。
    downloadEntries: [],
    originalUrl: '',
    content,
    directions: '',
    description: stripTags(content),
    descriptionParagraphs: htmlToParagraphs(content),
    descriptionSourceUrl: url,
    gated: isAttachmentGated(post),
    gatingReason: gatingReason(post),
    minPrice: Number(post.min_price ?? 0),
    attachmentCount: Array.isArray(post.attachments) ? post.attachments.length : 0,
  };
}

/** 扫描列表窗口：/mods 与首页各提供一批 posts，按 sourceId 去重截断。 */
export async function collectCandidates({
  window: windowSize = config.window,
  fetchText: fetcher = fetchText,
  sleep = async () => {},
} = {}) {
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new Error(`候选窗口无效：${windowSize}`);
  }
  const seen = new Map();
  for (const url of [`${config.caimoguBase}/mods`, `${config.caimoguBase}/`]) {
    const entries = parseModList(await fetcher(url));
    for (const entry of entries) {
      if (!seen.has(entry.sourceId)) seen.set(entry.sourceId, entry);
    }
    if (seen.size >= windowSize) break;
    await sleep(config.fetch.intervalMs);
  }
  return [...seen.values()].slice(0, windowSize);
}

/** 抓单个详情页。失败抛出，由调用方记入 detailFailed。 */
export async function fetchModDetail(sourceId, { fetchText: fetcher = fetchText, url = '' } = {}) {
  const pageUrl = absolute(url, config.caimoguBase);
  if (!pageUrl) throw new Error(`缺少踩蘑菇详情页 URL：${sourceId}`);
  return parseModDetail(await fetcher(pageUrl), pageUrl);
}
