// 跨源合并（工单 06）：同一游戏下按「mod 名（归一化）+ 作者」把不同来源的同一条 mod
// 合并为一条模组条目。主键仍是 game + 来源站 mod id；被合并的新来源追加到该条的
// sources 与 downloadLinks，URL 与首次发布日期保持不变。
// 匹配要求名称与作者都齐全，缺任一项就不合并，避免误合。
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { modKey } from './state.js';

/** 归一化：全角转半角、小写、去掉装饰括号/游戏名前缀/空白与标点，只留可比对的字符。 */
export function normalizeModName(value, { gameTitles = [] } = {}) {
  let text = String(value ?? '').normalize('NFKC').toLowerCase();
  text = text.replace(/^\s*(?:【[^】]*】|\[[^\]]*\]|《[^》]*》)\s*/, '');
  for (const title of gameTitles) {
    const normalized = String(title ?? '').normalize('NFKC').toLowerCase().trim();
    if (normalized && text.startsWith(normalized)) {
      text = text.slice(normalized.length);
      break;
    }
  }
  return text.replace(/[\s\-_·・,，.。:：;；!！?？'’"“”()（）\[\]【】<>《》|]/g, '');
}

export function normalizeAuthor(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^(?:by|作者|上传者|by:)\s*[:：]?\s*/, '')
    .replace(/[\s\-_·・,，.。:：;；!！?？'’"“”()（）\[\]【】<>《》|]/g, '');
}

/** 匹配键：名称与作者都齐全才返回，否则返回 null（缺一项即不合并）。 */
export function modMatchKey({ game, title, author, gameTitles = [] }) {
  const normalizedTitle = normalizeModName(title, { gameTitles });
  const normalizedAuthor = normalizeAuthor(author);
  if (!normalizedTitle || !normalizedAuthor) return null;
  return `${game}|${normalizedTitle}|${normalizedAuthor}`;
}

/** 确定性合并 id：同一匹配组在任何一轮里都是同一个 id，便于复核与回退。 */
export const mergeIdFor = ({ game, normalizedTitle, normalizedAuthor }) =>
  `m-${crypto.createHash('sha256').update(`${game}|${normalizedTitle}|${normalizedAuthor}`).digest('hex').slice(0, 12)}`;

/** 读取已发布条目的 frontmatter 元数据，用于给旧 state 记录补字段（不改变 URL 与 hash）。 */
export async function readArticleMeta(file) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const end = text.indexOf('\n---', 3);
  const frontmatter = end >= 0 ? text.slice(3, end) : text;
  const meta = {};
  for (const key of ['title', 'modAuthor', 'deck', 'modVersion', 'sourceUpdatedAt', 'sourceUrl', 'descriptionSourceUrl', 'downloadLinks', 'descriptionParagraphs', 'screenshots', 'sources']) {
    const match = new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(frontmatter);
    if (!match) continue;
    try {
      meta[key] = JSON.parse(match[1]);
    } catch {
      // 非 JSON 标量的旧字段直接忽略，合并时按缺失处理。
    }
  }
  return meta;
}

/**
 * 为 state 记录建立可比对的元数据索引：优先用记录自身字段，缺失时读文章 frontmatter。
 * 旧记录只有 slug/sources/hash，靠这一步也能参与合并。
 */
export async function createRecordMeta(state, articlesDir) {
  const articleCache = new Map();
  const meta = new Map();
  for (const [key, record] of Object.entries(state.mods ?? {})) {
    let article = {};
    const incomplete = !record.title || !record.modAuthor || !record.downloadLinks || !record.sources;
    if (incomplete && record.slug) {
      if (!articleCache.has(record.slug)) {
        articleCache.set(record.slug, (await readArticleMeta(path.join(articlesDir, `${record.slug}.md`))) ?? {});
      }
      article = articleCache.get(record.slug);
    }
    meta.set(key, {
      title: record.title ?? article.title ?? '',
      modAuthor: record.modAuthor ?? article.modAuthor ?? '',
      deck: record.deck ?? article.deck ?? '',
      modVersion: record.modVersion ?? article.modVersion ?? '',
      sourceUpdatedAt: record.sourceUpdatedAt ?? article.sourceUpdatedAt ?? '',
      sourceUrl: record.sourceUrl ?? article.sourceUrl ?? '',
      descriptionSourceUrl: record.descriptionSourceUrl ?? article.descriptionSourceUrl ?? '',
      downloadLinks: record.downloadLinks ?? article.downloadLinks ?? [],
      descriptionParagraphs: record.descriptionParagraphs ?? article.descriptionParagraphs ?? [],
      screenshots: record.screenshots ?? article.screenshots ?? [],
      sources: record.sources ?? article.sources ?? [],
      cover: record.cover ?? '',
    });
  }
  return meta;
}

/**
 * 在 state.mods 里找可合并的既有条目：同游戏、归一化名称与作者都相同。
 * 缺名称或作者、被人工回退（mergeDisabled）的记录不参与匹配。
 */
export function findMergeTarget(state, recordMeta, { game, title, author, sourceId, gameTitles = [] }) {
  const ownKey = modKey({ game, sourceId });
  const matchKey = modMatchKey({ game, title, author, gameTitles });
  if (!matchKey) return null;
  const [, normalizedTitle, normalizedAuthor] = matchKey.split('|');
  for (const [key, record] of Object.entries(state.mods ?? {})) {
    if (key === ownKey) continue;
    if (record.mergeDisabled) continue;
    if (key.split('|')[0] !== game) continue;
    const meta = recordMeta.get(key);
    if (!meta) continue;
    if (
      normalizeModName(meta.title, { gameTitles }) === normalizedTitle
      && normalizeAuthor(meta.modAuthor) === normalizedAuthor
    ) {
      return { key, record, meta, normalizedTitle, normalizedAuthor };
    }
  }
  return null;
}

const normalizeUrl = (url) => String(url ?? '').trim().replace(/\/+$/, '');

/** 版本比较：数字段逐位比，缺版本视为更旧；无法解析时按字典序兜底。 */
export function compareVersions(a, b) {
  const left = String(a ?? '').trim();
  const right = String(b ?? '').trim();
  if (!left && !right) return 0;
  if (!left) return -1;
  if (!right) return 1;
  const partsA = left.split(/[.+-]/).map((part) => (/^\d+$/.test(part) ? Number(part) : part));
  const partsB = right.split(/[.+-]/).map((part) => (/^\d+$/.test(part) ? Number(part) : part));
  const length = Math.max(partsA.length, partsB.length);
  for (let index = 0; index < length; index += 1) {
    const pa = partsA[index];
    const pb = partsB[index];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;
    if (typeof pa === 'number' && typeof pb === 'number') {
      if (pa !== pb) return pa < pb ? -1 : 1;
    } else if (String(pa) !== String(pb)) {
      return String(pa) < String(pb) ? -1 : 1;
    }
  }
  return 0;
}

/**
 * 合并下载入口：同 URL 只留一条；同 URL 版本不同则旧版本让位给最新版本。
 * 返回去重后的列表、新增项与被替换的旧版本，供复核清单使用。
 */
export function mergeDownloadLinks(existing = [], incoming = []) {
  const byUrl = new Map();
  const order = [];
  const appended = [];
  const superseded = [];
  const existingUrls = new Set(existing.map((link) => normalizeUrl(link.url)));
  for (const link of [...existing, ...incoming]) {
    const url = normalizeUrl(link.url);
    if (!url) continue;
    if (!byUrl.has(url)) {
      byUrl.set(url, link);
      order.push(url);
      if (!existingUrls.has(url) && incoming.includes(link)) appended.push(link);
      continue;
    }
    const kept = byUrl.get(url);
    const comparison = compareVersions(link.version, kept.version);
    if (comparison > 0) {
      superseded.push({ dropped: kept, kept: link });
      byUrl.set(url, link);
    } else if (comparison === 0) {
      byUrl.set(url, {
        ...kept,
        ...Object.fromEntries(Object.entries(link).filter(([, value]) => value !== undefined && value !== '')),
      });
    } else {
      superseded.push({ dropped: link, kept });
    }
  }
  return { links: order.map((url) => byUrl.get(url)), appended, superseded };
}

/** 合并来源：同 URL 只留一条，旧来源在前，新来源追加在后。 */
export function mergeSources(existing = [], incoming) {
  const urls = new Set((existing ?? []).map((source) => normalizeUrl(source.url)));
  const duplicate = incoming && urls.has(normalizeUrl(incoming.url));
  if (duplicate) return { sources: existing ?? [], appended: [], duplicate: incoming };
  return { sources: [...(existing ?? []), incoming].filter(Boolean), appended: incoming ? [incoming] : [], duplicate: null };
}

/**
 * 把新来源并入既有条目：内容字段取新来源，缺失时保留旧内容；
 * sourceUrl/sourceName 保持主来源不变；sources 与 downloadLinks 合并去重。
 */
export function mergeExistingMod(previousKey, recordMeta, incoming, { sourceName, sourceUrl }) {
  const previous = recordMeta.get(previousKey);
  const sources = mergeSources(previous.sources, { name: sourceName, url: sourceUrl });
  const links = mergeDownloadLinks(previous.downloadLinks, incoming.downloadLinks);
  const hasIncomingDescription = Array.isArray(incoming.descriptionParagraphs) && incoming.descriptionParagraphs.length > 0;
  const mod = {
    ...incoming,
    title: incoming.title || previous.title,
    modAuthor: incoming.modAuthor || previous.modAuthor,
    deck: incoming.deck || previous.deck || incoming.title,
    modVersion: incoming.modVersion || previous.modVersion,
    sourceUpdatedAt: incoming.sourceUpdatedAt || previous.sourceUpdatedAt,
    descriptionParagraphs: hasIncomingDescription ? incoming.descriptionParagraphs : previous.descriptionParagraphs,
    descriptionSourceUrl: hasIncomingDescription
      ? incoming.descriptionSourceUrl || previous.descriptionSourceUrl
      : previous.descriptionSourceUrl,
    screenshots: incoming.screenshots?.length ? incoming.screenshots : previous.screenshots,
    // 新来源缺封面时保留旧封面，不落盘半成品。
    cover: incoming.cover || previous.cover,
    sources: sources.sources,
    downloadLinks: links.links,
    // URL 与首次发布身份保持主来源不变。
    sourceName: previous.sources[0]?.name ?? incoming.sourceName,
    sourceUrl: previous.sources[0]?.url ?? incoming.sourceUrl,
  };
  return { mod, sources, links };
}

/** 记录一次合并：state.merges[mergeId] 保留可识别的合并档案，供复核与回退。 */
export function recordMerge(state, event, { today } = {}) {
  state.merges ??= {};
  const existing = state.merges[event.mergeId];
  const members = [...(existing?.members ?? [{ key: event.primaryKey, name: event.primarySource?.name, url: event.primarySource?.url }])];
  const secondary = { key: event.secondaryKey, name: event.secondarySource?.name, url: event.secondarySource?.url };
  if (secondary.key && !members.some((member) => member.key === secondary.key)) members.push(secondary);
  state.merges[event.mergeId] = {
    ...(existing ?? {}),
    ...event,
    members,
    sources: event.sources,
    secondary: secondary.key ? secondary : existing?.secondary ?? null,
    updatedAt: today,
    createdAt: existing?.createdAt ?? today,
    disabled: existing?.disabled ?? false,
    revertedAt: existing?.revertedAt ?? null,
  };
  return state.merges[event.mergeId];
}

/**
 * 回退一次误匹配：主条目只保留主来源，标记 mergeDisabled 避免自动再合并，
 * 并把 hash 置空让下一轮原地刷新文章。state.merges 档案保留，便于审计。
 */
export function revertMerge(state, mergeId, today = new Date().toISOString().slice(0, 10)) {
  const merge = state.merges?.[mergeId];
  if (!merge || merge.disabled) return false;
  const primary = state.mods?.[merge.primaryKey];
  if (primary) {
    const primarySource = merge.members?.find((member) => member.key === merge.primaryKey)
      ?? merge.sources?.find((source) => source.url === primary.sources?.[0]?.url);
    primary.sources = primarySource ? [{ name: primarySource.name, url: primarySource.url }] : (primary.sources ?? []).slice(0, 1);
    primary.mergeId = null;
    primary.mergeDisabled = true;
    primary.hash = null;
  }
  merge.disabled = true;
  merge.revertedAt = today;
  return true;
}

/** 人工复核清单：列出被合并的组、匹配依据、追加/丢弃的来源与下载入口。 */
export function buildMergeReview(events, { generatedAt } = {}) {
  return {
    version: 1,
    generatedAt,
    groups: events.map((event) => ({
      mergeId: event.mergeId,
      status: event.status,
      game: event.game,
      title: event.title,
      modAuthor: event.modAuthor,
      matchedBy: 'game + normalized-title + normalized-author',
      normalizedTitle: event.normalizedTitle,
      normalizedAuthor: event.normalizedAuthor,
      primary: {
        key: event.primaryKey,
        slug: event.primarySlug,
        source: event.primarySource,
      },
      secondary: event.secondarySource,
      sources: event.sources,
      appendedSources: event.appendedSources,
      duplicateSources: event.duplicateSources ?? [],
      downloadLinks: {
        kept: event.keptLinks ?? 0,
        appended: event.appendedLinks ?? [],
        superseded: event.supersededLinks ?? [],
      },
      mergedAt: event.mergedAt,
    })),
  };
}

/** 读取既有复核清单，供多源轮次累计合并组。 */
export async function readMergeReview(file) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return { version: 1, generatedAt: parsed.generatedAt ?? '', groups: Array.isArray(parsed.groups) ? parsed.groups : [] };
  } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, generatedAt: '', groups: [] };
    throw error;
  }
}

/** 原子写复核清单；无合并组时不落盘，避免每轮产生空文件。 */
export async function writeMergeReview(review, options = {}) {
  const file = options.file;
  if (!file) return null;
  if (!review.groups.length) return null;
  const mkdir = options.mkdir ?? fs.mkdir;
  const writeFile = options.writeFile ?? fs.writeFile;
  const rename = options.rename ?? fs.rename;
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    await writeFile(temporary, `${JSON.stringify(review, null, 2)}\n`, 'utf8');
    await rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return file;
}
