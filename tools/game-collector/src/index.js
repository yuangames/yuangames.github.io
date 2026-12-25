// 采集主流程。分阶段、单条容错：任何一条失败都只是被跳过并记原因，不会拖垮整轮。
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { config, repoRoot } from './config.js';
import { collectCandidates, collectTopCandidates, fetchDetail } from './source.js';
import { buildCandidateReport, loadWhitelist, renderCandidateReport } from './selection.js';
import { isReleasedPcGame, resolve as resolveSteam } from './steam.js';
import { toChineseGenres } from './genres.js';
import { fetchImages } from './images.js';
import { renderArticle, slugify, writeArticle } from './article.js';
import { hashGame, loadState, saveState } from './state.js';
import { lookupWikiName } from './wiki.js';
import { translateDescriptionParagraphs, translateFromService, translatorAvailable } from './translate.js';
import { absorbName, loadNameMap, saveNameMap } from './namemap.js';
import { findByName as findMappingByName, isTrustedSource, loadComingSoon, loadGameList } from './game-list.js';
import { writeGameIndex } from './game-index.js';
import { updateMapping } from './mapping.js';
import { gameReviewReasons, isHorrorGenre, publicationReady, requiredGameReasons } from './quality.js';
export { gameReviewReasons } from './quality.js';
import { hasRequirements } from './requirements.js';

const LANGUAGE_KINDS = ['interface', 'audio', 'subtitles'];

/** 语言按类别取主来源；Steam 明确返回空数组时表示该类别无支持，不得被来源站覆盖。 */
function mergeLanguages(steam, source) {
  const result = {};
  for (const kind of LANGUAGE_KINDS) {
    const steamValues = Array.isArray(steam?.[kind]) ? steam[kind] : undefined;
    const sourceValues = Array.isArray(source?.[kind]) ? source[kind] : undefined;
    const values = steamValues ?? sourceValues ?? [];
    result[kind] = [...new Set(values)];
    result[`${kind}Source`] = steamValues ? 'steam' : sourceValues ? 'byrutgame' : undefined;
  }
  return result;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// 站点面向中文读者：收录日期按北京时间切日，凌晨采集不记成前一天。
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * 榜单与列表合并：榜单优先、sourceId/appid 去重。
 * 生产路径不再预先抓全部详情（全量列表页可能上千页），详情只在 runDaily 处理候选时按需抓取；
 * 测试或一次性脚本显式传 fetchDetail 时，仍按旧行为逐条补详情并标记待审。
 */
export async function prepareDailyCandidates(topEntries, listEntries, whitelist = [], options = {}) {
  const fetch = options.fetchDetail;
  // 观察名单用于未发售预排：生产路径不抓详情，只能靠 appid 与标题命中。
  const watchEntries = options.watchEntries ?? [];
  const bySource = new Map(listEntries.map((entry) => [entry.sourceId, entry]));
  const topIds = new Set(topEntries.map((entry) => entry.sourceId));
  for (const entry of topEntries) bySource.set(entry.sourceId, { ...bySource.get(entry.sourceId), ...entry });
  const ordered = [...topEntries.map((entry) => bySource.get(entry.sourceId)), ...[...bySource.values()].filter((entry) => !topIds.has(entry.sourceId))];
  const seenAppids = new Set();
  const entries = [];
  for (const entry of ordered) {
    if (entry.appid && seenAppids.has(String(entry.appid))) continue;
    if (entry.appid) seenAppids.add(String(entry.appid));
    let detail = null;
    let detailError = '';
    if (fetch) {
      try {
        detail = await fetch(entry.url);
      } catch (error) {
        detailError = error.message;
      }
    }
    entries.push({ ...entry, detail, detailError });
  }
  const report = buildCandidateReport(entries, whitelist, { today: options.today, watchEntries });
  if (fetch) {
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
  }
  return { report, entries };
}

/** 采集进度主键：优先 Steam appid，缺失时退回源站 sourceId。 */
const gameKey = (game) => String(game.appid ?? game.sourceId);

// 译文缓存上限：按插入顺序淘汰最旧条目，避免 state.json 无限膨胀。
export const MAX_TRANSLATION_CACHE = 1000;

export function pruneTranslations(state) {
  state.translations ??= {};
  const keys = Object.keys(state.translations);
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_TRANSLATION_CACHE))) {
    delete state.translations[key];
  }
}

