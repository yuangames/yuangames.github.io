// 模组条目的质量门（docs/mods-template.md 第 9 节、spec 质量门）。
// 命中任一原因即跳过发布；返回原因码数组，空数组表示可发布。
import { forbiddenReason } from './download.js';
import { DOWNLOAD_TYPES } from './links.js';

// 必填字段清单的唯一出处；候选报告复用同一清单（report.js 转出口径一致）。
export const REQUIRED_MOD_FIELDS = ['title', 'game', 'modAuthor', 'sourceName', 'sourceUrl', 'downloadLinks'];

const DOWNLOAD_TYPE_SET = new Set(DOWNLOAD_TYPES);

const present = (value) => {
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(String(value ?? '').trim());
};

/** 单条下载入口是否合规：类型在白名单内、URL 合法、不命中违禁词。 */
export function isCompliantDownloadLink(link) {
  if (!link || typeof link !== 'object') return false;
  if (!DOWNLOAD_TYPE_SET.has(link.type)) return false;
  if (!/^https?:\/\//i.test(link.url ?? '')) return false;
  if (link.type === 'afdian') {
    try {
      const { pathname } = new URL(link.url);
      if (!(pathname === '/' || pathname.startsWith('/a/') || pathname.startsWith('/@'))) return false;
    } catch {
      return false;
    }
  }
  return !forbiddenReason(`${link.label ?? ''} ${link.url}`);
}

export function modQualityReasons(mod, { gameSlugs = [] } = {}) {
  const reasons = [];
  for (const field of REQUIRED_MOD_FIELDS) {
    if (!present(mod?.[field])) reasons.push(`missing:${field}`);
  }
  if (present(mod?.game) && !new Set(gameSlugs).has(mod.game)) reasons.push('game-missing');

  const links = Array.isArray(mod?.downloadLinks) ? mod.downloadLinks : [];
  if (links.length === 0 || !links.every(isCompliantDownloadLink)) reasons.push('download-links');

  // 封面可以来自截图池：没有独立封面但有截图时，图片池会挑最清晰的一张当头图。
  const hasCoverSource =
    present(mod?.cover) || (Array.isArray(mod?.screenshots) && mod.screenshots.length > 0);
  if (!hasCoverSource || (mod?.coverFile !== undefined && !present(mod.coverFile))) {
    reasons.push('cover-missing');
  }
  if (!present(mod?.descriptionParagraphs)) reasons.push('description-empty');
  return reasons;
}
