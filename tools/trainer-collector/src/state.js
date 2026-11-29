import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';

export const STATE_VERSION = 1;
export const emptyState = () => ({ version: STATE_VERSION, trainers: {}, retry: {}, abandoned: {} });
export const trainerKey = (sourceId) => String(sourceId);

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export const hashTrainer = (trainer) => crypto.createHash('sha256').update(stableStringify(trainer)).digest('hex');

export async function loadState({ file = config.paths.stateFile } = {}) {
  try {
    const text = await fs.readFile(file, 'utf8');
    const parsed = JSON.parse(text);
    return { ...emptyState(), ...parsed, trainers: parsed.trainers ?? {} };
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw error;
  }
}

export async function saveState(state, options = {}) {
  const file = options.file ?? config.paths.stateFile;
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
