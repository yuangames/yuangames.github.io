// 译名表读写与回写。可信来源进 confirmed，机器翻译进 pending，两区互不污染。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

const normalizeKey = (text) =>
  (text ?? '').trim().toLowerCase().replace(/[\s:：\-–—]+/g, ' ').trim();

/** 读取译名表；旧版只有 names 分区时视为 confirmed，另开 pending。 */
export async function loadNameMap() {
  try {
    const data = JSON.parse(await fs.readFile(config.paths.nameMap, 'utf8'));
    return { confirmed: data.confirmed ?? data.names ?? {}, pending: data.pending ?? {} };
  } catch {
    return { confirmed: {}, pending: {} };
  }
}

export async function saveNameMap(map) {
  await fs.mkdir(path.dirname(config.paths.nameMap), { recursive: true });
  await fs.writeFile(
    config.paths.nameMap,
    `${JSON.stringify({ comment: '中文译名表：confirmed 由 Steam 或维基自动写入，pending 需人工核对', ...map }, null, 2)}\n`,
    'utf8',
  );
}

/** 从条目名推导词表键，与采集时的归一化口径保持一致。 */
export const nameKey = (nameEn) => normalizeKey(nameEn);

/**
 * 按来源决定落哪个分区。只有 steam 与 wiki 视为可信；
 * llm 与 translator 只进待核对区，literal 不入表。
 */
export function absorbName(map, nameEn, nameCn, source) {
  if (!nameCn || !nameEn || nameCn === nameEn) return false;
  const key = nameKey(nameEn);
  map.confirmed ??= {};
  map.pending ??= {};
  // 已有正式词条时不再记录机翻结果，避免待核对区与正式结论互相矛盾。
  if (map.confirmed[key]) return false;
  if (source === 'steam' || source === 'wiki' || source === 'existing-article') {
    map.confirmed[key] = nameCn;
    delete map.pending[key];
    return true;
  }
  if (source === 'literal') return false;
  if (map.pending[key]) return false;
  map.pending[key] = nameCn;
  return true;
}
