// 候选报告：只统计与演算，不写任何仓库文件。
import { matchGame } from './games.js';
import { REQUIRED_MOD_FIELDS } from './quality.js';

// 与质量门同一份必填字段清单，避免两处各自维护。
export const REQUIRED_FIELDS = REQUIRED_MOD_FIELDS;

const percent = (part, total) => (total ? `${((part / total) * 100).toFixed(1)}%` : '0.0%');

/**
 * 把列表条目与详情合成候选报告。
 * details: Map<sourceId, { detail, error }>；未抓取或抓取失败的详情不计入候选。
 */
export function buildCandidateReport({
  source,
  listEntries = [],
  details = new Map(),
  gameIndex = [],
  aliases = {},
}) {
  const candidates = [];
  const unmatched = [];
  const detailFailed = [];
  let associated = 0;

  for (const entry of listEntries) {
    const match = matchGame({ gameName: entry.gameName, gameEname: entry.gameEname }, gameIndex, aliases);
    if (!match) {
      unmatched.push({ sourceId: entry.sourceId, title: entry.title, gameName: entry.gameName });
      continue;
    }
    associated += 1;
    const record = details.get(entry.sourceId);
    if (!record || record.error || !record.detail) {
      detailFailed.push({
        sourceId: entry.sourceId,
        title: entry.title,
        gameName: entry.gameName,
        error: record?.error ?? 'detail-not-fetched',
      });
      continue;
    }
    const detail = record.detail;
    const fields = {
      title: detail.title,
      game: match.slug,
      modAuthor: detail.modAuthor,
      sourceName: source.name,
      sourceUrl: detail.url,
      // 工单 02 只做候选：这里保留原始入口，白名单过滤留给工单 03。
      downloadLinks: detail.downloadEntries ?? [],
    };
    const missingFields = REQUIRED_FIELDS.filter((field) => {
      const value = fields[field];
      return !value || (Array.isArray(value) && value.length === 0);
    });
    candidates.push({
      ...entry,
      ...detail,
      game: match.slug,
      steamAppid: match.appid || '',
      gameTitle: match.title,
      matchedBy: match.matchedBy,
      ambiguous: match.ambiguous,
      fields,
      missingFields,
      complete: missingFields.length === 0,
    });
  }

  const scanned = listEntries.length;
  return {
    source,
    scanned,
    associated,
    associationRate: scanned ? associated / scanned : 0,
    candidateCount: candidates.length,
    candidates,
    unmatched,
    detailFailed,
    fieldCompleteness: {
      complete: candidates.filter((candidate) => candidate.complete).length,
      total: candidates.length,
      missing: candidates.flatMap((candidate) => candidate.missingFields),
    },
  };
}

/** 文本报告：候选数、字段完整度、关联已收录游戏成功率。 */
export function renderCandidateReport(report) {
  const lines = [
    `[mod-collector] 源 ${report.source.name}：扫描 ${report.scanned}，关联 ${report.associated}（${percent(report.associated, report.scanned)}），候选 ${report.candidateCount}，详情失败 ${report.detailFailed.length}`,
    `[mod-collector] 字段完整度 ${report.fieldCompleteness.complete}/${report.fieldCompleteness.total}`,
  ];
  for (const candidate of report.candidates) {
    const formats = [...new Set(candidate.downloadEntries.map((entry) => entry.label))].join(' / ') || '无';
    lines.push(
      `  - ${candidate.title} | 游戏 ${candidate.gameTitle}（${candidate.game}）| 作者 ${candidate.modAuthor || '缺失'} | 下载入口 ${candidate.downloadEntries.length}（${formats}）| ${candidate.complete ? '完整' : `缺 ${candidate.missingFields.join('、')}`}`,
    );
  }
  if (report.detailFailed.length) {
    lines.push(`[mod-collector] 详情失败：${report.detailFailed.map((item) => `${item.title}（${item.error}）`).join('；')}`);
  }
  if (report.unmatched.length) {
    const byGame = new Map();
    for (const item of report.unmatched) byGame.set(item.gameName, (byGame.get(item.gameName) ?? 0) + 1);
    lines.push(`[mod-collector] 未关联 ${report.unmatched.length}：${[...byGame.entries()].map(([game, count]) => `${game}×${count}`).join('，')}`);
  }
  return lines.join('\n');
}
