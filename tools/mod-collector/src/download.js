// 下载信息白名单（ADR-0006 / docs/mods-template.md 第 5.2 节）。
// 只输出三种入口：网盘 netdisk、来源/本地下载页 page、爱发电作者页 afdian。
// 磁力/BT、破解/激活、捆绑本体、付费内容与支付入口一律丢弃；没有合法入口时 links 为空。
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

const AFDIAN_HOSTS = new Set(['afdian.com', 'afdian.net', 'afdian.life']);
const DIRECT_HOSTS = new Set(['dmod.3dmgame.com']);

const ARCHIVE = /\.(?:zip|rar|7z|tar|gz|bz2|xz)(?:[?#]|$)/i;

const FORBIDDEN = [
  { pattern: /magnet:\?|ed2k:\/\/|thunder:\/\//i, reason: 'magnet-bt' },
  { pattern: /\.torrent\b|磁力|种子/i, reason: 'magnet-bt' },
  { pattern: /破解|激活码|激活|注册机|keygen|\bcrack\b/i, reason: 'crack-activation' },
  { pattern: /付费|购买|充值|会员|支付|价格|price|purchase|payment/i, reason: 'paid-content' },
  { pattern: /捆绑|整合包|包含本体|自带本体|附赠本体|游戏本体|含本体/i, reason: 'bundled-game' },
];

const hostOf = (value) => {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return '';
  }
};

const isHttp = (value) => /^https?:\/\//i.test(value ?? '');

/** 命中任一违禁模式即返回原因；用于入口 URL 与展示名。 */
export function forbiddenReason(value) {
  const text = String(value ?? '');
  for (const { pattern, reason } of FORBIDDEN) {
    if (pattern.test(text)) return reason;
  }
  return '';
}

/** 爱发电只收作者页（/a/<name>、旧站 /@<name> 或站点根），付费帖子与支付入口不收。 */
function afdianAllowed(url) {
  try {
    const { hostname, pathname } = new URL(url);
    if (!AFDIAN_HOSTS.has(hostname)) return false;
    return pathname === '/' || pathname === '' || pathname.startsWith('/a/') || pathname.startsWith('/@');
  } catch {
    return false;
  }
}

/** 从资源描述里提取网盘提取码（「提取码：83y6」「密码: abcd」）。 */
function extractCode(...values) {
  for (const value of values) {
    const text = String(value ?? '');
    const match = /(?:提取码|访问码|密码|code)\s*[:：]?\s*([A-Za-z0-9]{4,12})/i.exec(text);
    if (match) return match[1];
  }
  return '';
}

const isNetdisk = (entry) =>
  NETDISK_HOSTS.has(entry.host) || /网盘|netdisk/i.test(`${entry.format} ${entry.label}`);

const isDirect = (entry) =>
  DIRECT_HOSTS.has(entry.host) || ARCHIVE.test(entry.url) || /本地下载|local/i.test(entry.format);

function classify(entry) {
  if (AFDIAN_HOSTS.has(entry.host)) return 'afdian';
  if (isNetdisk(entry)) return 'netdisk';
  if (isDirect(entry)) return 'page';
  return 'page';
}

const linkKey = (link) => `${link.type}|${link.url}`;

/** 旧版本让位给同名资源的最新版本，避免把历史包当成入口。 */
function dropSuperseded(entries) {
  const latestNames = new Set(
    entries.filter((entry) => entry.latest === true && entry.name).map((entry) => entry.name),
  );
  return entries.filter((entry) => entry.latest !== false || !entry.name || !latestNames.has(entry.name));
}

const extractUrls = (text) =>
  [...new Set(String(text ?? '').match(/https?:\/\/[^\s<>"')]+/g) ?? [])];

/**
 * 把详情页的原始下载入口过滤成白名单 downloadLinks。
 * 返回 { links, reasons }；reasons 记录被丢弃的违禁入口与「无合法入口」。
 */
export function filterDownloadLinks({
  downloadEntries = [],
  originalUrl = '',
  content = '',
  directions = '',
} = {}) {
  const reasons = [];
  const links = [];
  const seen = new Set();

  const push = (link) => {
    const key = linkKey(link);
    if (seen.has(key)) return;
    seen.add(key);
    links.push(link);
  };

  const consider = (entry, fallbackLabel) => {
    const url = String(entry.url ?? '').trim();
    const label = String(entry.label ?? entry.format ?? '').trim() || fallbackLabel;
    const reason = forbiddenReason(`${label} ${url}`);
    if (reason) {
      reasons.push(`forbidden:${reason}:${label || url}`);
      return;
    }
    if (!isHttp(url)) return;
    if (AFDIAN_HOSTS.has(hostOf(url)) && !afdianAllowed(url)) {
      reasons.push(`forbidden:paid-content:${label || url}`);
      return;
    }
    const type = classify(entry);
    if (type === 'afdian') {
      push({ type: 'afdian', label: label || '作者主页', url });
      return;
    }
    const link = { type, label, url };
    if (type === 'netdisk') {
      const code = extractCode(entry.desc, entry.code, label);
      if (code) link.code = code;
    }
    if (entry.size) link.size = String(entry.size);
    if (entry.version) link.version = String(entry.version);
    push(link);
  };

  for (const entry of dropSuperseded(downloadEntries)) {
    consider(entry, '下载入口');
  }

  if (isHttp(originalUrl)) {
    consider({ url: originalUrl, label: '来源页', format: '', host: hostOf(originalUrl) }, '来源页');
  }

  // 简介/说明里的爱发电作者页：只补作者页，不把正文里的网盘地址带进下载信息。
  for (const url of [...extractUrls(content), ...extractUrls(directions)]) {
    if (!AFDIAN_HOSTS.has(hostOf(url))) continue;
    if (!afdianAllowed(url)) {
      reasons.push(`forbidden:paid-content:${url}`);
      continue;
    }
    push({ type: 'afdian', label: '作者主页', url });
  }

  if (links.length === 0) reasons.push('no-valid-download');
  return { links, reasons };
}
