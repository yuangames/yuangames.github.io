// GameMeta 回填：优先读游戏库条目（workbuddy/src/content/articles/<gameSlug>.md）的 frontmatter，
// 缺字段再用 Steam appdetails 补齐。采集器只读站点内容，不写。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

/** 解析本站文章 frontmatter（只支持我们生成的单行标量与 JSON 数组）。 */
export function parseFrontmatter(text) {
  const source = String(text ?? '');
  if (!source.startsWith('---')) return {};
  const end = source.indexOf('\n---', 3);
  if (end === -1) return {};
  const block = source.slice(4, end);
  const out = {};
  for (const line of block.split('\n')) {
    const match = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    const [, key, raw] = match;
    const value = raw.trim();
    if (!value) continue;
    try {
      out[key] = JSON.parse(value);
    } catch {
      out[key] = value.replace(/^['"]|['"]$/g, '');
    }
  }
  return out;
}

export async function readGameEntry(gameSlug) {
  if (!gameSlug || !/^game-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(gameSlug)) return null;
  const file = path.join(config.paths.articles, `${gameSlug}.md`);
  try {
    return parseFrontmatter(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

/** 从游戏库条目里挑出攻略要复用的 GameMeta 字段。 */
export function metaFromGameEntry(entry) {
  if (!entry) return {};
  const genres = Array.isArray(entry.genres) ? entry.genres.filter((item) => typeof item === 'string') : [];
  const platforms = Array.isArray(entry.platforms) ? entry.platforms.filter((item) => typeof item === 'string') : [];
  const storeLinks = Array.isArray(entry.storeLinks)
    ? entry.storeLinks.filter((link) => link && /^https?:\/\//i.test(String(link.href)))
    : [];
  return {
    ...(entry.subtitle ? { nameEn: entry.subtitle } : {}),
    ...(entry.developer ? { developer: entry.developer } : {}),
    ...(entry.publisher ? { publisher: entry.publisher } : {}),
    ...(typeof entry.releaseDate === 'string' ? { releaseDate: entry.releaseDate.slice(0, 10) } : {}),
    ...(genres.length ? { genres } : {}),
    ...(platforms.length ? { platforms } : {}),
    ...(storeLinks.length ? { storeLinks } : {}),
  };
}

/** 合并来源：Steam 数据兜底，游戏库条目覆盖。 */
export function mergeMeta(base = {}, overlay = {}) {
  const merged = { ...base, ...overlay };
  for (const key of ['genres', 'platforms', 'storeLinks']) {
    if (Array.isArray(merged[key]) && merged[key].length === 0) delete merged[key];
  }
  return merged;
}
