// MOD 采集主入口。默认正式发布：候选窗口（默认列表 + 按已收录游戏逐游戏扫描）→ 详情 →
// 白名单下载信息 → 简介清洗 → 质量门 → 图片入库 → 文章与 state 原子同批发布。
// --dry-run 只出报告，不落盘。
import { pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { fetchJson, fetchText, downloadBuffer, resolveRedirect } from './http.js';
import { resolveAdapter } from './channels/index.js';
import { loadGameIndex, loadAliases, matchGame, loadMappingIndex } from './games.js';
import { buildCandidateReport, renderCandidateReport } from './report.js';
import { readSources, selectSources } from './sources.js';
import { filterDownloadLinks } from './download.js';
import { cleanDescription } from './description.js';
import { modQualityReasons } from './quality.js';
import { renderModArticle, writeArticle as writeArticleFile, slugify } from './article.js';
import { fetchModImages } from './images.js';
import { loadState as loadStateFile, saveState as saveStateFile, modKey, hashMod } from './state.js';
import {
  createRecordMeta,
  findMergeTarget,
  mergeExistingMod,
  mergeIdFor,
  recordMerge,
  revertMerge,
  buildMergeReview,
  readMergeReview,
  writeMergeReview,
} from './merge.js';

const HELP_TEXT = `用法：node src/index.js [--dry-run] [--source <id>] [--window <n>] [--limit <n>] [--json]
  node src/index.js --rollback-merge <mergeId>

  --dry-run            只输出候选报告，不写文章、图片与 state
  --source             指定来源 id（默认跑全部启用源；单源失败只记录并跳过）
  --window             默认列表候选窗口大小，默认取配置（20）
  --limit              单轮最多发布或更新几条，默认取配置（10）
  --json               以 JSON 输出候选报告
  --rollback-merge     回退一次跨源合并：主条目只保留主来源，mergeId 见 data/merge-review.json`;

const MAX_RETRIES = 3;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 北京时间切日，凌晨采集不记成前一天。
const beijingToday = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

const parseArgs = (argv) => {
  const args = { dryRun: false, source: '', window: 0, limit: 0, json: false, help: false, rollbackMerge: '' };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--source') args.source = argv[++index] ?? '';
    else if (arg === '--rollback-merge') args.rollbackMerge = argv[++index] ?? '';
    else if (arg === '--window' || arg === '--limit') {
      const value = Number.parseInt(argv[++index] ?? '', 10);
      if (!Number.isFinite(value) || value <= 0) throw new Error(`数值无效：${argv[index]}`);
      if (arg === '--window') args.window = value;
      else args.limit = value;
    } else throw new Error(`未知参数：${arg}`);
  }
  return args;
};

/** 默认窗口与逐游戏窗口合并，按来源站 mod id 去重。 */
const mergeEntries = (...lists) => {
  const seen = new Set();
  const entries = [];
  for (const list of lists) {
    for (const entry of list) {
      if (seen.has(entry.sourceId)) continue;
      seen.add(entry.sourceId);
      entries.push(entry);
    }
  }
  return entries;
};

const buildMod = ({ detail, source, candidate, downloadLinks, descriptionParagraphs }) => ({
  title: detail.title,
  deck: detail.description || descriptionParagraphs[0] || detail.title,
  game: candidate.game,
  steamAppid: candidate.steamAppid || '',
  gameTitle: candidate.gameTitle,
  modAuthor: detail.modAuthor,
  sourceName: source.name,
  sourceUrl: detail.url,
  modVersion: detail.modVersion,
  sourceUpdatedAt: (detail.updatedAt || '').slice(0, 10),
  downloadLinks,
  descriptionParagraphs,
  descriptionSourceUrl: detail.descriptionSourceUrl || detail.url,
  cover: detail.cover,
  screenshots: detail.screenshots,
});

