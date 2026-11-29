// 爱发电（afdian.com）适配器。
// 实测（2026-11-29，工单 09）：官网是 Vue SPA，直接请求作者页只能拿到壳；公开数据走
//   GET /api/user/get-profile-by-slug?url_slug=<slug>      （作者 -> user_id）
//   GET /api/post/get-list?user_id=<id>&type=old&per_page=N[&publish_sn=<游标>]
// 普通 UA 可访问，未观察到反爬拦截；帖子详情 get-detail 需要登录，因此详情字段直接取列表项。
//
// 内容边界（ADR-0006 / 工单 09）：只提取 is_public=1、正文可见且明确是 mod 发布/更新的帖子；
// 纯聊天、预告、付费/赞助帖（is_public=0）跳过。下载入口只记录作者页（/a/<slug>），
// 不把付费帖子或支付入口当作下载入口；简介取自公开正文。
import { config } from '../config.js';
import { fetchJson } from '../http.js';

export const adapterId = 'afdian';

const absolute = (value, base = config.afdianBase) => {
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

const toDate = (seconds) => {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '';
  return new Date(value * 1000).toISOString().slice(0, 10);
};

const contentImages = (html) =>
  [...String(html ?? '').matchAll(/<img[^>]*src="([^"]+)"/g)]
    .map((match) => absolute(match[1]))
    .filter((value) => /^https:\/\//.test(value));

const splitParagraphs = (html) =>
  String(html ?? '')
    .replace(/<\/p\s*>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split(/\n{2,}/)
    .map((paragraph) => decodeEntities(paragraph).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/** 作者页canonical 入口；/download.js 的白名单允许 /a/<slug>。 */
const authorUrl = (slug) => `${config.afdianBase}/a/${slug}`;

/** 明确的 mod 发布/更新：公开、有正文、含 mod 关键词，且不是纯聊天/预告。 */
export function isModRelease(post = {}) {
  if (Number(post.is_public) !== 1) return false;
  const content = String(post.content ?? '').trim();
  if (!content) return false;
  const title = String(post.title ?? '').trim();
  const text = `${title} ${stripTags(content)}`;
  if (!/(?:MOD|mod|模组|补丁|汉化)/i.test(text)) return false;
  if (/(?:预告|敬请期待|先别催|纯卫星|不一定实现)/.test(title)) return false;
  return true;
}

/** 从标题/正文提取游戏名：优先书名号/方括号，其次按 mod 关键词切分。 */
export function extractGameName(title = '', content = '') {
  const sourceTitle = String(title);
  const angle = /《([^》]+)》/.exec(sourceTitle);
  if (angle) return angle[1].trim();
  const square = /【([^】]+)】/.exec(sourceTitle);
  if (square) {
    const inner = square[1].replace(/(?:MOD|mod|模组|补丁|汉化)\s*$/u, '').trim();
    if (inner) return inner;
  }
  const split = sourceTitle.split(/\s*(?:MOD|mod|模组|补丁|汉化)\s*/)[0];
  if (split && split !== sourceTitle) {
    const beforeBracket = split.split(/[\[【(（]/)[0].trim();
    if (beforeBracket) return beforeBracket;
  }
  const contentAngle = /《([^》]+)》/.exec(stripTags(content));
  return contentAngle ? contentAngle[1].trim() : '';
}

const toEntry = (post, { authorSlug = '', authorName = '', userId = '' } = {}) => {
  const sourceId = String(post.post_id ?? '');
  const title = String(post.title ?? '').trim();
  const content = String(post.content ?? '');
  const images = contentImages(content);
  const cover = absolute(post.cover) || images[0] || '';
  const slug = String(post.user?.url_slug ?? authorSlug).trim() || authorSlug;
  return {
    sourceId,
    title,
    url: `${config.afdianBase}/p/${sourceId}`,
    gameName: extractGameName(title, content),
    gameEname: '',
    modAuthor: String(post.user?.name ?? authorName).trim(),
    cover,
    screenshots: images.filter((value) => value && value !== cover).slice(0, config.image.screenshotCount),
    description: stripTags(content),
    publishedAt: toDate(post.publish_time),
    updatedAt: toDate(post.reply_time ?? post.publish_time),
    userId: String(post.user?.user_id ?? userId),
    authorSlug: slug,
    afdianUrl: authorUrl(slug),
    content,
    isPublic: Number(post.is_public),
    minPrice: Number(post.min_price ?? 0),
  };
};

/** 作者资料：url_slug -> user_id。 */
export function parseProfile(payload) {
  const user = payload?.data?.user ?? {};
  return {
    userId: String(user.user_id ?? ''),
    name: String(user.name ?? '').trim(),
    slug: String(user.url_slug ?? '').trim(),
  };
}

/** 列表：只保留 mod 发布/更新条目。 */
export function parseModList(payload, options = {}) {
  const list = Array.isArray(payload?.data?.list) ? payload.data.list : [];
  return list.filter(isModRelease).map((post) => toEntry(post, options))
    .filter((entry) => entry.sourceId && entry.title && entry.url);
}

/** 详情：直接消费列表项（详情接口需登录，列表项已含公开正文）。 */
export function parseModDetail(entry = {}, pageUrl = '') {
  const post = entry.post ?? entry;
  const url = absolute(pageUrl || entry.url || (entry.sourceId ? `${config.afdianBase}/p/${entry.sourceId}` : ''));
  const content = String(entry.content ?? post.content ?? '');
  const images = contentImages(content);
  const cover = absolute(entry.cover ?? post.cover) || images[0] || '';
  const title = String(entry.title ?? post.title ?? '').trim();
  const slug = String(entry.authorSlug ?? post.user?.url_slug ?? '').trim();
  const version = (/(?:v|V)?\d+(?:\.\d+)+/.exec(`${title} ${stripTags(content)}`) ?? [])[0] ?? '';
  return {
    sourceId: String(entry.sourceId ?? post.post_id ?? ''),
    title,
    url,
    gameName: entry.gameName || extractGameName(title, content),
    gameEname: '',
    modAuthor: String(entry.modAuthor ?? post.user?.name ?? '').trim(),
    modVersion: version,
    updatedAt: entry.updatedAt || toDate(post.reply_time ?? post.publish_time),
    publishedAt: entry.publishedAt || toDate(post.publish_time),
    cover,
    screenshots: (entry.screenshots ?? images.filter((value) => value !== cover)).slice(0, config.image.screenshotCount),
    // 爱发电只记录作者页，不记录付费帖子或支付入口。
    downloadEntries: slug ? [{
      kind: 'afdian',
      label: '作者主页',
      url: authorUrl(slug),
      size: '',
      version: '',
      host: hostOf(authorUrl(slug)),
      name: '',
      desc: '',
      latest: true,
    }] : [],
    originalUrl: '',
    content,
    directions: '',
    description: stripTags(content),
    descriptionParagraphs: splitParagraphs(content),
    descriptionSourceUrl: url,
    isPublic: Number(entry.isPublic ?? post.is_public),
    minPrice: Number(entry.minPrice ?? post.min_price ?? 0),
  };
}

/** 扫描作者动态窗口：按 sources.json 的 authors 逐作者拉公开 mod 帖，按 sourceId 去重截断。 */
export async function collectCandidates({
  window: windowSize = config.window,
  source = {},
  fetchJson: fetcher = fetchJson,
  sleep = async () => {},
  pageSize = 20,
  maxPages = 10,
} = {}) {
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new Error(`候选窗口无效：${windowSize}`);
  }
  const authors = Array.isArray(source?.authors) ? source.authors : [];
  const size = Math.min(Math.max(Number(pageSize) || 20, 1), 50);
  const seen = new Map();
  let failures = 0;
  let lastError = null;
  for (const slug of authors) {
    try {
      const profile = parseProfile(await fetcher(
        `${config.afdianApiBase}/user/get-profile-by-slug?url_slug=${encodeURIComponent(slug)}`,
      ));
      if (!profile.userId) continue;
      let publishSn = '';
      for (let page = 1; seen.size < windowSize && page <= maxPages; page += 1) {
        const cursor = publishSn ? `&publish_sn=${encodeURIComponent(publishSn)}` : '';
        const payload = await fetcher(
          `${config.afdianApiBase}/post/get-list?user_id=${encodeURIComponent(profile.userId)}&type=old&per_page=${size}${cursor}`,
        );
        const entries = parseModList(payload, {
          authorSlug: profile.slug,
          authorName: profile.name,
          userId: profile.userId,
        });
        const list = Array.isArray(payload?.data?.list) ? payload.data.list : [];
        for (const entry of entries) {
          // 关联不到游戏名的帖子直接跳过，避免无效详情请求。
          if (entry.gameName && !seen.has(entry.sourceId)) seen.set(entry.sourceId, entry);
        }
        publishSn = String(list.at(-1)?.publish_sn ?? '');
        if (!payload?.data?.has_more || !publishSn || !entries.length) break;
        await sleep(config.fetch.intervalMs);
      }
    } catch (error) {
      // 单个作者失败只跳过该作者；全部失败才记为整源失败，交给 runRound 重试。
      failures += 1;
      lastError = error;
    }
    if (seen.size >= windowSize) break;
    await sleep(config.fetch.intervalMs);
  }
  if (authors.length && failures === authors.length && lastError) throw lastError;
  return [...seen.values()].slice(0, windowSize);
}

/** 详情：复用列表项（详情接口需登录）。失败抛出，由调用方记入 detailFailed。 */
export async function fetchModDetail(sourceId, { entry } = {}) {
  if (!entry) throw new Error(`缺少爱发电条目数据：${sourceId}`);
  return parseModDetail(entry, entry.url);
}
