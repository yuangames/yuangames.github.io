// 游戏身份解析：来源站英文/中文名 → 游戏基础映射 appid → game-collector 发布记录 slug。
// 映射缺失或歧义时保持原始文本，不猜。
import fs from 'node:fs/promises';
import path from 'node:path';

const ENTITIES = {
  '&amp;': '&',
  '&#038;': '&',
  '&#8217;': '’',
  '&quot;': '"',
  '&#39;': "'",
};

export const decodeEntities = (value) =>
  String(value ?? '').replace(/&(?:amp|#038|#8217|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity);

/** 归一化：解实体、全角转半角、去标点空白、小写。 */
export const normalizeName = (value) =>
  decodeEntities(value).normalize('NFKC').replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase();

/** 映射缺失或损坏时视为无补强，不阻断修改器采集。 */
export async function loadMapping(file) {
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(data.games) ? data.games : [];
  } catch {
    return [];
  }
}

/** game-collector 的发布记录：appid -> 站内 slug。 */
export async function loadPublishedSlugs(file) {
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    const result = new Map();
    for (const [appid, record] of Object.entries(data.games ?? {})) {
      if (record?.slug) result.set(String(appid), record.slug);
    }
    return result;
  } catch {
    return new Map();
  }
}

/**
 * 解析站内游戏 slug。同名命中多个 appid、或映射游戏尚未发布时返回 null，
 * 调用方保留原始游戏名，不产生死链。
 */
export function resolveGameSlug({ gameName, gameEname } = {}, { mapping = [], published = new Map() } = {}) {
  const sources = new Set([normalizeName(gameName), normalizeName(gameEname)].filter(Boolean));
  if (!sources.size) return null;
  const appids = new Set();
  for (const entry of mapping) {
    if (entry.appid == null || entry.delisted === true) continue;
    const names = [entry.nameEn, entry.nameCn].map(normalizeName).filter(Boolean);
    if (names.some((name) => sources.has(name))) appids.add(String(entry.appid));
  }
  if (appids.size !== 1) return null;
  const [appid] = appids;
  const slug = published.get(appid);
  return slug ? { appid, slug } : null;
}

const scalarFrom = (text, key) => {
  const match = new RegExp(`^${key}:\\s*(.+?)\\s*$`, 'm').exec(text);
  if (!match) return '';
  const raw = match[1];
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1);
    }
  }
  return raw.replace(/^['"]|['"]$/g, '');
};

/** 读取站内游戏库条目（title/subtitle/steamAppid），作为映射与发布记录的补充来源。 */
export async function loadSiteGames(articlesDir) {
  let files;
  try {
    files = (await fs.readdir(articlesDir)).filter((name) => /^game-.*\.md$/.test(name));
  } catch {
    return [];
  }
  const games = [];
  for (const file of files) {
    const text = await fs.readFile(path.join(articlesDir, file), 'utf8');
    // 1. 优先读显式 steamAppid；2. 旧文章从 storeLinks 的 Steam 链接兜底解析。
    const appid = /^steamAppid:\s*(\d+)/m.exec(text)?.[1]
      ?? /store\.steampowered\.com\/app\/(\d+)/.exec(text)?.[1]
      ?? '';
    if (!appid) continue;
    const title = scalarFrom(text, 'title');
    const subtitle = scalarFrom(text, 'subtitle');
    games.push({ appid, nameCn: title, nameEn: subtitle || title, slug: file.slice(0, -3) });
  }
  return games;
}

/** 读取映射、发布记录与站内游戏库条目，返回解析上下文。 */
export async function loadGameContext(mappingFile, publishedStateFile, articlesDir = '') {
  const mapping = await loadMapping(mappingFile);
  const published = await loadPublishedSlugs(publishedStateFile);
  if (articlesDir) {
    for (const game of await loadSiteGames(articlesDir)) {
      mapping.push({ appid: game.appid, nameEn: game.nameEn, nameCn: game.nameCn });
      if (game.slug) published.set(String(game.appid), game.slug);
    }
  }
  return { mapping, published };
}