/** 连续失败达到阈值即转入放弃清单，避免同一款游戏每轮都白试。 */
export const MAX_RETRIES = 3;

/**
 * 暂时性失败连续多少轮后退出优先队列。
 * 主机独占、无 Steam 身份这类结构性不可发布的条目会被永久判为暂时性失败，
 * 若不设退场上限，它们会一直排在队首白耗新增额度。与 MAX_RETRIES 对齐取 3 轮。
 */
export const MAX_TRANSIENT_ROUNDS = 3;

/**
 * 暂时性失败：换一轮或外部依赖恢复后可能自愈，不累计弃用次数。
 * 覆盖简介翻译失败、Steam 评分暂为 0、源站临时缺字段与网络类错误。
 */
export const TRANSIENT_FAILURE_PATTERN =
  /translation-unavailable|translation-request-failed|translation-quota-exhausted|name-cn|language-(?:interface|subtitles|audio)|steam-rating|steam-review-count|pc-(?:minimum|recommended)|source-(?:version|updated-at|url)|Steam 解析失败|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|fetch failed|HTTP (?:429|5\d\d)/;

export const isTransientFailure = (reason = '') => TRANSIENT_FAILURE_PATTERN.test(String(reason));

/** 记录一次解析失败；返回 true 表示已放弃该条目。暂时性失败只登记原因，不计入弃用。 */
export function recordFailure(state, entry, reason) {
  state.retry ??= {};
  state.abandoned ??= {};
  state.aliases ??= {};
  const key = gameKey(entry);
  if (entry.sourceId) state.aliases[entry.sourceId] = key;
  if (isTransientFailure(reason)) {
    // transient 轮次单独累计：达到上限后由 runDaily 把条目移入积压区，不再参与优先解析。
    const rounds = (state.retry[key]?.transientRounds ?? 0) + 1;
    state.retry[key] = {
      count: state.retry[key]?.count ?? 0,
      title: entry.title ?? entry.nameCn ?? key,
      reason,
      transient: true,
      transientRounds: rounds,
    };
    return false;
  }
  const attempt = (state.retry[key]?.count ?? 0) + 1;
  state.retry[key] = { count: attempt, title: entry.title ?? entry.nameCn ?? key, reason };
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

function resolutionFailureReason(game, fallback) {
  if (!game) return fallback;
  const reasons = [...new Set([...(game.reviewReasons ?? []), ...requiredGameReasons(game)])];
  if (game.descriptionStatus !== 'ready') {
    reasons.push(`简介待审：${game.descriptionReviewReason || 'missing-description'}`);
  }
  return reasons.join(',') || fallback;
}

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

/** 映射内同一英文名命中多条不同译名时视为歧义，不替调用方选。 */
export function pickMappingName(mapping, nameEn) {
  if (!mapping?.games?.length || !nameEn) return undefined;
  const usable = findMappingByName(mapping.games, nameEn)
    .filter((entry) => entry.delisted !== true && entry.nameCn && entry.nameCn !== nameEn);
  if (!usable.length) return undefined;
  const pick = (entries) => {
    const names = new Set(entries.map((entry) => entry.nameCn));
    return names.size === 1 ? entries[0] : undefined;
  };
  return {
    trusted: pick(usable.filter((entry) => isTrustedSource(entry.nameCnSource))),
    untrusted: pick(usable.filter((entry) => !isTrustedSource(entry.nameCnSource))),
  };
}

/**
 * 中文译名解析：Steam 官方名 → 映射可信名 → 已有条目 → 旧词表 → 映射待核对名
 * → 维基 → 机器翻译。source 用于落库与待核对区回写。
 */
export async function chineseName(game, existingNameCn, mapping, deps = {}) {
  if (game.nameCn && game.nameCn !== game.nameEn) {
    return { nameCn: pureChinese(game.nameCn, game.nameEn), source: 'steam' };
  }
  const mapped = pickMappingName(mapping, game.nameEn);
  if (mapped?.trusted) {
    if (existingNameCn && existingNameCn !== game.nameEn && existingNameCn !== mapped.trusted.nameCn) {
      console.warn(`[name] 映射与已有条目名冲突：${game.nameEn} -> ${mapped.trusted.nameCn} / ${existingNameCn}，按映射优先`);
    }
    return { nameCn: pureChinese(mapped.trusted.nameCn, game.nameEn), source: mapped.trusted.nameCnSource };
  }
  if (existingNameCn && existingNameCn !== game.nameEn && /[一-鿿]/.test(existingNameCn)) {
    return { nameCn: pureChinese(existingNameCn, game.nameEn), source: 'existing-article' };
  }
  if (mapped?.untrusted) {
    return { nameCn: pureChinese(mapped.untrusted.nameCn, game.nameEn), source: mapped.untrusted.nameCnSource };
  }

  const wiki = await (deps.lookupWiki ?? lookupWikiName)(game.nameEn);
  if (wiki) return { nameCn: wiki, source: 'wiki' };

  let translated;
  try {
    translated = await (deps.translateName ?? translateFromService)(game.nameEn);
  } catch (error) {
    // 译名接口故障不应阻断发布：继续走原名兜底。
    console.warn(`[name] ${game.nameEn} 译名接口失败：${error.message}`);
  }
  if (translated) return { nameCn: translated, source: 'translator' };

  // 所有译名来源都失败时用原名兜底，避免因为缺中文名整条不发布。
  const fallback = (game.nameEn || game.title || '').trim();
  if (!fallback) {
    console.warn(`[name] 条目缺少可用名称，本条暂不发布`);
    return null;
  }
  console.warn(`[name] ${game.nameEn} 所有译名来源均未命中，使用原名兜底`);
  return { nameCn: fallback, source: 'fallback' };
}

function isByrutgameUrl(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === 'byrutgame.org' || host.endsWith('.byrutgame.org');
  } catch {
    return false;
  }
}

