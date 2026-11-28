// 采集主流程。分阶段、单条容错：任何一条失败都只是被跳过并记原因，不会拖垮整轮。
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { collectCandidates, collectTopCandidates, fetchDetail } from './source.js';
import { buildCandidateReport, loadWhitelist, publicationCandidates, reconcilePublicationPool, renderCandidateReport } from './selection.js';
import { isReleasedPcGame, resolve as resolveSteam } from './steam.js';
import { toChineseGenres } from './genres.js';
import { fetchImages } from './images.js';
import { writeBody } from './llm.js';
import { renderArticle, slugify, writeArticle } from './article.js';
import { hashGame, loadState, saveState } from './state.js';
import { lookupWikiName } from './wiki.js';
import { candidatesFromLlm, translateDescriptionParagraphs, translateFromService } from './translate.js';
import { absorbName, loadNameMap, saveNameMap } from './namemap.js';
import { hasRequirements } from './requirements.js';

const LANGUAGE_KINDS = ['interface', 'audio', 'subtitles'];

/** 语言按类别取主来源，不能用某类别的 Steam 值掩盖其他类别的缺失。 */
function mergeLanguages(steam, source) {
  const result = {};
  for (const kind of LANGUAGE_KINDS) {
    const values = steam?.[kind]?.length ? steam[kind] : source?.[kind] ?? [];
    result[kind] = [...new Set(values)];
    result[`${kind}Source`] = values.length ? steam?.[kind]?.length ? 'steam' : 'byrutgame' : undefined;
  }
  return result;
}

