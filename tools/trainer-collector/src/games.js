// 游戏身份解析：来源站英文/中文名 → 游戏基础映射 appid → game-collector 发布记录 slug。
// 映射缺失或歧义时保持原始文本，不猜。
import fs from 'node:fs/promises';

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

/** 读取映射与发布记录，返回解析上下文。 */
export async function loadGameContext(mappingFile, publishedStateFile) {
  return {
    mapping: await loadMapping(mappingFile),
    published: await loadPublishedSlugs(publishedStateFile),
  };
}