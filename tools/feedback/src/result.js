// 反馈结果判定：对比派发前快照与 origin/main 上的页面文件 / 映射条目，
// 得出 page-updated / mapping-updated / none；并按需把建议中文名写入 pending。
import { nameKey } from '../../game-collector/src/namemap.js';

const IGNORED_KEYS = new Set(['updatedAt']);

function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (IGNORED_KEYS.has(key)) continue;
      out[key] = normalize(value[key]);
    }
    return out;
  }
  return value;
}

function samePage(before, after) {
  return (before ?? null) === (after ?? null);
}

function sameMapping(before, after) {
  return JSON.stringify(normalize(before ?? null)) === JSON.stringify(normalize(after ?? null));
}

/**
 * @param {{before: {pageFile: string|null, mappingEntry: object|null},
 *          after: {pageFile: string|null, mappingEntry: object|null}}} input
 * @returns {'page-updated'|'mapping-updated'|'none'}
 */
export function compareOutcome({ before, after }) {
  const beforeState = before ?? {};
  const afterState = after ?? {};
  if (!samePage(beforeState.pageFile, afterState.pageFile)) return 'page-updated';
  if (!sameMapping(beforeState.mappingEntry, afterState.mappingEntry)) {
    return 'mapping-updated';
  }
  return 'none';
}

/**
 * 从 origin/main 上的原始文本恢复 name-map；旧版只有 names 分区时视为 confirmed。
 * 解析失败或没有该文件时返回 null，交给调用方回退到工作树版本。
 * @param {string|null} raw
 * @returns {{confirmed: object, pending: object}|null}
 */
export function parseNameMap(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const data = JSON.parse(raw);
    return { confirmed: data.confirmed ?? data.names ?? {}, pending: data.pending ?? {} };
  } catch {
    return null;
  }
}

/**
 * 把建议中文名写入 pending 待核对区；不触碰 confirmed。
 * @param {{confirmed?: object, pending?: object}} nameMap
 * @param {{nameEn?: string, suggestedNameCn?: string}} entry
 * @returns {boolean} 是否发生写入
 */
export function applyPendingName(nameMap, entry) {
  const nameEn = typeof entry?.nameEn === 'string' ? entry.nameEn.trim() : '';
  const suggested = typeof entry?.suggestedNameCn === 'string'
    ? entry.suggestedNameCn.trim()
    : '';
  if (!nameEn || !suggested) return false;

  const map = nameMap ?? {};
  map.pending ??= {};
  const key = nameKey(nameEn);
  if (map.pending[key] === suggested) return false;

  map.pending[key] = suggested;
  return true;
}
