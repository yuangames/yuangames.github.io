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
    `${JSON.stringify({ comment: '中文译名待核对区：确认后写回 game-list.json', ...map }, null, 2)}\n`,
    'utf8',
  );
}

/** 从条目名推导词表键，与采集时的归一化口径保持一致。 */
export const nameKey = (nameEn) => normalizeKey(nameEn);

/**
 * 只写待核对区。正式中文名以游戏基础映射为准，name-map 不再沉淀 confirmed；
 * 人工核对后把结论写回 game-list.json。
 */
export function absorbName(map, nameEn, nameCn, source) {
  if (!nameCn || !nameEn || nameCn === nameEn) return false;
  if (source === 'literal') return false;
  map.pending ??= {};
  const key = nameKey(nameEn);
  if (map.pending[key]) return false;
  map.pending[key] = nameCn;
  return true;
}
