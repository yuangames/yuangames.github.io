// 3DM MOD 站适配器。
// 站点是纯客户端渲染的 Nuxt SPA：直接请求 /mods 或 /<GamePath> 只能拿到空壳 HTML，
// 因此列表与详情都走站点自身的 JSON 接口（浏览器带普通 UA 即可访问，未观察到反爬拦截）：
//   列表页 /mods            -> POST /api/search/getModlist
//   游戏页 /<GamePath>      -> POST /api/game/getData（本阶段不需要）
//   详情页 /mod/<id>        -> GET  /api/mods/<id>
import { config } from '../config.js';
import { fetchJson } from '../http.js';

const absolute = (value, base = config.sourceBase) => {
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

// 网盘域名只用于识别入口性质；工单 03 才做白名单过滤，本阶段只带原始字段。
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

const DIRECT_HOSTS = new Set(['dmod.3dmgame.com']);

/** 原始下载入口：保留来源站给出的格式名与 URL，并标注识别出的入口性质。 */
export function parseDownloadEntries(resources = []) {
  return resources.map((resource) => {
    const url = typeof resource?.mods_resource_url === 'string' ? resource.mods_resource_url.trim() : '';
    const format = (resource?.mods_resource_formart ?? '').trim();
    const host = hostOf(url);
    let kind = 'unknown';
    if (DIRECT_HOSTS.has(host) || /\.(?:zip|rar|7z|tar|gz)(?:[?#]|$)/i.test(url)) kind = 'direct';
    else if (NETDISK_HOSTS.has(host)) kind = 'netdisk';
    else if (/网盘|netdisk/i.test(format)) kind = 'netdisk';
    else if (/本地下载|local/i.test(format)) kind = 'direct';
    return {
      format,
      label: format || host || '下载入口',
      url,
      size: (resource?.mods_resource_size ?? '').trim(),
      version: (resource?.mods_resource_version ?? '').trim(),
      host,
      kind,
    };
  }).filter((entry) => entry.url);
}

/** 列表页：只取事实字段，详情 URL 由 sourceId 拼出。 */
export function parseModList(payload) {
  const mods = payload?.data?.mods;
  if (!Array.isArray(mods)) return [];
  return mods.map((mod) => ({
    sourceId: String(mod.id ?? ''),
    title: (mod.mods_title ?? '').trim(),
    url: mod.id ? `${config.sourceBase}/mod/${mod.id}` : '',
    gameName: (mod.game_name ?? '').trim(),
    gamePath: (mod.game_path ?? '').trim(),
    modAuthor: (mod.user_nickName ?? '').trim(),
    cover: absolute(mod.mods_image_url),
    description: (mod.mods_desc ?? '').trim(),
    updatedAt: (mod.mods_updateTime ?? '').trim(),
    publishedAt: (mod.mods_createTime ?? '').trim(),
  })).filter((entry) => entry.sourceId && entry.url);
}

const splitParagraphs = (text) =>
  String(text ?? '')
    .split(/\r?\n\r?\n+/)
    .map((paragraph) => paragraph.replace(/^#+\s.*$/gm, '').trim())
    .filter(Boolean);

/** 详情页：提取候选字段与原始下载入口；工单 03 再做白名单过滤与简介清洗。 */
export function parseModDetail(payload, pageUrl = '') {
  const mod = payload?.data ?? {};
  const sourceId = String(mod.id ?? '');
  const url = absolute(pageUrl, config.sourceBase);
  const description = (mod.mods_desc ?? '').trim();
  return {
    sourceId,
    title: (mod.mods_title ?? '').trim(),
    url,
    gameName: (mod.game_name ?? '').trim(),
    gamePath: (mod.game_path ?? '').trim(),
    modAuthor: (mod.mods_author ?? mod.user_nickName ?? '').trim(),
    modVersion: (mod.mods_version ?? '').trim(),
    updatedAt: (mod.mods_updateTime ?? '').trim(),
    publishedAt: (mod.mods_createTime ?? '').trim(),
    cover: absolute(mod.mods_image_url),
    screenshots: (Array.isArray(mod.mods_images_url) ? mod.mods_images_url : [])
      .map((value) => absolute(value, `${config.assetsBase}/static/upload/mod/`))
      .filter(Boolean),
    downloadEntries: parseDownloadEntries(mod.mods_resource),
    originalUrl: (mod.mods_original_url ?? '').trim(),
    descriptionParagraphs: description ? splitParagraphs(description) : splitParagraphs(mod.mods_content),
    descriptionSourceUrl: url,
  };
}

/** 扫描列表页窗口：按更新时间倒序取前 window 条，工单 02 只做候选，不碰详情。 */
export async function collectCandidates({
  window: windowSize = config.window,
  fetchJson: fetcher = fetchJson,
  sleep = async () => {},
  pageSize = Math.min(windowSize, config.fetch.maxPageSize),
} = {}) {
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new Error(`候选窗口无效：${windowSize}`);
  }
  const size = Math.min(pageSize, config.fetch.maxPageSize);
  const url = `${config.sourceBase}/api/search/getModlist`;
  const seen = new Map();
  for (let page = 1; seen.size < windowSize && page <= 10; page += 1) {
    const payload = await fetcher(url, {
      method: 'POST',
      body: { page, pageSize: size, search: '', original: 0, time: 0, order: 0, gameType: 0 },
    });
    const entries = parseModList(payload);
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
export async function fetchModDetail(sourceId, { fetchJson: fetcher = fetchJson } = {}) {
  const payload = await fetcher(`${config.sourceBase}/api/mods/${sourceId}`);
  return parseModDetail(payload, `${config.sourceBase}/mod/${sourceId}`);
}
