// 采集进度落在仓库内的 state.json：可读、可手工修、与图片同库。
// 同一款游戏以 Steam appid 为主键；源站 sourceId 降为别名索引。
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';

export const emptyState = () => ({
  version: 2,
  seeded: false,
  pool: [],
  games: {},
  aliases: {},
  retry: {},
  abandoned: {},
});

/** 稳定序列化：键排序后再拼接，保证同一份资料算出同一个哈希。 */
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

export const hashGame = (game) =>
  crypto.createHash('sha256').update(stableStringify(game)).digest('hex');

/**
 * 旧版本用 sourceId 当主键，这里按池内对应关系改挂到 appid。
 * 池中查不到的条目保持原样，避免误判为已发布而重复发帖。
 */
function migrate(state, pool) {
  if (state.version >= 2) return state;
  const bySource = new Map(pool.map((game) => [game.sourceId, game]));
  const games = {};
  for (const [key, record] of Object.entries(state.games ?? {})) {
    const appid = bySource.get(key)?.appid;
    if (appid && String(appid) !== key) {
      games[String(appid)] = { ...record, sourceId: key };
      state.aliases[key] = String(appid);
    } else {
      games[key] = { ...record, sourceId: bySource.get(key)?.sourceId ?? null };
    }
  }
  state.games = games;
  state.aliases ??= {};
  state.retry ??= {};
  state.abandoned ??= {};
  state.version = 2;
  return state;
}

export async function loadState() {
  try {
    const text = await fs.readFile(config.paths.stateFile, 'utf8');
    const parsed = JSON.parse(text);
    const merged = { ...emptyState(), ...parsed };
    return migrate(merged, merged.pool ?? []);
  } catch {
    return emptyState();
  }
}

export async function saveState(state) {
  await fs.mkdir(path.dirname(config.paths.stateFile), { recursive: true });
  await fs.writeFile(config.paths.stateFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}
