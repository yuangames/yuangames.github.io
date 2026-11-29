// 下载入口白名单的共享判定（ADR-0006 / docs/mods-template.md 第 5.2 节）。
// 只认三种入口：来源站自身域名的页面 / 直链 host → page，已知网盘域名 → netdisk，
// 爱发电作者页 → afdian。其余外部 URL 一律丢弃，不在 download.js 里兜底成 page。
export const NETDISK_HOSTS = new Set([
  'pan.baidu.com',
  'pan.xunlei.com',
  'pan.quark.cn',
  'www.aliyundrive.com',
  'www.alipan.com',
  'cloud.189.cn',
  'www.123pan.com',
  'pan.woozooo.com',
]);

export const AFDIAN_HOSTS = new Set(['afdian.com', 'afdian.net', 'afdian.life']);

// 来源站的直链 host：与来源页不同名，但确属该来源站，按本地下载入口保留。
export const DIRECT_HOSTS = new Set(['dmod.3dmgame.com']);

export const ARCHIVE = /\.(?:zip|rar|7z|tar|gz|bz2|xz)(?:[?#]|$)/i;

// 下载入口类型枚举：采集器与 schema 共用的唯一清单。
export const DOWNLOAD_TYPES = ['netdisk', 'page', 'afdian'];

export const hostOf = (value) => {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return '';
  }
};

export const isHttp = (value) => /^https?:\/\//i.test(value ?? '');

export const isNetdiskHost = (host) => NETDISK_HOSTS.has(String(host ?? '').toLowerCase());

export const isDirectHost = (host) => DIRECT_HOSTS.has(String(host ?? '').toLowerCase());

export const isArchiveUrl = (url) => ARCHIVE.test(url ?? '');

/** 爱发电只收作者页（/a/<name>、旧站 /@<name> 或站点根），付费帖子与支付入口不收。 */
export function afdianAllowed(url) {
  try {
    const { hostname, pathname } = new URL(url);
    if (!AFDIAN_HOSTS.has(hostname)) return false;
    return pathname === '/' || pathname === '' || pathname.startsWith('/a/') || pathname.startsWith('/@');
  } catch {
    return false;
  }
}

/**
 * 入口性质判定。sourceHost 是来源详情页主机；返回 'afdian' / 'netdisk' / 'page'，
 * 不在白名单内的外部 URL 返回 null，由调用方丢弃并记录原因。
 */
export function classifyDownloadEntry(entry, sourceHost = '') {
  const host = String(entry?.host || hostOf(entry?.url ?? '')).toLowerCase();
  if (AFDIAN_HOSTS.has(host)) return 'afdian';
  if (isNetdiskHost(host) || /网盘|netdisk/i.test(`${entry?.format ?? ''} ${entry?.label ?? ''}`)) return 'netdisk';
  if (isDirectHost(host) || (sourceHost && host === sourceHost)) return 'page';
  return null;
}