/** 本票新增硬必填项；Metacritic 明确可缺，不在此列表。 */
export function gameReviewReasons(game) {
  const reasons = [];
  if (!(game.steamRating > 0 && game.steamRating <= 100)) reasons.push('steam-rating');
  if (!Number.isInteger(game.steamReviewCount) || game.steamReviewCount <= 0) reasons.push('steam-review-count');
  for (const kind of LANGUAGE_KINDS) {
    if (!game.languages?.[kind]?.length) reasons.push(`language-${kind}`);
  }
  if (!hasRequirements(game.pcMinimum)) reasons.push('pc-minimum');
  if (!hasRequirements(game.pcRecommended)) reasons.push('pc-recommended');
  return reasons;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const today = () => new Date().toISOString().slice(0, 10);

/** 全量扫描：榜单优先、sourceId/appid 去重，详情失败保留条目并标记待审。 */
export async function prepareDailyCandidates(topEntries, listEntries, whitelist = [], options = {}) {
  const fetch = options.fetchDetail ?? fetchDetail;
  const bySource = new Map(listEntries.map((entry) => [entry.sourceId, entry]));
  const topIds = new Set(topEntries.map((entry) => entry.sourceId));
  for (const entry of topEntries) bySource.set(entry.sourceId, entry);
  const ordered = [...topEntries, ...[...bySource.values()].filter((entry) => !topIds.has(entry.sourceId))];
  const seenAppids = new Set();
  const entries = [];
  for (const entry of ordered) {
    if (entry.appid && seenAppids.has(String(entry.appid))) continue;
    if (entry.appid) seenAppids.add(String(entry.appid));
    let detail = null;
    let detailError = '';
    try {
      detail = await fetch(entry.url);
    } catch (error) {
      detailError = error.message;
    }
    entries.push({ ...entry, detail, detailError });
  }
  const report = buildCandidateReport(entries, whitelist, { today: options.today });
  for (const entry of [...report.candidates, ...report.excluded]) {
    let reviewReason = '';
    if (entry.detailError) {
      reviewReason = `detail-fetch-failed`;
      entry.reasonCodes.push(reviewReason);
      entry.reasons.push(`详情页抓取失败，待复核：${entry.detailError}`);
    } else if (!entry.releaseDate) {
      reviewReason = 'release-status-unknown';
      entry.reasonCodes.push(reviewReason);
      entry.reasons.push('未能确认正式发售日期，待复核');
    }
    if (!reviewReason) continue;
    entry.needsReview = true;
    if (entry.decision !== 'excluded') entry.decision = 'pending-review';
  }
  return { report, entries };
}

/** 采集进度主键：优先 Steam appid，缺失时退回源站 sourceId。 */
const gameKey = (game) => String(game.appid ?? game.sourceId);

/** 连续失败达到阈值即转入放弃清单，避免同一款游戏每轮都白试。 */
export const MAX_RETRIES = 3;

/** 记录一次解析失败；返回 true 表示已放弃该条目。 */
export function recordFailure(state, entry, reason) {
  const key = gameKey(entry);
  const attempt = (state.retry[key]?.count ?? 0) + 1;
  state.retry[key] = { count: attempt, title: entry.title, reason };
  if (attempt >= MAX_RETRIES) {
    state.abandoned[key] = { ...state.retry[key], abandonedAt: today() };
    delete state.retry[key];
    console.warn(`[retry] ${entry.title} 连续 ${MAX_RETRIES} 次失败，转入放弃清单`);
    return true;
  }
  return false;
}

/** 清空某条目的待重试计数（成功即销账）。 */
export function clearRetry(state, game) {
  delete state.retry[gameKey(game)];
}

const publicationReady = (game) => game?.descriptionStatus === 'ready' && !game.needsReview;

function resolutionFailureReason(game, fallback) {
  if (!game) return fallback;
  const reasons = [...(game.reviewReasons ?? [])];
  if (game.descriptionStatus !== 'ready') {
    reasons.push(`简介待审：${game.descriptionReviewReason || 'missing-description'}`);
  }
  return reasons.join(',') || fallback;
}

const normalizeKey = (text) =>
  (text ?? '').trim().toLowerCase().replace(/[\s:：\-–—]+/g, ' ');

/**
 * 源站常把中英文名拼在一起（`No Man's Sky 无人深空`）。标题只留中文，
 * 英文原名交给 subtitle；整名没有中文时原样返回，由调用方记日志。
 */
function pureChinese(name, nameEn) {
  const value = (name ?? '').trim();
  if (!value || !/[一-鿿]/.test(value)) return value;
  let out = value;
  const en = (nameEn ?? '').trim();
  if (en && out.toLowerCase().includes(en.toLowerCase())) {
    out = out.replace(new RegExp(en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
  }
  // 官方中文名里的重制版、资料片等后缀是标题的一部分，不做截断。
  out = out
    .replace(/[\s:：\-–—]*[（(]\s*[)）]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:：\-–—]+|[\s:：\-–—]+$/g, '')
    .trim();
  return out || value;
}

/**
 * 中文译名解析：Steam 官方名优先，其次站内词表，再次维基检索，
 * 最后才交给机器翻译。返回 { nameCn, source }，source 用于落库与词表回写。
 */
async function chineseName(game, confirmedMap) {
  const key = normalizeKey(game.nameEn);
  if (game.nameCn && game.nameCn !== game.nameEn) {
    return { nameCn: pureChinese(game.nameCn, game.nameEn), source: 'steam' };
  }
  if (confirmedMap[key]) return { nameCn: pureChinese(confirmedMap[key], game.nameEn), source: 'map' };

  const wiki = await lookupWikiName(game.nameEn);
  if (wiki) return { nameCn: wiki, source: 'wiki' };

  const candidates = await candidatesFromLlm(game.nameEn);
  if (candidates.length) return { nameCn: candidates[0], source: 'llm', candidates };

  const translated = await translateFromService(game.nameEn);
  if (translated) return { nameCn: translated, source: 'translator' };

  // 五层全失败：不能把英文名当主标题，也不能拿占位串冒充译名。
  // 记为待处理，交给人工或下一轮重试，本轮不发布这一条。
  console.warn(`[name] ${game.nameEn} 五层均未命中，本条暂不发布`);
  return null;
}

function isByrutgameUrl(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === 'byrutgame.org' || host.endsWith('.byrutgame.org');
  } catch {
    return false;
  }
}

export async function resolveGame(entry, confirmedMap, options = {}) {
  const resolve = options.resolveSteam ?? resolveSteam;
  const translateDescription = options.translateDescription ?? translateDescriptionParagraphs;
  const raw = await resolve(entry);
  if (!raw) return null;
  // 免费游玩不在 3A 范围，不占用重试额度（属于明确的排除而非失败）。
  if (raw.isFree) {
    console.log(`[steam] ${entry.title} 是免费游玩，不在 3A 范围，跳过`);
    return null;
  }
  if (!isReleasedPcGame(raw, options.currentDate ?? today())) {
    console.log(`[steam] ${entry.title} 不是已发售 PC 游戏，跳过`);
    return null;
  }

  const genres = await toChineseGenres(raw.genres);
  const resolved = await chineseName(raw, confirmedMap);
  if (!resolved) return null;
  const { nameCn, source: nameSource } = resolved;
  const detail = entry.detail ?? {};
  const developer = raw.developer || detail.developer || '';
  const publisher = raw.publisher || detail.publisher || '';
  const platforms = ['PC', ...(raw.platforms ?? []).filter((platform) => platform !== 'Windows')];
  const sourceUrl = detail.url || entry.url;
  let descriptionStatus = 'pending-review';
  let descriptionReviewReason = detail.descriptionError || 'missing-description';
  let descriptionParagraphs;
  if (!detail.descriptionError && Array.isArray(detail.descriptionParagraphs) && detail.descriptionParagraphs.length > 0) {
    if (!isByrutgameUrl(sourceUrl)) {
      descriptionReviewReason = 'invalid-description-source';
    } else {
      try {
        const translated = await translateDescription(detail.descriptionParagraphs);
        const paragraphs = translated?.paragraphs;
        if (!Array.isArray(paragraphs) || paragraphs.length !== detail.descriptionParagraphs.length) {
          throw Object.assign(new Error('翻译段落数量与原文不一致'), { code: 'paragraph-count-mismatch' });
        }
        if (paragraphs.some((paragraph) => typeof paragraph !== 'string')) {
          throw Object.assign(new Error('翻译结果包含非文本段落'), { code: 'translation-format' });
        }
        if (paragraphs.some((paragraph) => !paragraph.trim())) {
          throw Object.assign(new Error('翻译结果包含空段落'), { code: 'translation-empty-paragraph' });
        }
        descriptionParagraphs = paragraphs;
        descriptionStatus = 'ready';
        descriptionReviewReason = '';
      } catch (error) {
        descriptionReviewReason = error.code || 'translation-failed';
      }
    }
  }
  const game = {
    ...entry,
    ...raw,
    nameCn,
    nameSource,
    criticRating: Number.isInteger(raw.criticRating) && raw.criticRating > 0 && raw.criticRating <= 100
      ? raw.criticRating
      : null,
    genres,
    platforms,
    developer,
    developerSource: raw.developer ? 'steam' : detail.developer ? 'byrutgame' : undefined,
    publisher,
    publisherSource: raw.publisher ? 'steam' : detail.publisher ? 'byrutgame' : undefined,
    languages: mergeLanguages(raw.languages, detail.languages),
    pcMinimum: hasRequirements(raw.pcMinimum) ? raw.pcMinimum : detail.pcMinimum,
    pcRecommended: hasRequirements(raw.pcRecommended) ? raw.pcRecommended : detail.pcRecommended,
    url: sourceUrl,
    sourceUrl,
    sourceVersion: detail.sourceVersion,
    sourceUpdatedAt: detail.sourceUpdatedAt,
    descriptionStatus,
    descriptionReviewReason,
    descriptionParagraphs,
    descriptionSourceUrl: descriptionStatus === 'ready' ? sourceUrl : undefined,
    tags: [...genres.slice(0, 3), '游戏库'],
    deckLine:
      `${raw.developer || '原开发团队'} 开发、${raw.publisher || '发行方'} 发行` +
      `${raw.releaseText ? `，${raw.releaseText} 发售` : ''}的${genres[0] || '动作'}作品。`,
    coverAlt: `${nameCn}（${raw.nameEn}）官方封面图`,
  };
  game.reviewReasons = gameReviewReasons(game);
  game.needsReview = game.reviewReasons.length > 0;
  return game;
}

/** 只解析已有正式确认依据的候选；顺序直接继承报告的稳定优先级。 */
async function seedPool(candidates, confirmedMap, state) {
  const ranked = candidates
    .filter((entry) => (entry.year || 0) >= config.minYear)
    .slice(0, config.seedPoolSize);

  const resolved = [];
  for (const entry of ranked) {
    // Steam 对请求频率敏感，串行加节流比并发碰运气稳。
    const game = await resolveGame(entry, confirmedMap);
    if (publicationReady(game)) {
      resolved.push(game);
    } else {
      recordFailure(state, game ?? entry, resolutionFailureReason(game, 'Steam 解析失败'));
    }
    await sleep(350);
  }

  return resolved;
}

async function uniqueSlug(base, taken) {
  const root = `game-${slugify(base, base)}`.replace(/^-+|-+$/g, '') || 'entry';
  let slug = root;
  let n = 2;
  while (taken.has(slug)) slug = `${root}-${n++}`;
  taken.add(slug);
  return slug;
}

export async function publish(game, state, taken, dryRun, nameTable, options = {}) {
  if (!publicationReady(game)) {
    const reason = resolutionFailureReason(game, 'missing-description');
    recordFailure(state, game, reason);
    console.warn(`[publish] ${game.nameCn} 资料待审，本轮不发布：${reason}`);
    return false;
  }
  const slug = await uniqueSlug(game.nameEn || game.title, taken);
  console.log(`[publish] ${game.nameCn} -> /games/${slug}`);

  // 译名一经使用即按来源落表：可信来源进 confirmed，机翻进 pending。
  if (!dryRun && absorbName(nameTable, game.nameEn, game.nameCn, game.nameSource)) {
    console.log(`[namemap] 已收录 ${game.nameEn} <- ${game.nameCn}（${game.nameSource}）`);
  }

  // 图片先于正文与文章写入；六图不全时只记待审，绝不覆盖旧文章。
  let images;
  try {
    images = dryRun
      ? ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'].map((role) => ({
          role, url: '', source: 'byrutgame', file: path.join(config.paths.assets, slug, `${role}.webp`),
        }))
      : await (options.fetchImages ?? fetchImages)(game, slug);
  } catch (error) {
    recordFailure(state, game, `图片采集失败：${error.message}`);
    console.warn(`[publish] ${game.nameCn} 六图未齐，进入待审：${error.message}`);
    return false;
  }

  const body = dryRun ? '（dry-run，不写正文）' : await writeBody(game);
  const markdown = renderArticle({ game, images, body, slug });

  if (dryRun) {
    console.log(markdown.split('\n').slice(0, 22).join('\n'));
    return true;
  }

  const file = await writeArticle(slug, markdown);
  // appid 为主键：同一款游戏只占一条；资料变化时原地更新，发布日期不变。
  const key = String(game.appid ?? game.sourceId);
  state.games[key] = {
    slug,
    hash: hashGame(game),
    postedAt: state.games[key]?.postedAt ?? today(),
    updatedAt: today(),
    file,
    sourceId: game.sourceId ?? null,
  };
  clearRetry(state, game);
  state.aliases[game.sourceId] = key;
  return true;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const nameTable = await loadNameMap();
  const whitelist = await loadWhitelist();

  let topEntries = [];
  try {
    topEntries = await collectTopCandidates();
  } catch (error) {
    console.warn(`[source] TOP 250 抓取失败：${error.message}`);
  }
  const listEntries = await collectCandidates();
  console.log(`[source] TOP ${topEntries.length} 条，列表 ${listEntries.length} 条`);

  const { report, entries } = await prepareDailyCandidates(topEntries, listEntries, whitelist);
  console.log(`[report]\n${renderCandidateReport(report)}`);

  // 报告里的候选不会直接发布；只有带正式确认依据且详情完整的条目才进入解析池。
  const eligible = publicationCandidates(report, Number.MAX_SAFE_INTEGER).map((candidate) => ({
    ...entries.find((entry) => entry.sourceId === candidate.sourceId),
    ...candidate,
  }));
  const state = await loadState();

  // 待重试的条目优先补采，避免因一次网络抖动永久漏掉一款游戏。
  const retryEntries = Object.entries(state.retry)
    .map(([key, record]) => {
      const matched = eligible.find((entry) => entry.sourceId === key || String(entry.appid) === key);
      return matched ? { ...matched, appid: matched.appid || key } : null;
    })
    .filter(Boolean);
  if (retryEntries.length) {
    console.log(`[retry] 待补采 ${retryEntries.length} 条`);
    for (const entry of retryEntries) {
      const game = await resolveGame(entry, nameTable.confirmed);
      if (publicationReady(game)) {
        // 解析成功不等于发布成功；简介或六图失败时保留重试次数，发布成功后由 publish 销账。
        if (!state.pool.some((item) => gameKey(item) === gameKey(game))) state.pool.push(game);
      } else {
        recordFailure(state, game ?? entry, resolutionFailureReason(game, 'Steam 解析仍未成功'));
      }
      await sleep(350);
    }
  }

  // 旧评分池可能含未经确认的条目；每轮按当前白名单收敛，并同步正式确认依据。
  state.pool = reconcilePublicationPool(state.pool, eligible);
  if (state.seeded) {
    const known = new Set(state.pool.map((entry) => entry.sourceId));
    const knownAppids = new Set(state.pool.map((entry) => String(entry.appid)).filter(Boolean));
    const fresh = eligible
      .filter((entry) => !known.has(entry.sourceId) && !knownAppids.has(String(entry.appid)))
      .filter((entry) => (entry.year || 0) >= config.minYear)
      .slice(0, config.scorePoolSize);
    for (const entry of fresh) {
      const game = await resolveGame(entry, nameTable.confirmed);
      if (publicationReady(game)) {
        state.pool.push(game);
      } else {
        recordFailure(state, game ?? entry, resolutionFailureReason(game, 'Steam 解析失败'));
      }
      await sleep(350);
    }
    if (state.pool.length > config.maxPool) state.pool = state.pool.slice(0, config.maxPool);
    console.log(`[pool] 增量后 ${state.pool.length} 款`);
  } else {
    state.pool = await seedPool(eligible, nameTable.confirmed, state);
    state.seeded = true;
    console.log(`[pool] 已确认种子池 ${state.pool.length} 款`);
  }

  const order = new Map(eligible.map((entry, index) => [entry.sourceId, index]));
  state.pool.sort((a, b) => (order.get(a.sourceId) ?? Number.MAX_SAFE_INTEGER)
    - (order.get(b.sourceId) ?? Number.MAX_SAFE_INTEGER));
  const published = new Set(Object.keys(state.games));
  const queue = state.pool.filter((game) => !published.has(gameKey(game)));
  const todo = queue.slice(0, config.perRunLimit);

  console.log(`[run] 待发布 ${todo.length} 篇${dryRun ? '（dry-run）' : ''}`);
  // 幂等：已存在的文件名和已发布的 slug 都算占用，重复运行不会再造一条。
  const files = await fs.readdir(config.paths.articles).catch(() => []);
  const taken = new Set(
    files
      .filter((name) => name.endsWith('.md'))
      .map((name) => name.slice(0, -3))
      .concat(Object.values(state.games).map((record) => record.slug)),
  );
  for (const game of todo) {
    try {
      await publish(game, state, taken, dryRun, nameTable);
    } catch (error) {
      console.error(`[run] ${game.nameCn} 失败：${error.message}`);
    }
  }

  if (!dryRun) {
    await saveNameMap(nameTable);
    await saveState(state);
  }
  console.log('[run] 完成');
}

// 直接运行时才启动采集；被测试导入时不触发。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
