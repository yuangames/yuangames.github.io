// 已收录游戏索引与名称匹配：mod 页只带来源站的游戏名，必须落到本站 game-*.md 条目才能进候选。
import fs from 'node:fs/promises';
import path from 'node:path';

/** 归一化：全角转半角、去全部标点与空白、转小写。 */
export const normalizeName = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .toLowerCase();

/** 只解析 title / subtitle / steamAppid 三个标量字段，足够做名称匹配与游戏身份回填。 */
function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return {};
  const result = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^(title|subtitle|steamAppid)\s*:\s*(.*)$/.exec(line.trim());
    if (!field) continue;
    let value = field[2].trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    result[field[1]] = value;
  }
  return result;
}

/** 读取 site/src/content/articles 下的 game-*.md，建立 slug -> 标题/副标题/appid 索引。 */
export async function loadGameIndex(articlesDir) {
  const files = (await fs.readdir(articlesDir)).filter((name) => /^game-.*\.md$/.test(name)).sort();
  const index = [];
  for (const file of files) {
    const slug = file.slice(0, -3);
    const text = await fs.readFile(path.join(articlesDir, file), 'utf8');
    const { title = '', subtitle = '', steamAppid = '' } = parseFrontmatter(text);
    // 1. 优先读显式 steamAppid；2. 旧文章没有该字段时从 storeLinks 的 Steam 链接兜底解析。
    const legacyAppid = /store\.steampowered\.com\/app\/(\d+)/.exec(text)?.[1] ?? '';
    index.push({ slug, title, subtitle, appid: /^\d+$/.test(steamAppid) ? steamAppid : legacyAppid });
  }
  return index;
}

// 基础名匹配只允许「重制 / 决定 / 年度 / 完全」这类后缀，避免把系列续作误判成同一游戏。
const BASE_NAME_SUFFIX =
  /^(?:(?:remastered?|remaster|重制版?|决定版|年度版|完全版|终极版|enhanced|edition)+)$/i;

const articleNames = (game) => [
  { value: normalizeName(game.title), kind: 'title' },
  { value: normalizeName(game.subtitle), kind: 'subtitle' },
].filter((name) => name.value);

/**
 * 名称匹配：精确 -> 别名 -> 基础名（允许重制后缀）。
 * 返回 { slug, title, matchedBy, ambiguous }；无法关联返回 null。
 * ambiguous 表示同一层级命中多个条目（例如站内重复的《缺氧》），由调用方决定如何处理。
 */
export function matchGame({ gameName, gameEname } = {}, index = [], aliases = {}) {
  const sourceNames = [...new Set(
    [normalizeName(gameName), normalizeName(gameEname)].filter(Boolean),
  )];
  if (!sourceNames.length || !index.length) return null;

  const exact = [];
  const alias = [];
  const baseName = [];
  const normalizedAliases = new Map(
    Object.entries(aliases).map(([key, slug]) => [normalizeName(key), slug]),
  );

  for (const game of index) {
    const names = articleNames(game);
    const appid = /^\d+$/.test(String(game.appid ?? '')) ? String(game.appid) : '';
    if (sourceNames.some((source) => names.some((name) => name.value === source))) {
      exact.push({ slug: game.slug, title: game.title, appid, matchedBy: 'exact' });
      continue;
    }
    if (sourceNames.some((source) => normalizedAliases.get(source) === game.slug)) {
      alias.push({ slug: game.slug, title: game.title, appid, matchedBy: 'alias' });
      continue;
    }
    const baseHit = sourceNames.some((source) =>
      names.some((name) => name.value.length > source.length
        && name.value.startsWith(source)
        && BASE_NAME_SUFFIX.test(name.value.slice(source.length))));
    if (baseHit) baseName.push({ slug: game.slug, title: game.title, appid, matchedBy: 'base-name' });
  }

  const best = exact.length ? exact : alias.length ? alias : baseName;
  if (!best.length) return null;
  return { ...best[0], ambiguous: best.length > 1 };
}

/** 读取别名表：键是来源站游戏名，值是本站游戏条目 slug。 */
export async function loadAliases(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

/** 游戏基础映射缺失或损坏时视为无补强，不阻断 mod 采集。 */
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
 * 把映射中已发布到站内的游戏并入索引；同一 slug 以已发布文章为准，
 * 避免同名条目在 matchGame 里被误判为歧义。
 */
export function buildMappingIndex(entries, published, index = []) {
  const known = new Set(index.map((game) => game.slug));
  const merged = [];
  for (const entry of entries) {
    if (entry.appid == null || entry.delisted === true) continue;
    const slug = published.get(String(entry.appid));
    if (!slug || known.has(slug)) continue;
    known.add(slug);
    merged.push({
      slug,
      title: entry.nameCn || entry.nameEn || '',
      subtitle: entry.nameEn || '',
      appid: String(entry.appid),
    });
  }
  return merged;
}

/** 读取映射与发布记录并生成补强索引。 */
export async function loadMappingIndex(mappingFile, publishedStateFile, index = []) {
  return buildMappingIndex(
    await loadMapping(mappingFile),
    await loadPublishedSlugs(publishedStateFile),
    index,
  );
}
