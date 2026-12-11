// 采集进度落在仓库内的 state.json：可读、可手工修、与图片同库。
// 同一款游戏以 Steam appid 为主键；源站 sourceId 降为别名索引。
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';

// 存量 retry 记录没有轮次字段，迁移时按此值初始化，使其下一轮即进入积压区。
export const TRANSIENT_BACKLOG_ROUNDS = 3;

export const emptyState = () => ({
  version: 2,
  seeded: false,
  pool: [],
  games: {},
  aliases: {},
  retry: {},
  abandoned: {},
  translations: {},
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
      const legacySourceId = original.sourceId ?? (appid !== key ? key : undefined);
      const sourceId = legacySourceId ?? (isGame ? sourceByAppid.get(appid) : undefined);
      // canonical appid 记录先落位；碰撞只补缺失的 sourceId，绝不覆盖 slug/hash/file 等进度。
      if (migrated[appid]) {
        if (!migrated[appid].sourceId && sourceId) migrated[appid].sourceId = sourceId;
      } else {
        migrated[appid] = { ...original, ...(isGame ? { appid } : {}), ...(sourceId ? { sourceId } : {}) };
      }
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
  // 存量 retry 没有轮次字段：统一初始化为退场上限，让历史积压条目下一轮即退出优先队列。
  // 新数据由 recordFailure 逐轮累加，不受此影响。
  for (const record of Object.values(state.retry)) {
    if (record?.transient && record.transientRounds == null) {
      record.transientRounds = TRANSIENT_BACKLOG_ROUNDS;
    }
  }
  state.pool ??= [];
  state.translations ??= {};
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
