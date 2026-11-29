// 下载信息白名单（ADR-0006 / docs/mods-template.md 第 5.2 节）。
// 只输出三种入口：网盘 netdisk、来源/本地下载页 page、爱发电作者页 afdian。
// 磁力/BT、破解/激活、捆绑本体、付费内容与支付入口一律丢弃；没有合法入口时 links 为空。
// 域名白名单与入口判定集中在 links.js，采集器与频道适配器共用。
import {
  AFDIAN_HOSTS,
  afdianAllowed,
  classifyDownloadEntry,
  hostOf,
  isHttp,
} from './links.js';

const FORBIDDEN = [
  { pattern: /magnet:\?|ed2k:\/\/|thunder:\/\//i, reason: 'magnet-bt' },
  { pattern: /\.torrent\b|磁力|种子/i, reason: 'magnet-bt' },
  { pattern: /破解|激活码|激活|注册机|keygen|\bcrack\b/i, reason: 'crack-activation' },
  { pattern: /付费|购买|充值|会员|支付|价格|price|purchase|payment/i, reason: 'paid-content' },
  { pattern: /捆绑|整合包|包含本体|自带本体|附赠本体|游戏本体|含本体/i, reason: 'bundled-game' },
];

/** 命中任一违禁模式即返回原因；用于入口 URL 与展示名。 */
export function forbiddenReason(value) {
  const text = String(value ?? '');
  for (const { pattern, reason } of FORBIDDEN) {
    if (pattern.test(text)) return reason;
  }
  return '';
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
  sourceUrl = '',
  url = '',
  content = '',
  directions = '',
} = {}) {
  const reasons = [];
  const links = [];
  const seen = new Set();
  // 来源页 URL：只有它自身域名的页面 / 直链才算 page，其余外部 URL 丢弃。
  const pageUrl = sourceUrl || url;
  const sourceHost = hostOf(pageUrl);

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
    const type = classifyDownloadEntry(entry, sourceHost);
    if (!type) {
      reasons.push(`external:${label || url}`);
      return;
    }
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
