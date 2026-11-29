// 采集进度落在仓库内的 state.json：可读、可手工修、与文章同库。
// 主键 = 游戏 slug + 来源站 mod id；工单 02 只读取与原子写入，不在此阶段产生发布记录。
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';

export const STATE_VERSION = 1;

export const emptyState = () => ({ version: STATE_VERSION, mods: {}, retry: {}, abandoned: {}, merges: {} });

/** 去重主键：游戏 slug + 来源站 mod id。 */
export const modKey = ({ game, sourceId }) => `${game}|${sourceId}`;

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

/** 内容哈希：决定已发布条目是否需要原地更新。 */
export const hashMod = (mod) =>
  crypto.createHash('sha256').update(stableStringify(mod)).digest('hex');

export async function loadState({ file = config.paths.stateFile } = {}) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw error;
  }
  const parsed = JSON.parse(text);
  return { ...emptyState(), ...parsed, mods: parsed.mods ?? {}, merges: parsed.merges ?? {} };
}

/** 临时文件写入后原子替换，避免半写状态被下一轮读到。 */
export async function saveState(state, options = {}) {
  const file = options.file ?? config.paths.stateFile;
  const mkdir = options.mkdir ?? fs.mkdir;
  const writeFile = options.writeFile ?? fs.writeFile;
  const rename = options.rename ?? fs.rename;
  const rm = options.rm ?? fs.rm;
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${process.pid}.${crypto.randomUUID()}.tmp`,
  );
  try {
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
