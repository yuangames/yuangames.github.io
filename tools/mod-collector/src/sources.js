// 源注册表读取与选择。层级、入口 URL、窗口大小与启用开关都来自 data/sources.json。
import fs from 'node:fs/promises';
import { config } from './config.js';

export async function readSources(file = config.paths.sourcesFile) {
  const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
  const sources = Array.isArray(parsed) ? parsed : parsed.sources;
  if (!Array.isArray(sources) || sources.length === 0) throw new Error('源注册表为空');
  for (const source of sources) {
    if (!source.id || !source.name) throw new Error(`源注册表条目缺 id/name：${JSON.stringify(source)}`);
  }
  return sources;
}

export function selectSource(sources, id = '') {
  if (id) return sources.find((source) => source.id === id) ?? null;
  return sources.find((source) => source.enabled) ?? sources[0] ?? null;
}
