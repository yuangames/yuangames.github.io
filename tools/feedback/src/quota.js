// 反馈处理配额：每日最多 3 次采集触发，两次触发间隔至少 30 分钟（UTC 口径）。
// 判定与写入均为纯函数，IO 可注入，便于单测与工作流复用。
import fs from 'node:fs/promises';

export const QUOTA_STATE_PATH = 'tools/feedback/state.json';
export const DAILY_LIMIT = 3;
export const COOLDOWN_MS = 30 * 60 * 1000;
export const REASON_DAILY_LIMIT = 'daily-limit';
export const REASON_COOLDOWN = 'cooldown';

const COMMENT = '反馈处理配额：每日最多 3 次采集触发，30 分钟冷却';

export function emptyQuotaState() {
  return { comment: COMMENT, date: '', count: 0, lastTriggeredAt: '' };
}

function toDate(value) {
  if (value instanceof Date) return value;
  const time = typeof value === 'number' ? value : Date.parse(value);
  return new Date(Number.isFinite(time) ? time : Number.NaN);
}

export function utcDay(now) {
  const date = toDate(now);
  return date.toISOString().slice(0, 10);
}

function toCount(value) {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/**
 * 判断当前是否允许派发采集器。
 * @param {{date?: string, count?: number, lastTriggeredAt?: string}} state
 * @param {Date|number|string} now
 * @returns {{allowed: boolean, reason: 'daily-limit'|'cooldown'|null}}
 */
export function checkQuota(state, now) {
  const current = toDate(now);
  const today = utcDay(current);
  const dayCount = state?.date === today ? toCount(state.count) : 0;

  if (dayCount >= DAILY_LIMIT) {
    return { allowed: false, reason: REASON_DAILY_LIMIT };
  }

  const last = state?.lastTriggeredAt ? toDate(state.lastTriggeredAt) : null;
  if (last && current.getTime() - last.getTime() < COOLDOWN_MS) {
    return { allowed: false, reason: REASON_COOLDOWN };
  }

  return { allowed: true, reason: null };
}

/**
 * 记录一次实际派发：跨天重置计数，否则递增；始终刷新触发时间。
 * 返回新状态，不修改入参。
 */
export function recordTrigger(state, now) {
  const current = toDate(now);
  const today = utcDay(current);
  const previous = state ?? {};
  const sameDay = previous.date === today ? toCount(previous.count) : 0;

  return {
    ...emptyQuotaState(),
    ...previous,
    date: today,
    count: sameDay + 1,
    lastTriggeredAt: current.toISOString(),
  };
}

export async function loadQuotaState(io = {}) {
  const readFile = io.readFile ?? ((file) => fs.readFile(file, 'utf8'));
  try {
    const data = JSON.parse(await readFile(QUOTA_STATE_PATH, 'utf8'));
    return { ...emptyQuotaState(), ...data };
  } catch {
    return emptyQuotaState();
  }
}

export async function saveQuotaState(state, io = {}) {
  const writeFile =
    io.writeFile ?? ((file, content) => fs.writeFile(file, content, 'utf8'));
  await writeFile(QUOTA_STATE_PATH, `${JSON.stringify(state, null, 2)}\n`);
}
