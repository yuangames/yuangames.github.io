// 通用小工具：稳定序列化（沿用游戏库采集器思路）、哈希、文本归一化与延时。
import crypto from 'node:crypto';

/** 键排序后再拼接，保证同一份内容无论对象键序如何都算出同一个哈希。 */
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 折叠所有空白并去掉首尾，便于统计字数与比较标题。 */
export function normalizeText(value) {
  return String(value ?? '')
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 用于去重的 URL 指纹：去 www、去 hash、去尾斜杠、小写。 */
export function keyOfUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return '';
  try {
    const parsed = new URL(url.trim());
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return parsed.toString().replace(/\/+$/, '').toLowerCase();
  } catch {
    return url.toLowerCase().replace(/\s+/g, '');
  }
}
