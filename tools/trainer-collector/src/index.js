import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { fetchText } from './http.js';
import { listUrl, parseList, parseDetail } from './channels/flingtrainer.js';
import { trainerDownloadLink } from './download.js';
import { renderTrainerArticle, trainerDeck, writeArticle, slugify } from './article.js';
import { fetchTrainerCover } from './images.js';
import { trainerQualityReasons } from './quality.js';
import { hashTrainer, loadState, saveState, trainerKey } from './state.js';
import { loadGameContext, resolveGameSlug } from './games.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const FETCH_INTERVAL_MS = 500;
/** 详情页抓取之间留间隔，避免对来源站连发请求；单条失败不拖垮整轮。 */
const fetchPaced = async (url) => {
  const html = await fetchText(url);
  await wait(FETCH_INTERVAL_MS);
  return html;
};

const HELP_TEXT = `用法：node src/index.js [--dry-run] [--limit <n>] [--pages <n>] [--json]
  --dry-run   只输出报告，不写文章、图片与 state
  --limit     单轮最多发布或更新几条，默认 10
  --pages     最多扫描列表页数，默认 10
  --json      以 JSON 输出报告`;

const parseArgs = (argv) => {
  const args = { dryRun: false, limit: 0, pages: 0, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--limit' || arg === '--pages') {
      const value = Number.parseInt(argv[++i] ?? '', 10);
      if (!Number.isFinite(value) || value <= 0) throw new Error(`数值无效：${argv[i]}`);
      if (arg === '--limit') args.limit = value;
      else args.pages = value;
    } else throw new Error(`未知参数：${arg}`);
  }
  return args;
};

// 北京时间切日，凌晨采集不记成前一天。
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

async function collectCandidates(pages) {
  const seen = new Set();
  const candidates = [];
  for (let page = 1; page <= pages; page += 1) {
    const html = await fetchText(listUrl(page));
    const entries = parseList(html);
    let fresh = 0;
    for (const entry of entries) {
      if (seen.has(entry.sourceId)) continue;
      seen.add(entry.sourceId);
      candidates.push(entry);
      fresh += 1;
    }
    if (fresh === 0) break;
  }
  return candidates;
}

