// 攻略进度落在仓库内的 state.json：可读、可手工修、与文章同库。去重靠 sourceUrl + 已发布系列判定。
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

export const STATE_VERSION = 1;

export const emptyState = () => ({ version: STATE_VERSION, series: {} });

/** URL 归一化：去协议/去 host 大小写/去尾斜杠/去跟踪参数。同一篇文章在不同渠道带不同 query 也应算同一条。 */
export function normalizeUrl(raw) {
  if (typeof raw !== 'string') return '';
  let value = raw.trim();
  try {
    const url = new URL(value);
    url.hash = '';
    url.protocol = 'https:';
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|from$|spm$|share_)/i.test(key)) url.searchParams.delete(key);
    }
    value = url.toString();
  } catch {
    // 不是合法 URL 时退化为「小写 + 去空白」的稳定字符串，仍然可比较。
    value = value.toLowerCase().replace(/\s+/g, '');
  }
  return value.replace(/\/+$/, '').toLowerCase();
}

export async function loadState(file = config.paths.stateFile) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return { ...emptyState(), ...parsed, series: parsed.series ?? {} };
  } catch {
    return emptyState();
  }
}

export async function saveState(state, file = config.paths.stateFile) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

/** 已占用文件名：目录里真实存在的 .md 去掉扩展名。03 落盘后重复运行靠它兜底。 */
export async function occupiedSlugs(dir = config.paths.articles) {
  const files = await fs.readdir(dir).catch(() => []);
  return new Set(files.filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3)));
}

/**
 * 一个系列在仓库里可能占用的文件名：第 1 页 <series>，续页 <series>-<n>（n≥1）。
 * 只用于 state 记录驱动的精确枚举；目录扫描走 hasContinuationSlug，不设页数上限。
 */
export function seriesSlugs(series, pages = 0) {
  const base = String(series);
  const slugs = new Set([base, `${base}-1`]); // `${base}-1` 是 <series>-p<n> 的历史残留
  if (Number.isInteger(pages) && pages > 1) {
    for (let page = 2; page <= pages; page += 1) slugs.add(`${base}-${page}`);
  }
  return slugs;
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** taken 里是否存在该系列的续页文件（`<series>-<n>.md`，n ≥ 2，也认历史的 `-1`）。 */
export function hasContinuationSlug(taken = new Set(), series) {
  const pattern = new RegExp(`^${escapeRegExp(String(series))}-(\\d+)$`);
  for (const slug of taken) {
    const match = pattern.exec(String(slug));
    if (match && Number.parseInt(match[1], 10) >= 1) return true;
  }
  return false;
}

/**
 * 幂等去重：归一化 sourceUrl 命中、或已发布系列命中、或该系列的任一 slug 已被占用，任一成立都算重复。
 * 只有真正发布过（publishedAt 或页数 > 0）的记录才拦截；跳过记录保留原因供排查，
 * 同时允许种子修好后下一轮重试，避免一次失败把整个选品池永久锁死。
 * 返回 true 表示应当跳过发布。旧记录缺字段不报错（pages/fetchedAt 等为可选）。
 */
export function isDuplicate({ series, sourceUrl }, state, taken = new Set()) {
  // 记录里的 pages 可能是数字（旧）或 [{page,...}]（新）；两种都要能枚举出已发布的续页 slug。
  const record = state.series?.[series];
  const count = Array.isArray(record?.pages)
    ? record.pages.length
    : Number.isInteger(record?.pages) ? record.pages : 0;
  if (record && (Boolean(record.publishedAt) || count > 0)) return true;
  for (const slug of seriesSlugs(series, count)) {
    if (taken.has(slug)) return true;
  }
  // 目录里存在未记录的续页文件（半落盘状态）同样算重复，且不设页数上限。
  if (hasContinuationSlug(taken, series)) return true;
  const key = normalizeUrl(sourceUrl);
  if (!key) return false;
  return Object.values(state.series).some((record) => normalizeUrl(record.sourceUrl) === key);
}

/**
 * 首次发布写入记录；重复发布不覆盖已有 publishedAt。forced 由调用方传入并预留在记录里。
 * fetchedAt / authorization / pageRecords 是 ADR-0003 的追溯要求与 03 的分页溯源信息
 * （pageRecords = [{page, sourceUrl, splitMode}]）；旧记录缺字段时不报错，也不在这条路径上补造数据。
 * `pages` 兼容两种形态：数字页数（旧）与数组（新）。
 */
export function markPublished(state, {
  series,
  sourceUrl = '',
  contentHash = '',
  pages = 0,
  forced = false,
  publishedAt,
  fetchedAt,
  authorization,
  pageRecords,
}) {
  const existing = state.series[series] ?? {};
  state.series[series] = {
    sourceUrl: existing.sourceUrl ?? normalizeUrl(sourceUrl),
    contentHash: existing.contentHash ?? contentHash,
    // 兼容两种形态：数字页数（旧记录）与 [{page,sourceUrl,splitMode}]（新记录）。
    // 新记录优先；否则保留旧值（数字或数组），都没有才写本次的页数。
    pages: Array.isArray(pageRecords) && pageRecords.length
      ? pageRecords
      : existing.pages ?? pages,
    publishedAt: existing.publishedAt ?? publishedAt,
    forced: existing.forced ?? forced,
    fetchedAt: existing.fetchedAt ?? fetchedAt ?? null,
    authorization: existing.authorization ?? authorization ?? null,
    skippedReason: null,
  };
  return state.series[series];
}

/** 跳过某个系列并记原因，便于排查；是否允许重试由 isDuplicate 判定。 */
export function markSkipped(state, series, reason, { sourceUrl = '' } = {}) {
  const existing = state.series[series] ?? {};
  const keptPages = Array.isArray(existing.pages)
    ? existing.pages
    : (Number.isInteger(existing.pages) ? existing.pages : 0);
  state.series[series] = {
    sourceUrl: existing.sourceUrl ?? normalizeUrl(sourceUrl),
    contentHash: existing.contentHash ?? '',
    pages: keptPages,
    publishedAt: existing.publishedAt ?? null,
    forced: existing.forced ?? false,
    fetchedAt: existing.fetchedAt ?? null,
    authorization: existing.authorization ?? null,
    skippedReason: reason,
  };
  return state.series[series];
}
