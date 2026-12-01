// 游戏基础映射：以 Steam appid 为主键的中英文名与发售事实。
// 主映射只收已发售 PC 游戏；观察名单允许未匹配到 Steam 的游民条目（appid 为空）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { nameKey } from './namemap.js';

export const NAME_SOURCES = ['steam', 'gamersky', 'wiki', 'existing-article', 'llm', 'translator'];
const TRUSTED_SOURCES = new Set(['steam', 'wiki', 'existing-article']);

/** 只有 Steam、维基与已有条目视为可信正式名；其余来源只进待核对区。 */
export const isTrustedSource = (source) => TRUSTED_SOURCES.has(source);

export const KINDS = { main: 'main', comingSoon: 'comingSoon' };

const emptyList = (kind) => ({
  comment:
    kind === KINDS.main
      ? '游戏基础映射：appid 为主键，Steam 官方为主源，游民星空补充中文名'
      : '新游观察名单：尚未在 Steam 正式发售的游戏，发售后再进入主映射',
  updatedAt: '',
  games: [],
});

const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');

function assertEntry(entry, kind, position) {
  const where = `${kind === KINDS.main ? 'game-list' : 'coming-soon'}[${position}]`;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error(`${where} 必须是对象`);
  }
  if (kind === KINDS.main && !/^\d+$/.test(String(entry.appid ?? ''))) {
    throw new Error(`${where} 缺少合法 appid`);
  }
  if (entry.appid != null && !/^\d+$/.test(String(entry.appid))) {
    throw new Error(`${where} appid 必须为数字串`);
  }
  if (typeof entry.nameEn !== 'string' || typeof entry.nameCn !== 'string') {
    throw new Error(`${where} nameEn/nameCn 必须为字符串`);
  }
  if (entry.nameCnSource != null && !NAME_SOURCES.includes(entry.nameCnSource)) {
    throw new Error(`${where} nameCnSource 非法：${entry.nameCnSource}`);
  }
  for (const field of ['platforms', 'genres']) {
    if (entry[field] != null && !isStringArray(entry[field])) {
      throw new Error(`${where} ${field} 必须为字符串数组`);
    }
  }
  if (
    entry.categories != null
    && !(
      Array.isArray(entry.categories)
      && entry.categories.every((item) => item && typeof item === 'object' && Number.isInteger(item.id))
    )
  ) {
    throw new Error(`${where} categories 必须为 { id, description } 数组`);
  }
  if (entry.singlePlayer != null && typeof entry.singlePlayer !== 'boolean') {
    throw new Error(`${where} singlePlayer 必须为布尔`);
  }
  if (entry.delisted != null && typeof entry.delisted !== 'boolean') {
    throw new Error(`${where} delisted 必须为布尔`);
  }
  if (kind === KINDS.main && entry.matchStatus != null) {
    throw new Error(`${where} 主映射不应包含 matchStatus`);
  }
  if (kind === KINDS.comingSoon && entry.matchStatus != null && !['matched', 'unmatched'].includes(entry.matchStatus)) {
    throw new Error(`${where} matchStatus 只能为 matched/unmatched`);
  }
}