const buildTrainer = (detail, cover, gameSlug = '', steamAppid = '') => {
  const downloadLinks = [trainerDownloadLink({ url: detail.url })].filter(Boolean);
  return {
    title: `${detail.gameName} 修改器`,
    deck: trainerDeck({
      gameName: detail.gameName,
      modAuthor: detail.author,
      options: detail.options,
      gameVersion: detail.gameVersion,
      updatedAt: detail.updatedAt,
    }),
    gameName: detail.gameName,
    gameSlug,
    steamAppid: /^\d+$/.test(String(steamAppid)) ? String(steamAppid) : '',
    modAuthor: detail.author || 'FLiNG',
    sourceName: 'FLiNG Trainer',
    sourceUrl: detail.url,
    modVersion: detail.gameVersion || '',
    sourceUpdatedAt: detail.updatedAt || detail.publishedAt || '',
    publishedAt: detail.publishedAt,
    downloadLinks,
    descriptionParagraphs: detail.descriptionParagraphs.slice(0, 3),
    descriptionSourceUrl: detail.url,
    cover,
  };
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP_TEXT);
    return;
  }
  const state = await loadState();
  const gameContext = await loadGameContext(
    config.paths.gameListFile,
    config.paths.publishedStateFile,
    config.paths.articles,
  );
  const pages = args.pages || config.listPages;
  const limit = args.limit || config.limit;
  const candidates = await collectCandidates(pages);
  const published = new Map(Object.values(state.trainers).map((record) => [record.sourceId, record]));
  const pending = candidates.filter((candidate) => !published.has(candidate.sourceId));
  const isBackfill = pending.length > limit;

  const report = { scanned: candidates.length, published: 0, skipped: [], updated: [] };
  const taken = new Set(await fs.readdir(config.paths.articles).then((files) => files.filter((file) => file.startsWith('trainer-'))).catch(() => []));
  const resolved = [];
  for (const candidate of pending) {
    let detail;
    try {
      const html = await fetchPaced(candidate.url);
      detail = parseDetail(html, candidate.url);
    } catch (error) {
      report.skipped.push({ sourceId: candidate.sourceId, reasons: [`fetch-error:${error.message}`] });
      continue;
    }
    if (!detail.title || !detail.gameName || !detail.publishedAt) {
      state.abandoned[trainerKey(candidate.sourceId)] = { reason: 'missing:fields', at: today() };
      report.skipped.push({ sourceId: candidate.sourceId, reasons: ['missing:fields'] });
      continue;
    }
    const matched = resolveGameSlug({ gameName: detail.gameName }, gameContext);
    const trainer = buildTrainer(
      detail,
      detail.cover || candidate.cover,
      matched?.slug ?? '',
      matched?.appid ?? '',
    );
    const reasons = trainerQualityReasons(trainer);
    if (reasons.length > 0) {
      state.abandoned[trainerKey(candidate.sourceId)] = { reason: reasons.join(','), at: today() };
      report.skipped.push({ sourceId: candidate.sourceId, reasons });
      continue;
    }
    resolved.push({ candidate, detail, trainer });
  }
  // 先解析全部候选日期，再按发布日期从旧到新发布；发满后按从新到旧追新。
  const oldestFirst = isBackfill;
  const ordered = [...resolved].sort((a, b) => {
    const diff = String(a.detail.publishedAt).localeCompare(String(b.detail.publishedAt));
    return oldestFirst ? diff : -diff;
  });
  let used = 0;
  for (const { candidate, detail, trainer } of ordered) {
    if (used >= limit) break;
    used += 1;
    const base = slugify(`${detail.gameName}-${detail.title}`, 'trainer');
    let slug = `trainer-${base}`;
    let suffix = 2;
    while (taken.has(`${slug}.md`)) slug = `trainer-${base}-${suffix++}`;
    taken.add(`${slug}.md`);
    if (!args.dryRun) {
      const coverFile = await fetchTrainerCover(trainer.cover, slug);
      if (!coverFile) {
        state.abandoned[trainerKey(candidate.sourceId)] = { reason: 'cover-missing', at: today() };
        report.skipped.push({ sourceId: candidate.sourceId, reasons: ['cover-missing'] });
        continue;
      }
      // 站点 `date` 统一为收录日；来源发布日期只用于本轮的补库排序。
      const date = today();
      await writeArticle(slug, renderTrainerArticle({ trainer, slug, date }));
      state.trainers[trainerKey(candidate.sourceId)] = {
        sourceId: candidate.sourceId,
        slug,
        publishedAt: date,
        contentUpdatedAt: today(),
        hash: hashTrainer(trainer),
      };
    }
    report.published += 1;
  }
  // 已发布条目每轮刷新：内容变化才原地更新，URL 与首次发布日期不变。
  for (const candidate of candidates) {
    const record = published.get(candidate.sourceId);
    if (!record?.slug) continue;
    let detail;
    try {
      const html = await fetchPaced(candidate.url);
      detail = parseDetail(html, candidate.url);
    } catch (error) {
      report.skipped.push({ sourceId: candidate.sourceId, reasons: [`refresh-error:${error.message}`] });
      continue;
    }
    if (!detail.title || !detail.gameName || !detail.publishedAt) continue;
    const matched = resolveGameSlug({ gameName: detail.gameName }, gameContext);
    const trainer = buildTrainer(
      detail,
      detail.cover || candidate.cover,
      matched?.slug ?? '',
      matched?.appid ?? '',
    );
    const reasons = trainerQualityReasons(trainer);
    if (reasons.length > 0) continue;
    const nextHash = hashTrainer(trainer);
    if (nextHash === record.hash) continue;
    if (!args.dryRun) {
      await fetchTrainerCover(trainer.cover, record.slug);
      await writeArticle(record.slug, renderTrainerArticle({ trainer, slug: record.slug, date: record.publishedAt }));
      state.trainers[trainerKey(candidate.sourceId)] = {
        ...record,
        contentUpdatedAt: today(),
        hash: nextHash,
      };
    }
    report.updated.push({ sourceId: candidate.sourceId, slug: record.slug });
  }
  if (!args.dryRun) await saveState(state);
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else console.log(`扫描 ${report.scanned} 条，发布 ${report.published} 条，跳过 ${report.skipped.length} 条`);
}

main().catch((error) => {
  console.error(error?.stack || error?.message || String(error));
  process.exit(1);
});
