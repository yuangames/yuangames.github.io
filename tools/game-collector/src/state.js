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

/** 旧 sourceId 主键按池、发布记录或别名索引迁移；重复记录保留 appid 键下的原进度。 */
export function migrateState(state, pool = state.pool ?? []) {
  const bySource = new Map(pool.map((game) => [String(game.sourceId), game]));
  const sourceByAppid = new Map(pool.filter((game) => game.appid).map((game) => [String(game.appid), String(game.sourceId)]));
  const appidFor = (key, record = {}) => {
    const direct = record.appid ?? bySource.get(key)?.appid;
    const alias = state.aliases?.[key];
    return String(direct || alias || key);
  };
  const migrateRecords = (records, isGame = false) => {
    const migrated = {};
    const ordered = Object.entries(records ?? {}).sort(([left], [right]) =>
      Number(left !== appidFor(left, records[left])) - Number(right !== appidFor(right, records[right])));
    for (const [key, original] of ordered) {
      const appid = appidFor(key, original);
      const sourceId = original.sourceId ?? (appid !== key ? key : sourceByAppid.get(appid));
      const record = { ...original, ...(isGame ? { appid } : {}), ...(sourceId ? { sourceId } : {}) };
      // 同时存在新旧键时只保留一条记录，避免重复发布或覆盖已保存进度。
      if (migrated[appid]) continue;
      migrated[appid] = record;
      if (appid !== key) state.aliases[key] = appid;
      if (sourceId) state.aliases[sourceId] = appid;
    }
    return migrated;
  };
  state.games = migrateRecords(state.games, true);
  state.aliases ??= {};
  for (const [sourceId, appid] of Object.entries(state.aliases)) {
    state.aliases[sourceId] = appidFor(sourceId, state.games[appid]);
  }
  state.retry = migrateRecords(state.retry);
  state.abandoned = migrateRecords(state.abandoned);
  state.pool ??= [];
  state.version = 2;
  return state;
}

export async function loadState({ file = config.paths.stateFile } = {}) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw error;
  }
  const parsed = JSON.parse(text);
  const merged = { ...emptyState(), ...parsed };
  return migrateState(merged);
}

export async function saveState(state, options = {}) {
  const file = options.file ?? config.paths.stateFile;
  const mkdir = options.mkdir ?? fs.mkdir;
  const writeFile = options.writeFile ?? fs.writeFile;
  const rename = options.rename ?? fs.rename;
  const rm = options.rm ?? fs.rm;
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