/** 读取映射；文件缺失视为空表，内容损坏或字段非法则整轮失败，绝不静默清空。 */
export async function readList(file, kind = KINDS.main) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return emptyList(kind);
    throw error;
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path.basename(file)} 不是合法 JSON：${error.message}`, { cause: error });
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.games)) {
    throw new Error(`${path.basename(file)} 缺少 games 数组`);
  }
  data.games.forEach((entry, index) => assertEntry(entry, kind, index));
  return {
    comment: typeof data.comment === 'string' ? data.comment : emptyList(kind).comment,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
    games: data.games,
  };
}

/** 同目录临时文件 + rename，失败时正式文件保持原样。 */
export async function writeList(file, data, { kind = KINDS.main, writeFile, rename } = {}) {
  data.games?.forEach((entry, index) => assertEntry(entry, kind, index));
  const payload = { comment: data.comment, updatedAt: data.updatedAt, games: data.games ?? [] };
  const text = `${JSON.stringify(payload, null, 2)}\n`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    await (writeFile ?? fs.writeFile)(temporary, text, 'utf8');
    await (rename ?? fs.rename)(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return file;
}

export const loadGameList = (file = config.paths.gameList) => readList(file, KINDS.main);
export const saveGameList = (data, file = config.paths.gameList, options = {}) =>
  writeList(file, data, { ...options, kind: KINDS.main });
export const loadComingSoon = (file = config.paths.comingSoon) => readList(file, KINDS.comingSoon);
export const saveComingSoon = (data, file = config.paths.comingSoon, options = {}) =>
  writeList(file, data, { ...options, kind: KINDS.comingSoon });

/** 主键：有 appid 用 appid，游民未匹配条目退回 slug/中文名。 */
export const entryKey = (entry) =>
  entry.appid != null
    ? `appid:${entry.appid}`
    : `gamersky:${entry.gamerskyUrl ?? nameKey(entry.nameCn ?? '')}`;

const compareEntries = (left, right) => {
  const a = left.appid == null ? Number.POSITIVE_INFINITY : Number(left.appid);
  const b = right.appid == null ? Number.POSITIVE_INFINITY : Number(right.appid);
  if (a !== b) return a - b;
  return String(left.nameCn ?? left.nameEn ?? '').localeCompare(String(right.nameCn ?? right.nameEn ?? ''), 'zh');
};

// 参与「内容是否变化」判定的字段；updatedAt 本身不算内容。
const CONTENT_FIELDS = [
  'nameEn', 'nameCn', 'nameCnSource', 'releaseDate', 'platforms', 'genres',
  'categories', 'singlePlayer', 'gamerskyUrl', 'delisted', 'matchStatus',
];

const sameContent = (left, right) =>
  CONTENT_FIELDS.every((field) => JSON.stringify(left[field] ?? null) === JSON.stringify(right[field] ?? null));

/**
 * 合并写入：按主键只增不删，下架标记保留；
 * 已有可信中文名不会被游民或机翻来源覆盖；内容无变化时不刷新 updatedAt，重复运行不产生 diff。
 */
export function upsertGames(list, incoming, { today = new Date().toISOString().slice(0, 10), touchUpdatedAt = false, allowUndelist = false } = {}) {
  const byKey = new Map(list.games.map((entry) => [entryKey(entry), entry]));
  let changed = false;
  for (const entry of incoming) {
    const key = entryKey(entry);
    const previous = byKey.get(key);
    const merged = { ...previous, ...entry };
    // 下架默认保留；只有 refreshEntry 这类确认过接口可用的写入才允许恢复上架。
    if (previous?.delisted === true && !allowUndelist) merged.delisted = true;
    // 空名不得覆盖已有的中英文名（游民条目常缺英文名）。
    if (!merged.nameEn && previous?.nameEn) merged.nameEn = previous.nameEn;
    if (!merged.nameCn && previous?.nameCn) merged.nameCn = previous.nameCn;
    if (previous && isTrustedSource(previous.nameCnSource) && !isTrustedSource(entry.nameCnSource)) {
      merged.nameCn = previous.nameCn;
      merged.nameCnSource = previous.nameCnSource;
    }
    if (!touchUpdatedAt && previous && sameContent(previous, merged)) {
      merged.updatedAt = previous.updatedAt;
    } else {
      merged.updatedAt = entry.updatedAt ?? today;
      changed = true;
    }
    byKey.set(key, merged);
  }
  return {
    ...list,
    updatedAt: changed ? today : list.updatedAt,
    games: [...byKey.values()].sort(compareEntries),
  };
}

/** appid 与中英文名的归一化索引；同一名字命中多条时全部返回，交给调用方判歧义。 */
export function indexEntries(games) {
  const byAppid = new Map();
  const byName = new Map();
  for (const entry of games) {
    if (entry.appid != null) byAppid.set(String(entry.appid), entry);
    for (const name of [entry.nameEn, entry.nameCn]) {
      const key = nameKey(name ?? '');
      if (!key) continue;
      const bucket = byName.get(key) ?? [];
      if (!bucket.includes(entry)) bucket.push(entry);
      byName.set(key, bucket);
    }
  }
  return { byAppid, byName };
}

/** 按归一化名称查映射，未命中返回空数组。 */
export function findByName(games, name) {
  const key = nameKey(name ?? '');
  if (!key) return [];
  return indexEntries(games).byName.get(key) ?? [];
}