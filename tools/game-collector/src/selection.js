// 候选筛选与正式 3A 判定：下载量、体积和厂牌都不能替代人工确认。
import fs from 'node:fs/promises';
import { toIsoDate } from './steam.js';
import { config } from './config.js';

const text = (value) => String(value ?? '').trim();

/** 把来源站规格统一成 GB；兼容俄文单位、空格千位与小数逗号。 */
export function downloadGb(value) {
  const match = text(value).replace(/\s/g, '').match(/^(\d+(?:[.,]\d+)?)(ГБ|GB|ГB|МБ|MB|МB|КБ|KB)$/i);
  if (!match) return 0;
  const amount = Number(match[1].replace(',', '.'));
  if (/^М/i.test(match[2])) return amount / 1024;
  if (/^К/i.test(match[2])) return amount / 1024 / 1024;
  return amount;
}

const normalizedTitle = (value) => text(value).toLowerCase().replace(/\s+/g, ' ');

function findConfirmation(entry, whitelist) {
  return whitelist.find((item) =>
    (item.appid && item.appid === text(entry.appid)) ||
    (item.sourceId && item.sourceId === text(entry.sourceId)) ||
    (item.title && normalizedTitle(item.title) === normalizedTitle(entry.title)),
  );
}

/** 生成可解释的候选报告；候选信号与正式 3A 确认始终分开计算。 */
export function buildCandidateReport(entries, whitelist = [], options = {}) {
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const candidates = [];
  const excluded = [];
  for (const entry of entries) {
    const sizes = [
      ...(entry.detail?.downloadSizes ?? []),
      ...(entry.sizeText ? [entry.sizeText] : []),
    ];
    const maxDownloadGb = Math.max(0, ...sizes.map(downloadGb));
    const whitelisted = findConfirmation(entry, whitelist);
    const manualConfirmed = entry.confirmed3A === true;
    const topCandidate = Number.isInteger(entry.topRank) && entry.topRank >= 1 && entry.topRank <= 250;
    const releaseDate = toIsoDate(entry.detail?.releaseText ?? '');
    const base = {
      sourceId: text(entry.sourceId),
      appid: text(entry.appid),
      title: text(entry.title),
      url: text(entry.url),
      downloads: Number(entry.downloads) || 0,
      topRank: entry.topRank ?? null,
      maxDownloadGb,
      releaseDate: releaseDate || null,
      detailError: text(entry.detailError),
      isConfirmed3A: Boolean(whitelisted || manualConfirmed),
      confirmation: whitelisted
        ? { source: 'whitelist', confirmedBy: whitelisted.confirmedBy }
        : manualConfirmed
          ? { source: 'manual', confirmedBy: text(entry.confirmedBy) || 'manual' }
          : null,
    };
    const exclusionCodes = [];
    const exclusionReasons = [];
    if ((releaseDate && releaseDate > today) || Number(entry.year) > Number(today.slice(0, 4))) {
      exclusionCodes.push('unreleased');
      exclusionReasons.push('尚未正式发售');
    }
    if (entry.detail?.earlyAccess) {
      exclusionCodes.push('early-access');
      exclusionReasons.push('抢先体验内容不收录');
    }
    if (entry.detail?.unofficialPort) {
      exclusionCodes.push('unofficial-port');
      exclusionReasons.push('非官方模拟器或移植内容不收录');
    }
    if (exclusionCodes.length) {
      excluded.push({
        ...base,
        isConfirmed3A: false,
        confirmation: null,
        decision: 'excluded',
        priority: null,
        reasonCodes: exclusionCodes,
        reasons: exclusionReasons,
      });
    } else if (topCandidate || whitelisted || manualConfirmed || maxDownloadGb >= 8) {
      const reasonCodes = [];
      const reasons = [];
      if (topCandidate) {
        reasonCodes.push('top-250');
        reasons.push(`进入来源站 TOP 250（第 ${entry.topRank} 名）`);
      }
      if (whitelisted) {
        reasonCodes.push('whitelist');
        reasons.push('命中人工维护的 3A 白名单，确认为正式 3A');
      }
      if (manualConfirmed && !whitelisted) {
        reasonCodes.push('manual-confirmation');
        reasons.push('已有人工确认结果，确认为正式 3A');
      }
      if (maxDownloadGb >= 8) {
        reasonCodes.push('download-size');
        reasons.push(`任一下载规格达到 ${maxDownloadGb}GB，进入 8GB 候选`);
      }
      const detail = entry.detail ?? {};
      const descriptionError = text(detail.descriptionError);
      const hasDescriptionField = Object.prototype.hasOwnProperty.call(detail, 'descriptionParagraphs')
        || Boolean(descriptionError);
      const descriptionMissing = hasDescriptionField && (
        descriptionError === 'missing-game-desc' || descriptionError === 'empty-game-desc'
        || (!descriptionError && (!Array.isArray(detail.descriptionParagraphs) || detail.descriptionParagraphs.length === 0))
      );
      const descriptionInvalid = hasDescriptionField && Boolean(descriptionError) && !descriptionMissing;
      if (descriptionMissing) {
        reasonCodes.push('description-missing');
        reasons.push('缺少完整 .game_desc 简介，待人工复核');
      } else if (descriptionInvalid) {
        reasonCodes.push('description-invalid');
        reasons.push('.game_desc 简介包含禁止内容或解析异常，待人工复核');
      }
      const needsDescriptionReview = descriptionMissing || descriptionInvalid;
      const confirmed = whitelisted || manualConfirmed;
      candidates.push({
        ...base,
        decision: needsDescriptionReview ? 'pending-review' : confirmed ? 'confirmed' : 'candidate',
        needsReview: needsDescriptionReview,
        priority: topCandidate || whitelisted ? 1 : manualConfirmed ? 2 : 3,
        reasonCodes,
        reasons,
      });
    } else {
      excluded.push({
        ...base,
        decision: 'excluded',
        priority: null,
        reasonCodes: ['no-candidate-signal'],
        reasons: ['未进入 TOP 250、无 8GB 规格且未命中确认白名单'],
      });
    }
  }
  const stableId = (entry) => [entry.sourceId, entry.appid, entry.title, entry.url]
    .map((value) => text(value).toLowerCase())
    .find(Boolean) ?? '';
  const compare = (left, right) => (left.priority - right.priority)
    || (Number(right.downloads ?? 0) - Number(left.downloads ?? 0))
    || stableId(left).localeCompare(stableId(right), 'en');
  candidates.sort(compare);
  excluded.sort(compare);
  return { generatedOn: today, candidates, excluded };
}