/** 哈希只覆盖内容字段：图片文件名变化不算内容变化。 */
const canonicalMod = (mod) => ({
  title: mod.title,
  game: mod.game,
  modAuthor: mod.modAuthor,
  sourceName: mod.sourceName,
  sourceUrl: mod.sourceUrl,
  modVersion: mod.modVersion,
  sourceUpdatedAt: mod.sourceUpdatedAt,
  downloadLinks: mod.downloadLinks,
  descriptionParagraphs: mod.descriptionParagraphs,
  cover: mod.cover,
  screenshots: mod.screenshots,
});

const uniqueSlug = (candidate, taken) => {
  const base = slugify(
    String(candidate.game || '').replace(/^game-/, '') || candidate.gameTitle || candidate.title,
    'mod',
  );
  let slug = `mod-${base}-${candidate.sourceId}`;
  let suffix = 2;
  while (taken.has(slug)) slug = `mod-${base}-${candidate.sourceId}-${suffix++}`;
  taken.add(slug);
  return slug;
};

const artifactsComplete = async (record, { articlesDir, assetsDir }) => {
  if (!record?.slug) return false;
  try {
    for (const file of [
      path.join(articlesDir, `${record.slug}.md`),
      path.join(assetsDir, record.slug, 'cover.webp'),
    ]) {
      const stat = await fs.stat(file);
      if (!stat.isFile() || stat.size === 0) return false;
    }
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
};

/** 失败推进重试计数；已发布条目保留旧内容，连续 3 次转放弃。 */
function recordFailure(state, key, previous, reason, today) {
  if (previous?.slug) {
    previous.retries = (previous.retries ?? 0) + 1;
    if (previous.retries >= MAX_RETRIES) previous.abandonedReason = reason;
    return Boolean(previous.abandonedReason);
  }
  state.retry ??= {};
  state.abandoned ??= {};
  const count = (state.retry[key]?.count ?? 0) + 1;
  if (count >= MAX_RETRIES) {
    state.abandoned[key] = { count, reason, abandonedAt: today };
    delete state.retry[key];
    return true;
  }
  state.retry[key] = { count, reason, title: key, updatedAt: today };
  return false;
}

/**
 * 单条发布：图片先延迟提交，文章写入后更新 state 并原子保存；
 * 任一步失败都回滚图片与文章，旧内容原样保留。
 */
async function publishMod({ mod, detail, source, state, key, previous, slug, ctx, merge = null, failureKey = key, failurePrevious = previous }) {
  const { articlesDir, assetsDir, download, fetchImages, writeArticle: write, saveState: save, today, stdout } = ctx;
  // 首次发布日期取本站首次发布日，更新时保持不变。
  const date = previous?.publishedAt ?? today;

  let imagePublication = null;
  let images = [];
  try {
    const prepared = await fetchImages(mod, slug, { assetsDir, download, deferCommit: true });
    imagePublication = Array.isArray(prepared) ? null : prepared;
    images = imagePublication?.images ?? prepared;
  } catch (error) {
    recordFailure(state, failureKey, failurePrevious, `图片采集失败：${error.message}`, today);
    stdout(`[publish] ${mod.title} 图片未齐，跳过：${error.message}`);
    return 'failed';
  }

  const screenshotFiles = images.filter((image) => image.role !== 'cover').map((image) => path.basename(image.file));
  const screenshotAlts = screenshotFiles.map((_, index) => `${mod.gameTitle}模组《${mod.title}》截图 ${index + 1}`);
  let markdown;
  try {
    markdown = renderModArticle({
      mod: { ...mod, screenshots: screenshotFiles, screenshotAlts },
      slug,
      date,
    });
  } catch (error) {
    await imagePublication?.rollback();
    recordFailure(state, failureKey, failurePrevious, `成稿失败：${error.message}`, today);
    stdout(`[publish] ${mod.title} 成稿失败，跳过：${error.message}`);
    return 'failed';
  }

  const coverFile = images.find((image) => image.role === 'cover')?.file;
  const reasons = modQualityReasons({ ...mod, coverFile }, { gameSlugs: ctx.gameSlugs });
  if (reasons.length) {
    await imagePublication?.rollback();
    recordFailure(state, failureKey, failurePrevious, `质量门未过：${reasons.join('、')}`, today);
    stdout(`[publish] ${mod.title} 质量门未过，跳过：${reasons.join('、')}`);
    return 'failed';
  }

  const articleFile = path.join(articlesDir, `${slug}.md`);
  let previousArticle = null;
  try {
    previousArticle = await fs.readFile(articleFile, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  try {
    await imagePublication?.commit();
    await write(slug, markdown, { articlesDir });
  } catch (error) {
    try {
      await imagePublication?.rollback();
    } catch (restoreError) {
      throw new Error(`文章或图片提交失败且回滚失败：${error.message}`, { cause: restoreError });
    }
    recordFailure(state, failureKey, failurePrevious, `提交失败：${error.message}`, today);
    stdout(`[publish] ${mod.title} 提交失败，保留旧内容：${error.message}`);
    return 'failed';
  }

  state.mods[key] = {
    slug,
    title: mod.title,
    modAuthor: mod.modAuthor,
    sources: mod.sources?.length ? mod.sources : (previous?.sources ?? [{ name: source.name, url: detail.url }]),
    downloadLinks: mod.downloadLinks,
    cover: mod.cover,
    hash: hashMod(canonicalMod(mod)),
    publishedAt: previous?.publishedAt ?? date,
    retries: 0,
    abandonedReason: null,
    ...(merge?.id ? { mergeId: merge.id } : {}),
  };
  try {
    await save(state, { file: ctx.stateFile });
  } catch (error) {
    if (previous) state.mods[key] = previous;
    else delete state.mods[key];
    if (previousArticle !== null) await write(slug, previousArticle, { articlesDir }).catch(() => {});
    else await fs.rm(articleFile, { force: true }).catch(() => {});
    try {
      await imagePublication?.rollback();
    } catch {
      // 已记录提交失败，回滚失败保留备份由人工处理。
    }
    recordFailure(state, failureKey, failurePrevious, `state 写入失败：${error.message}`, today);
    stdout(`[publish] ${mod.title} state 写入失败，已回滚文章与图片：${error.message}`);
    return 'failed';
  }

  await imagePublication?.finish();
  delete state.retry[key];
  stdout(`[publish] ${mod.title} -> /mods/${slug}${previous ? '（更新）' : ''}`);
  return previous?.slug ? 'updated' : 'added';
}

/** 一轮采集：候选扫描 -> 详情 -> 质量门 -> 发布。 */
export async function run({
  source,
  adapter: adapterOverride,
  window: windowSize = config.window,
  perGameWindow = config.perGameWindow,
  limit = config.perRunLimit,
  scanLimit = config.scanLimit,
  dryRun = false,
  fetchJson: fetcher = fetchJson,
  fetchText: textFetcher = fetchText,
  sleep: wait = sleep,
  stdout = console.log,
  json = false,
  gameIndex,
  mappingIndex,
  aliases,
  state: incomingState,
  stateFile = config.paths.stateFile,
  articlesDir = config.paths.articles,
  assetsDir = config.paths.assets,
  download = downloadBuffer,
  fetchImages = fetchModImages,
  writeArticle = writeArticleFile,
  saveState = saveStateFile,
  mergeReviewFile = config.paths.mergeReviewFile,
  today = beijingToday(),
} = {}) {
  const adapter = adapterOverride ?? resolveAdapter(source.adapter ?? source.id);
  const baseIndex = gameIndex ?? await loadGameIndex(articlesDir);
  // 注入 gameIndex 时不自动读映射，保持测试可控；默认路径用映射补强未覆盖的已发布游戏。
  const mappedIndex = mappingIndex
    ?? (gameIndex ? [] : await loadMappingIndex(config.paths.gameListFile, config.paths.publishedStateFile, baseIndex));
  const index = [...baseIndex, ...mappedIndex];
  const aliasTable = aliases ?? await loadAliases(config.paths.aliasesFile);
  const state = incomingState ?? await loadStateFile({ file: stateFile });
  state.mods ??= {};
  state.retry ??= {};
  state.abandoned ??= {};
  state.merges ??= {};

  const defaultEntries = await adapter.collectCandidates({
    window: windowSize,
    fetchJson: fetcher,
    fetchText: textFetcher,
    sleep: wait,
    source,
  });
  // 逐游戏扫描是 3DM 特有的补候选路径；其他适配器没有该接口时跳过。
  const gameScan = adapter.collectGameCandidates
    ? await adapter.collectGameCandidates({
      gameIndex: index,
      aliases: aliasTable,
      window: perGameWindow,
      fetchJson: fetcher,
      fetchText: textFetcher,
      sleep: wait,
    })
    : { games: [], entries: [] };
  const { games: scannedGames, entries: gameEntries } = gameScan;
  const listEntries = mergeEntries(defaultEntries, gameEntries).slice(0, scanLimit);
  stdout(`[source] ${source.name}：默认窗口 ${defaultEntries.length}，逐游戏 ${gameEntries.length}（${scannedGames.length} 款已收录游戏），合并 ${listEntries.length} 条`);

  const details = new Map();
  for (const entry of listEntries) {
    try {
      const detail = await adapter.fetchModDetail(entry.sourceId, {
        fetchJson: fetcher,
        fetchText: textFetcher,
        // 游民星空详情 URL 带发布月份目录，无法从 sourceId 还原，需要列表条目携带完整 URL。
        url: entry.url,
        // 踩蘑菇/爱发电等源的详情字段直接来自列表项或需要完整 URL，一并透传。
        entry,
        source,
        // 骑砍中文站的下载入口需要先解析 302 跳转，且不能下载响应体。
        resolveUrl: resolveRedirect,
      });
      details.set(entry.sourceId, { detail });
    } catch (error) {
      // 详情抓取失败同样计入重试/放弃，避免下一轮无限重试：键为 game+sourceId，
      // 关联不到游戏时用 unknown，与候选主键口径一致。
      const match = matchGame({ gameName: entry.gameName, gameEname: entry.gameEname }, index, aliasTable);
      const failureKey = modKey({ game: match?.slug ?? 'unknown', sourceId: entry.sourceId });
      recordFailure(state, failureKey, state.mods[failureKey], `详情抓取失败：${error.message}`, today);
      details.set(entry.sourceId, { error: error.message });
    }
    await wait(config.fetch.intervalMs);
  }

  const report = buildCandidateReport({ source, listEntries, details, gameIndex: index, aliases: aliasTable });
  report.perGameGames = scannedGames;
  const result = { added: 0, updated: 0, unchanged: 0, failed: 0, skipped: 0 };
  if (json) stdout(JSON.stringify(report, null, 2));
  else stdout(renderCandidateReport(report));

  if (dryRun) {
    stdout(`[run] dry-run：未写文章、图片与 state（候选 ${report.candidateCount}，关联率 ${(report.associationRate * 100).toFixed(1)}%）`);
    return { report, result: { ...result, dryRun: true }, state };
  }

  const gameSlugs = new Set(index.map((game) => game.slug));
  const taken = new Set([
    ...Object.values(state.mods).map((record) => record.slug).filter(Boolean),
    ...(await fs.readdir(articlesDir).catch(() => [])).filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3)),
  ]);
  const ctx = {
    articlesDir, assetsDir, download, fetchImages, writeArticle, saveState, stateFile, gameSlugs, today, stdout,
  };

  // 旧 state 记录没有 title/modAuthor/downloadLinks，读文章 frontmatter 补上，才能参与跨源匹配。
  const recordMeta = await createRecordMeta(state, articlesDir);
  const mergeEvents = [];

  for (const candidate of report.candidates) {
    if (result.added + result.updated >= limit) break;
    if (candidate.ambiguous) {
      result.skipped += 1;
      continue;
    }
    const ownKey = modKey({ game: candidate.game, sourceId: candidate.sourceId });
    let key = ownKey;
    let previous = state.mods[ownKey];
    let merge = null;

    const { links } = filterDownloadLinks(candidate);
    const { paragraphs, error } = cleanDescription(candidate.content || candidate.description);
    let mod = buildMod({
      detail: candidate,
      source,
      candidate,
      downloadLinks: links,
      descriptionParagraphs: error ? [] : paragraphs,
    });

    // 跨源合并：本条自身 key 不存在时，按「游戏 + mod 名 + 作者」找既有条目。
    if (!previous) {
      const target = findMergeTarget(state, recordMeta, {
        game: candidate.game,
        title: mod.title,
        author: mod.modAuthor,
        sourceId: candidate.sourceId,
        gameTitles: [candidate.gameTitle, candidate.gameName, candidate.gameEname].filter(Boolean),
      });
      if (target) {
        const merged = mergeExistingMod(target.key, recordMeta, mod, {
          sourceName: source.name,
          sourceUrl: candidate.url,
        });
        const mergeId = mergeIdFor({
          game: candidate.game,
          normalizedTitle: target.normalizedTitle,
          normalizedAuthor: target.normalizedAuthor,
        });
        merge = {
          id: mergeId,
          ownKey,
          event: {
            mergeId,
            game: candidate.game,
            title: merged.mod.title,
            modAuthor: merged.mod.modAuthor,
            normalizedTitle: target.normalizedTitle,
            normalizedAuthor: target.normalizedAuthor,
            primaryKey: target.key,
            primarySlug: target.record.slug,
            primarySource: target.record.sources?.[0] ?? null,
            secondaryKey: ownKey,
            secondarySource: { name: source.name, url: candidate.url },
            sources: merged.sources.sources,
            appendedSources: merged.sources.appended,
            duplicateSources: merged.sources.duplicate ? [merged.sources.duplicate] : [],
            keptLinks: merged.links.links.length,
            appendedLinks: merged.links.appended,
            supersededLinks: merged.links.superseded,
            status: 'pending',
            mergedAt: today,
          },
        };
        key = target.key;
        previous = target.record;
        mod = merged.mod;
      }
    }

    if (previous?.abandonedReason || state.abandoned[key] || (merge && state.abandoned[ownKey])) {
      result.skipped += 1;
      continue;
    }

    const preReasons = modQualityReasons(mod, { gameSlugs });
    if (preReasons.length) {
      recordFailure(state, merge ? ownKey : key, merge ? state.mods[ownKey] : previous, `质量门未过：${preReasons.join('、')}`, today);
      if (merge) merge.event.status = 'failed';
      result.failed += 1;
      continue;
    }

    const hash = hashMod(canonicalMod(mod));
    const sourcesChanged = Boolean(merge?.event.appendedSources.length);
    if (previous?.hash === hash && !sourcesChanged && previous.slug && await artifactsComplete(previous, { articlesDir, assetsDir })) {
      result.unchanged += 1;
      if (merge) {
        merge.event.status = 'unchanged';
        mergeEvents.push(merge.event);
      }
      continue;
    }

    const slug = previous?.slug ?? uniqueSlug(candidate, taken);
    const outcome = await publishMod({
      mod,
      detail: candidate,
      source,
      state,
      key,
      previous,
      slug,
      ctx,
      merge,
      failureKey: merge ? ownKey : key,
      failurePrevious: merge ? state.mods[ownKey] : previous,
    });
    if (merge) {
      merge.event.status = outcome === 'failed' ? 'failed' : outcome === 'added' || outcome === 'updated' ? 'merged' : 'unchanged';
      if (outcome !== 'failed') recordMerge(state, merge.event, { today });
      mergeEvents.push(merge.event);
    }
    if (outcome === 'added' || outcome === 'updated') {
      // 同一轮里后续候选可能再并入同一条，刷新元数据避免丢掉刚追加的来源。
      recordMeta.set(key, {
        title: mod.title,
        modAuthor: mod.modAuthor,
        deck: mod.deck,
        modVersion: mod.modVersion,
        sourceUpdatedAt: mod.sourceUpdatedAt,
        sourceUrl: mod.sourceUrl,
        descriptionSourceUrl: mod.descriptionSourceUrl,
        downloadLinks: mod.downloadLinks,
        descriptionParagraphs: mod.descriptionParagraphs,
        screenshots: mod.screenshots,
        sources: mod.sources ?? state.mods[key].sources ?? [],
        cover: mod.cover,
      });
    }
    if (outcome === 'added') result.added += 1;
    else if (outcome === 'updated') result.updated += 1;
    else if (outcome === 'failed') result.failed += 1;
    else result.skipped += 1;
  }

  await saveState(state, { file: stateFile });
  if (mergeEvents.length) {
    const existingReview = await readMergeReview(mergeReviewFile);
    const groups = new Map((existingReview.groups ?? []).map((group) => [group.mergeId, group]));
    for (const event of mergeEvents) groups.set(event.mergeId, buildMergeReview([event], { generatedAt: today }).groups[0]);
    const file = await writeMergeReview({ version: 1, generatedAt: today, groups: [...groups.values()] }, { file: mergeReviewFile });
    if (file) stdout(`[merge] 合并 ${mergeEvents.length} 组，复核清单 ${file}`);
  }
  stdout(`[run] ${JSON.stringify(result)}；关联率 ${(report.associationRate * 100).toFixed(1)}%`);
  return { report, result, state, mergeEvents };
}

/**
 * 整轮多源采集：默认逐个跑全部启用源；单个源抛错只记录并跳过，不阻断其他源。
 * 返回每个源的结果与失败数，供 CLI 决定退出码。
 */
export async function runRound({
  sources,
  window: windowOverride = 0,
  limit = config.perRunLimit,
  dryRun = false,
  json = false,
  stdout = console.log,
  ...rest
} = {}) {
  const outcomes = [];
  // 限额是整轮总量，不是每源：把剩余额度传给每个源，累计达到即停止后续源。
  let published = 0;
  for (const source of sources) {
    const remaining = limit - published;
    if (remaining <= 0) break;
    try {
      const result = await run({
        source,
        window: windowOverride || source.window || config.window,
        limit: remaining,
        dryRun,
        json,
        stdout,
        ...rest,
      });
      published += result.result.added + result.result.updated;
      outcomes.push({ source, ok: true, result });
    } catch (error) {
      outcomes.push({ source, ok: false, error: error.message });
      stdout(`[source] ${source.name} 采集失败，已跳过：${error.message}`);
    }
  }
  return { outcomes, failed: outcomes.filter((outcome) => !outcome.ok).length };
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[cli] ${error.message}`);
    console.error(HELP_TEXT);
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(HELP_TEXT);
    return;
  }

  if (args.rollbackMerge) {
    const state = await loadStateFile({});
    if (!revertMerge(state, args.rollbackMerge)) {
      console.error(`[merge] 未找到合并记录或已回退：${args.rollbackMerge}`);
      process.exitCode = 1;
      return;
    }
    await saveStateFile(state, {});
    console.log(`[merge] 已回退 ${args.rollbackMerge}：主条目只保留主来源，下一轮原地刷新文章`);
    return;
  }

  const sources = await readSources();
  const selected = selectSources(sources, args.source);
  if (!selected.length) {
    console.error(`[source] 未找到来源：${args.source || '(默认)'}`);
    process.exitCode = 1;
    return;
  }

  const { failed, outcomes } = await runRound({
    sources: selected,
    window: args.window,
    limit: args.limit || config.perRunLimit,
    dryRun: args.dryRun,
    json: args.json,
  });
  if (failed) {
    console.error(`[round] ${failed}/${outcomes.length} 个源采集失败，已跳过`);
  }
  // 全部源失败才算整轮失败；部分成功不阻断其他源，也不把整轮判失败。
  if (failed === outcomes.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