export async function resolveGame(entry, options = {}) {
  const resolve = options.resolveSteam ?? resolveSteam;
  const translateDescription = options.translateDescription ?? translateDescriptionParagraphs;
  const raw = await resolve(entry);
  if (!raw) return null;
  // 候选范围只要求正式发售的 PC 游戏；免费不作为额外排除条件。
  if (!isReleasedPcGame(raw, options.currentDate ?? today())) {
    console.log(`[steam] ${entry.title} 不是已发售 PC 游戏，跳过`);
    entry.skipped = 'unreleased';
    return null;
  }

  const detail = entry.detail ?? {};
  const genres = await toChineseGenres(raw.genres);
  // 恐怖类型不收录：中英文标签都识别，标记后跳过，不计入失败重试。
  if (isHorrorGenre(genres)) {
    console.log(`[skip] ${entry.title} 属于恐怖类型，按规则跳过`);
    entry.skipped = 'horror-genre';
    return null;
  }
  // 抢先体验与非官方移植同样不收录；来源站详情与 Steam 类型任一处命中即跳过。
  if (detail.earlyAccess || genres.some((genre) => /抢先体验|early access/i.test(String(genre ?? '')))) {
    console.log(`[skip] ${entry.title} 属于抢先体验，按规则跳过`);
    entry.skipped = 'early-access';
    return null;
  }
  if (detail.unofficialPort) {
    console.log(`[skip] ${entry.title} 属于非官方移植，按规则跳过`);
    entry.skipped = 'unofficial-port';
    return null;
  }
  const resolved = await chineseName(raw, options.existingNameCn, options.mapping, options.nameDeps);
  if (!resolved) return null;
  const { nameCn, source: nameSource } = resolved;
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
        const sourceParagraphs = detail.descriptionParagraphs;
        const cacheKey = hashGame(sourceParagraphs);
        const cached = options.translations?.[cacheKey];
        let paragraphs;
        if (Array.isArray(cached) && cached.length === sourceParagraphs.length) {
          // 同一段来源简介已翻译过，免费接口额度不再重复消耗。
          paragraphs = cached;
        } else {
          const translated = await translateDescription(sourceParagraphs);
          paragraphs = translated?.paragraphs;
          if (Array.isArray(paragraphs) && paragraphs.length === sourceParagraphs.length && options.translations) {
            options.translations[cacheKey] = paragraphs;
          }
        }
        if (!Array.isArray(paragraphs) || paragraphs.length !== sourceParagraphs.length) {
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
        // 简介是可选内容：翻译接口故障只记录原因，文章省略简介照常发布。
        console.warn(`[translate] ${entry.title} 简介翻译失败：${error.code || 'translation-failed'} ${error.message}`);
        descriptionReviewReason = error.code || 'translation-failed';
      }
    }
  }
  const game = {
    ...entry,
    ...raw,
    nameCn,
    nameSource,
    // 没有确认依据时把 3A 元数据明确为 false，不省略；页面分类由站点统一显示为 PC。
    isConfirmed3A: entry.isConfirmed3A === true,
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
  const key = String(game.appid ?? game.sourceId);
  const previous = state.games[key];
  const slug = previous?.slug ?? options.slug ?? await uniqueSlug(game.nameEn || game.title, taken);
  console.log(`[publish] ${game.nameCn} -> /games/${slug}${previous ? '（更新）' : ''}`);

  // Names enter the map only after the article and gallery transaction succeeds.

  // 图片先准备但延迟提交；六图不全时只记待审，绝不覆盖旧文章。
  let imagePublication;
  let images;
  try {
    if (dryRun) {
      images = ['cover', 'shot-1', 'shot-2', 'shot-3', 'shot-4', 'logo'].map((role) => ({
        role, url: '', source: 'byrutgame', file: path.join(config.paths.assets, slug, `${role}.webp`),
      }));
    } else {
      const prepared = await (options.fetchImages ?? fetchImages)(game, slug, { deferCommit: true });
      // 兼容既有测试边界直接返回图片数组；正式实现返回可提交、可回滚的发布句柄。
      imagePublication = Array.isArray(prepared) ? null : prepared;
      images = imagePublication?.images ?? prepared;
    }
  } catch (error) {
    recordFailure(state, game, `图片采集失败：${error.message}`);
    console.warn(`[publish] ${game.nameCn} 六图未齐，进入待审：${error.message}`);
    return false;
  }

  let markdown;
  try {
    // Game pages render only the validated .game_desc translation, never generic body copy.
    const body = '';
    markdown = renderArticle({
      game: {
        ...game,
        publishedAt: previous?.postedAt ?? options.postedAt,
        contentUpdatedAt: (options.today ?? today)(),
      },
      images, slug,
      date: (options.today ?? today)(),
    });
  } catch (error) {
    await imagePublication?.rollback();
    throw error;
  }

  if (dryRun) {
    console.log(markdown.split('\n').slice(0, 22).join('\n'));
    return true;
  }

  try {
    await imagePublication?.commit();
  } catch (error) {
    recordFailure(state, game, `图片提交失败：${error.message}`);
    console.warn(`[publish] ${game.nameCn} 图片提交失败：${error.message}`);
    return false;
  }

  let file;
  const articleFile = options.articleFile ?? path.join(config.paths.articles, `${slug}.md`);
  const cleanupTargets = options.removeAfterWrite ?? [];
  let previousArticle = null;
  if (cleanupTargets.length) {
    try { previousArticle = await fs.readFile(articleFile, 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  try {
    file = await (options.writeArticle ?? writeArticle)(slug, markdown);
  } catch (error) {
    try {
      await imagePublication?.rollback();
    } catch (restoreError) {
      throw new Error(`文章写入失败且图片回滚失败：${error.message}`, { cause: restoreError });
    }
    throw error;
  }
  const rename = options.rename ?? fs.rename;
  const cleanupBackups = [];
  try {
    for (const target of cleanupTargets) {
      if (path.resolve(target) === path.resolve(articleFile)) throw new Error('回填清理不得删除 canonical 文章');
      try { await fs.access(target); }
      catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      const backup = `${target}.${process.pid}.${randomUUID()}.backup`;
      await rename(target, backup);
      cleanupBackups.push({ target, backup });
    }
  } catch (error) {
    const rollbackErrors = [error];
    for (const { target, backup } of cleanupBackups.reverse()) {
      try { await rename(backup, target); }
      catch (restoreError) { rollbackErrors.push(restoreError); }
    }
    try {
      if (previousArticle !== null) await (options.writeArticle ?? writeArticle)(slug, previousArticle);
      else await fs.rm(file, { force: true });
    } catch (restoreError) {
      rollbackErrors.push(restoreError);
    }
    try { await imagePublication?.rollback(); }
    catch (restoreError) { rollbackErrors.push(restoreError); }
    if (rollbackErrors.length > 1) throw new AggregateError(rollbackErrors, '重复条目清理与回滚失败');
    throw error;
  }
  await imagePublication?.finish();
  for (const { backup } of cleanupBackups) {
    await fs.rm(backup, { recursive: true, force: true }).catch((error) => {
      console.warn(`[publish] 重复条目备份清理失败，保留 ${backup}：${error.message}`);
    });
  }
  if (absorbName(nameTable, game.nameEn, game.nameCn, game.nameSource)) {
    console.log(`[namemap] 已收录 ${game.nameEn} <- ${game.nameCn}（${game.nameSource}）`);
  }
  // appid 为主键：同一款游戏只占一条；资料变化时原地更新，发布日期不变。
  // 存在仓库内时写相对路径（state 是公开仓库的一部分）；测试等仓外路径保持原样。
  const relativeFile = path.isAbsolute(file) ? path.relative(repoRoot, file) : file;
  const portableFile =
    relativeFile && !path.isAbsolute(relativeFile) && !relativeFile.startsWith('..')
      ? relativeFile.replace(/\\/g, '/')
      : file;
  state.games[key] = {
    slug,
    hash: hashGame(game),
    postedAt: previous?.postedAt ?? options.postedAt ?? (options.today ?? today)(),
    updatedAt: (options.today ?? today)(),
    file: portableFile,
    sourceId: game.sourceId ?? null,
  };
  clearRetry(state, game);
  state.aliases ??= {};
  if (game.sourceId) state.aliases[game.sourceId] = key;
  return true;
}

const artifactsComplete = async (record, options = {}) => {
  if (!record?.slug) return false;
  // state 可能来自其它 runner 或工作树；产物位置只按当前配置与稳定 slug 解析。
  const article = path.join(options.articlesDir ?? config.paths.articles, `${record.slug}.md`);
  // 封面是成稿底线；截图与 Logo 允许缺失，不再因此每轮重建。
  const files = [article, path.join(options.assetsDir ?? config.paths.assets, record.slug, 'cover.webp')];
  try {
    for (const file of files) {
      const stat = await fs.stat(file);
      if (!stat.isFile() || stat.size === 0) return false;
    }
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
};

const publishedRecord = (state, game) => {
  const key = gameKey(game);
  return state.games[key]
    ?? (game.sourceId ? state.games[state.aliases?.[game.sourceId]] : undefined);
};

const hasRetry = (state, game) => {
  const key = gameKey(game);
  return Boolean(state.retry?.[key] || (game.sourceId && state.retry?.[state.aliases?.[game.sourceId]]));
};

/** 积压条目：暂时性失败连续多轮，移出优先队列；发售后仍可由人工或映射重新激活。 */
const isBacklog = (state, game, maxRounds = MAX_TRANSIENT_ROUNDS) => {
  const key = gameKey(game);
  const record = state.retry?.[key]
    ?? (game.sourceId ? state.retry?.[state.aliases?.[game.sourceId]] : undefined);
  if (!record?.transient) return false;
  // 存量 state 没有 transientRounds，用 count 兜底，避免老数据要再等一轮。
  const rounds = record.transientRounds ?? record.count ?? 0;
  return rounds >= maxRounds;
};

/**
 * 复活判定：条目进入主映射（有正式 Steam 记录）即说明已发售可采，清除退场计数。
 * 否则积压条目会永久失去发布机会。
 */
export function reviveEligible(state, candidates, mappingGames = []) {
  const byAppid = new Map(mappingGames.filter((entry) => entry.appid != null).map((entry) => [String(entry.appid), entry]));
  let revived = 0;
  for (const entry of candidates) {
    const key = gameKey(entry);
    const record = state.retry?.[key]
      ?? (entry.sourceId ? state.retry?.[state.aliases?.[entry.sourceId]] : undefined);
    if (!record?.transient) continue;
    const appid = String(entry.appid ?? '').trim();
    // 无 appid 的积压条目靠别名反查；命中主映射即视为可采。
    const hit = appid ? byAppid.has(appid) : [...byAppid.values()].some((item) => item.delisted !== true && item.nameEn
      && normalizeForRevive(item.nameEn) === normalizeForRevive(entry.title));
    if (!hit) continue;
    delete state.retry[key];
    revived += 1;
  }
  return revived;
}

const normalizeForRevive = (value) => String(value ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

/**
 * 每日增量入口：重新解析全部已确认候选，重试优先；新增与刷新额度互相隔离。
 * 写入前完成所有质量门，任何失败只推进重试计数，不触碰旧文章和发布记录。
 */
export async function runDaily(report, entries, state, nameTable, options = {}) {
  const resolve = options.resolveGame ?? resolveGame;
  const publishEntry = options.publish ?? publish;
  const wait = options.sleep ?? sleep;
  const limit = Number.isInteger(options.limit) && options.limit >= 0 ? options.limit : config.perRunLimit;
  // 未显式传分项额度时按 perRunLimit 对半分，保证旧调用方语义不突变。
  const addLimit = Number.isInteger(options.addLimit) && options.addLimit >= 0
    ? options.addLimit
    : Math.ceil(limit / 2);
  const refreshLimit = Number.isInteger(options.refreshLimit) && options.refreshLimit >= 0
    ? options.refreshLimit
    : Math.floor(limit / 2);
  // 全量列表页可能有上万条，这里用 Map 匹配，避免 report × entries 的二次方查找。
  const bySourceId = new Map();
  const byAppid = new Map();
  for (const entry of entries) {
    if (entry.sourceId) bySourceId.set(String(entry.sourceId), entry);
    if (entry.appid) byAppid.set(String(entry.appid), entry);
  }
  const candidates = report.candidates
    .map((candidate) => {
      const entry = bySourceId.get(String(candidate.sourceId))
        ?? byAppid.get(String(candidate.appid))
        ?? {};
      return {
        ...candidate, ...entry,
        isConfirmed3A: candidate.isConfirmed3A,
        confirmation: candidate.confirmation,
      };
    })
    .filter((entry) => !state.abandoned?.[gameKey(entry)]
      && !(entry.sourceId && state.abandoned?.[state.aliases?.[entry.sourceId]]));
  // 先按映射复活：进入主映射说明已发售可采，清掉退场计数重新排队。
  const revived = reviveEligible(state, candidates, options.mappingGames ?? []);
  if (revived) console.log(`[retry] ${revived} 条积压条目已进入主映射，恢复排队`);
  // 积压条目分离：不再参与本轮解析，避免结构性不可发布的条目白耗新增额度。
  const backlog = candidates.filter((entry) => isBacklog(state, entry));
  const active = candidates.filter((entry) => !isBacklog(state, entry));
  // 排序优先级：1) 有 appid 的重试条目（可恢复）2) 无重试的新条目（新增机会）3) 无 appid 的重试条目（按名搜索常失败）。
  // 无 appid 的历史积压条目排最后，避免它们长期占据队首额度。
  const rank = (entry) => {
    if (!hasRetry(state, entry)) return 1;
    return String(entry.appid ?? '').trim() ? 0 : 2;
  };
  active.sort((left, right) => rank(left) - rank(right));
  const result = { added: 0, updated: 0, unchanged: 0, retried: 0, failed: 0, abandoned: 0, backlog: backlog.length };
  const todo = [];
  const seenGames = new Set();
  // 译文按来源段落哈希缓存到 state.translations，跨轮复用，避免免费翻译额度被每日重刷耗尽。
  const translations = (state.translations ??= {});
  state.pool = [];
  let quotaExhausted = false;

  const processCandidate = async (entry) => {
    const retried = hasRetry(state, entry);
    if (retried) result.retried += 1;
    // 详情页按需抓取：全量列表扫描后只为本轮真正处理的候选付一次请求。
    const fetch = options.fetchDetail;
    if (fetch && !entry.detail && entry.url) {
      try {
        entry.detail = await fetch(entry.url);
      } catch (error) {
        entry.detailError = error.message;
      }
    }
    let game;
    try {
      game = await resolve(entry, { ...options, translations });
      if (game?.descriptionReviewReason === 'translation-quota-exhausted') {
        // 免费额度按天重置：本轮不再继续翻译，已完成部分照常发布，避免白耗时间。
        quotaExhausted = true;
      }
      if (game) {
        state.pool.push(game);
        if (!publicationReady(game)) {
          const reason = resolutionFailureReason(game, '资料待审');
          recordFailure(state, game, reason);
          console.warn(`[publish] ${game.nameCn} 资料待审，本轮不发布：${reason}`);
          result.failed += 1;
          if (state.abandoned[gameKey(game)]) result.abandoned += 1;
          await wait(350);
          return;
        }
      } else {
        if (['unreleased', 'horror-genre', 'early-access', 'unofficial-port'].includes(entry.skipped)) {
          await wait(350);
          return;
        }
        recordFailure(state, entry, 'Steam 解析失败');
        result.failed += 1;
        if (state.abandoned[gameKey(entry)]) result.abandoned += 1;
        await wait(350);
        return;
      }
    } catch (error) {
      recordFailure(state, game ?? entry, error.message);
      result.failed += 1;
      if (state.abandoned[gameKey(game ?? entry)]) result.abandoned += 1;
      await wait(350);
      return;
    }
    const key = gameKey(game);
    if (seenGames.has(key)) {
      state.aliases ??= {};
      if (game.sourceId) state.aliases[game.sourceId] = key;
      await wait(350);
      return;
    }
    seenGames.add(key);
    const previous = publishedRecord(state, game);
    const complete = await (options.artifactsComplete ?? artifactsComplete)(previous, options);
    if (previous?.hash === hashGame(game) && complete) {
      result.unchanged += 1;
    } else {
      todo.push({ game, previous });
    }
    await wait(350);
  };

  // 新增额度独立：未发布候选最多占 addLimit 个待发布位，绝不因刷新而缩水。
  const published = active.filter((entry) => publishedRecord(state, entry));
  const unpublished = active.filter((entry) => !publishedRecord(state, entry));
  let addSlots = addLimit;
  for (const entry of unpublished) {
    if (quotaExhausted || addSlots <= 0) break;
    const before = todo.length;
    await processCandidate(entry);
    // 只有真正进入待发布队列的条目才消耗新增额度，解析失败不计额度但计入失败数。
    if (todo.length > before) addSlots -= 1;
  }
  // 刷新额度独立：已发布条目最多占 refreshLimit 个待发布位，不受新增多寡影响。
  let refreshSlots = refreshLimit;
  for (const entry of published) {
    if (quotaExhausted || refreshSlots <= 0) break;
    const before = todo.length;
    await processCandidate(entry);
    if (todo.length > before) refreshSlots -= 1;
  }
  if (quotaExhausted) {
    console.warn('[translate] 免费翻译额度已用尽，本轮提前结束；已完成部分照常发布并写入译文缓存');
  }
  const taken = new Set([
    ...(options.taken ?? []),
    ...Object.values(state.games).map((record) => record.slug),
  ]);
  // 队列内已是新增与刷新的并集，直接按入队顺序发布，不再二次截断。
  const selected = todo;
  for (const { game, previous } of selected) {
    try {
      const written = await publishEntry(game, state, taken, options.dryRun ?? false, nameTable, options);
      if (written) {
        if (previous) result.updated += 1;
        else result.added += 1;
      } else {
        result.failed += 1;
        if (state.abandoned[gameKey(game)]) result.abandoned += 1;
      }
    } catch (error) {
      recordFailure(state, game, error.message);
      result.failed += 1;
      if (state.abandoned[gameKey(game)]) result.abandoned += 1;
    }
  }
  return result;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  // 简介翻译只走免费公共接口；未配置时降级为无简介，仍照常采集与发布。
  if (!translatorAvailable()) {
    console.warn('[translate] 未配置 COLLECTOR_TRANSLATOR_URL，本轮跳过简介与译名翻译');
  }
  const nameTable = await loadNameMap();
  const mapping = await loadGameList();
  const comingSoon = await loadComingSoon();
  const whitelist = await loadWhitelist();
  const state = await loadState();

  // TOP 250 是硬性候选来源：抓取失败时整轮失败，不能静默用不完整候选继续发布。
  const topEntries = await collectTopCandidates();
  const listEntries = await collectCandidates();
  const pageLabel = config.listPages > 0 ? `${config.listPages} 页窗口` : '全部页';
  console.log(`[source] TOP ${topEntries.length} 条，列表 ${listEntries.length} 条（${pageLabel}）`);

  const { report, entries } = await prepareDailyCandidates(topEntries, listEntries, whitelist, {
    watchEntries: comingSoon.games,
  });
  // 全量扫描后候选可能有上千条，日志只展示前 50 条，避免刷屏。
  const shown = {
    ...report,
    candidates: report.candidates.slice(0, 50),
    excluded: report.excluded.slice(0, 50),
  };
  console.log(`[report]\n${renderCandidateReport(shown)}`);
  if (report.candidates.length > shown.candidates.length || report.excluded.length > shown.excluded.length) {
    console.log(`[report] 候选共 ${report.candidates.length} 条、排除 ${report.excluded.length} 条，日志仅展示前 50 条`);
  }

  // 已存在的文件名也参与占用，迁移或手工补稿后仍不会另造重复 URL。
  const files = await fs.readdir(config.paths.articles).catch(() => []);
  const taken = files.filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3));
  let result;
  try {
    result = await runDaily(report, entries, state, nameTable, {
      dryRun, limit: config.perRunLimit, addLimit: config.addLimit, refreshLimit: config.refreshLimit,
      taken, mapping, mappingGames: mapping.games, fetchDetail,
    });
  } catch (error) {
    // 免费翻译额度或配置故障会中断整轮；先落盘已完成进度与译文缓存，避免下次从零重复消耗。
    if (!dryRun) {
      pruneTranslations(state);
      await saveState(state);
    }
    throw error;
  }

  // 映射更新失败只记录原因并保留旧数据，不影响本轮游戏发布与推送。
  let mappingReport;
  try {
    mappingReport = await updateMapping({
      mapping,
      comingSoon,
      nameTable,
      dryRun,
      today: today(),
      feedbackAppid: process.env.FEEDBACK_APPID ?? '',
    });
  } catch (error) {
    mappingReport = { ok: false, errors: [{ stage: 'mapping', reason: error.message }] };
  }
  console.log(`[mapping] ${JSON.stringify(mappingReport)}`);
  if (!mappingReport.ok) {
    console.error(`[mapping] 部分来源失败，已保留旧数据：${JSON.stringify(mappingReport.errors)}`);
  }

  // 站点不读 tools/：映射落盘后生成游戏索引投影，随采集一并提交。
  if (!dryRun) {
    const index = await writeGameIndex(
      config.paths.siteData.gameIndex,
      (await loadGameList()).games,
      state,
    );
    console.log(`[game-index] 已写入 ${index.length} 条`);
  }

  state.seeded = true;
  console.log(`[run] ${JSON.stringify(result)}${dryRun ? '（dry-run）' : ''}`);

  if (!dryRun) {
    await saveNameMap(nameTable);
    pruneTranslations(state);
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