/** 有效候选与正式确认项都可发布；分类仍由 isConfirmed3A 决定。 */
export function publicationCandidates(report, limit = 10) {
  if (!Number.isInteger(limit) || limit <= 0) return [];
  return report.candidates.filter((entry) =>
    (entry.decision === 'candidate' || entry.decision === 'confirmed') && !entry.needsReview
    && !entry.detailError && Boolean(entry.releaseDate),
  ).slice(0, limit);
}

/** 把本轮正式确认依据同步到旧发布池；没有确认依据的旧对象直接移除。 */
export function reconcilePublicationPool(pool, eligible) {
  return pool.flatMap((game) => {
    const candidate = eligible.find((entry) =>
      (game.appid && entry.appid && String(game.appid) === String(entry.appid))
      || (game.sourceId && entry.sourceId && String(game.sourceId) === String(entry.sourceId)),
    );
    if (!candidate) return [];
    return [{
      ...game,
      sourceId: candidate.sourceId || game.sourceId,
      appid: candidate.appid || game.appid,
      isConfirmed3A: true,
      confirmation: candidate.confirmation,
    }];
  });
}

/** 逐项渲染报告：候选明确标为待审，确认项另列正式依据。 */
export function renderCandidateReport(report) {
  const lines = [`每日候选报告 ${report.generatedOn}`];
  for (const entry of [...report.candidates, ...report.excluded]) {
    const status = entry.decision === 'excluded' ? '排除' : entry.needsReview ? '待审' : entry.isConfirmed3A ? '已确认' : '待审';
    const priority = entry.priority == null ? '-' : entry.priority;
    const evidence = entry.confirmation ? `；确认依据：${entry.confirmation.confirmedBy}` : '';
    lines.push(`[${status}] ${entry.title}（${entry.sourceId}）｜优先级 ${priority}｜下载 ${entry.downloads}｜最大规格 ${entry.maxDownloadGb}GB｜${entry.reasons.join('；')}${evidence}`);
  }
  if (lines.length === 1) lines.push('本轮无候选。');
  return lines.join('\n');
}

/** 缺省允许尚无人工确认；已存在的文件损坏则必须阻止运行，避免静默丢确认依据。 */
export async function loadWhitelist({ file = config.paths.confirmed3A } = {}) {
  try {
    return parseWhitelist(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

/** 解析人工维护的 confirmed-3a.json；pending / false 不会进入正式白名单。 */
export function parseWhitelist(json) {
  const parsed = JSON.parse(json);
  const games = Array.isArray(parsed) ? parsed : parsed.games;
  if (!Array.isArray(games)) throw new TypeError('3A 白名单必须是数组或包含 games 数组的对象');
  return games
    .filter((game) => game && (game.confirmed === true || game.status === 'confirmed'))
    .map((game) => ({
      appid: text(game.appid),
      sourceId: text(game.sourceId),
      title: text(game.title),
      confirmedBy: text(game.confirmedBy ?? game.confirmation?.source ?? game.confirmation) || 'manual',
    }));
}
