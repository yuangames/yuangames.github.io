// 采集进度落在仓库内的 state.json：可读、可手工修、与图片同库。
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';

export const emptyState = () => ({ version: 1, seeded: false, pool: [], games: {} });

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

export async function loadState() {
  try {
    const text = await fs.readFile(config.paths.stateFile, 'utf8');
    const parsed = JSON.parse(text);
    return { ...emptyState(), ...parsed };
  } catch {
    return emptyState();
  }
}

export async function saveState(state) {
  await fs.mkdir(path.dirname(config.paths.stateFile), { recursive: true });
  await fs.writeFile(config.paths.stateFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}
