// 选品池读取与字段校验。picks.json 是人工维护的种子表，采集器只读不改写（状态流转写在 state.json）。
import fs from 'node:fs/promises';
import { config } from './config.js';

export const PICK_STATUSES = ['pending', 'published', 'skipped'];

export const REQUIRED_FIELDS = ['title', 'series', 'steamAppid', 'gameSlug', 'priority', 'status'];

/** series 必须是小写 ASCII slug：同时充当路由段与文件名前缀，中文/大写/空格都会让路由挂掉。 */
export const SERIES_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function readPicks(file = config.paths.picksFile) {
  const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error('picks.json 顶层必须是数组');
  return parsed;
}

/** 单条记录体检：返回问题列表；空数组表示合格。 */
export function pickIssues(pick, index = 0) {
  const issues = [];
  for (const field of REQUIRED_FIELDS) {
    if (!(field in pick)) issues.push(`第 ${index + 1} 条缺少字段 ${field}`);
  }
  if (pick.title !== undefined && (typeof pick.title !== 'string' || !pick.title.trim())) {
    issues.push(`第 ${index + 1} 条 title 为空`);
  }
  if (pick.series !== undefined) {
    if (typeof pick.series !== 'string' || !SERIES_PATTERN.test(pick.series)) {
      issues.push(`第 ${index + 1} 条 series 不是合法 slug：${String(pick.series)}`);
    }
  }
  if (pick.gameSlug !== undefined && pick.gameSlug !== '' && !/^game-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pick.gameSlug)) {
    issues.push(`第 ${index + 1} 条 gameSlug 不是合法的 game- 前缀 slug：${String(pick.gameSlug)}`);
  }
  if (pick.steamAppid !== undefined && (!Number.isInteger(pick.steamAppid) || pick.steamAppid <= 0)) {
    issues.push(`第 ${index + 1} 条 steamAppid 必须是正整数`);
  }
  if (pick.priority !== undefined && (typeof pick.priority !== 'number' || !Number.isFinite(pick.priority))) {
    issues.push(`第 ${index + 1} 条 priority 必须是数字`);
  }
  if (pick.status !== undefined && !PICK_STATUSES.includes(pick.status)) {
    issues.push(`第 ${index + 1} 条 status 只能是 ${PICK_STATUSES.join(' | ')}`);
  }
  // 03 起为真实抓取预留的可选字段：写了就必须是已登记渠道；不写则按 sourceUrl 域名推断。
  if (pick.channel !== undefined && !config.sources.includes(pick.channel)) {
    issues.push(`第 ${index + 1} 条 channel 只能是 ${config.sources.join(' | ')}`);
  }
  if (
    pick.sourceUrl !== undefined &&
    (typeof pick.sourceUrl !== 'string' || !/^https?:\/\//i.test(pick.sourceUrl.trim()))
  ) {
    issues.push(`第 ${index + 1} 条 sourceUrl 必须是 http(s) URL`);
  }
  return issues;
}

/** 全表体检。系列 slug 唯一性也在这里卡：重了会让两个游戏抢同一条路由。 */
export function validatePicks(picks) {
  const issues = [];
  const seen = new Map();
  picks.forEach((pick, index) => {
    issues.push(...pickIssues(pick, index));
    if (typeof pick.series === 'string') {
      if (seen.has(pick.series)) {
        issues.push(`series ${pick.series} 重复（第 ${seen.get(pick.series) + 1} 与第 ${index + 1} 条）`);
      } else {
        seen.set(pick.series, index);
      }
    }
  });
  return issues;
}
