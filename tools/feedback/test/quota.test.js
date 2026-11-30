import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DAILY_LIMIT,
  COOLDOWN_MS,
  REASON_DAILY_LIMIT,
  REASON_COOLDOWN,
  QUOTA_STATE_PATH,
  emptyQuotaState,
  checkQuota,
  recordTrigger,
  loadQuotaState,
  saveQuotaState,
} from '../src/quota.js';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);
const at = (ms) => new Date(ms).toISOString();

test('配额常量与规格一致', () => {
  assert.equal(DAILY_LIMIT, 3);
  assert.equal(COOLDOWN_MS, 30 * 60 * 1000);
  assert.equal(QUOTA_STATE_PATH, 'tools/feedback/state.json');
});

test('空状态允许首次触发', () => {
  assert.deepEqual(checkQuota(emptyQuotaState(), T0), { allowed: true, reason: null });
});

test('同一 UTC 日最多 3 次触发', () => {
  let state = emptyQuotaState();
  let now = T0;
  for (let index = 0; index < DAILY_LIMIT; index += 1) {
    assert.equal(checkQuota(state, now).allowed, true);
    state = recordTrigger(state, now);
    now += COOLDOWN_MS + 1000;
  }
  assert.equal(state.count, DAILY_LIMIT);
  assert.deepEqual(checkQuota(state, now), {
    allowed: false,
    reason: REASON_DAILY_LIMIT,
  });
});

test('跨 UTC 日重置计数', () => {
  let state = emptyQuotaState();
  for (let index = 0; index < DAILY_LIMIT; index += 1) {
    state = recordTrigger(state, T0);
  }
  const nextDay = Date.UTC(2026, 11, 1, 12, 0, 0);
  assert.equal(checkQuota(state, nextDay).allowed, true);
  state = recordTrigger(state, nextDay);
  assert.equal(state.count, 1);
  assert.equal(state.date, '2026-12-01');
});

test('30 分钟冷却：第 29 分钟拒绝，第 30 分钟允许', () => {
  let state = recordTrigger(emptyQuotaState(), T0);
  assert.deepEqual(checkQuota(state, T0 + COOLDOWN_MS - 1000), {
    allowed: false,
    reason: REASON_COOLDOWN,
  });
  assert.equal(checkQuota(state, T0 + COOLDOWN_MS).allowed, true);
});

test('跨天后冷却不再阻塞', () => {
  let state = recordTrigger(emptyQuotaState(), T0);
  state = recordTrigger(state, T0 + COOLDOWN_MS);
  const nextDay = Date.UTC(2026, 11, 1, 0, 0, 0);
  assert.equal(checkQuota(state, nextDay).allowed, true);
});

test('每日上限优先于冷却原因', () => {
  let state = emptyQuotaState();
  let now = T0;
  for (let index = 0; index < DAILY_LIMIT; index += 1) {
    state = recordTrigger(state, now);
    now += COOLDOWN_MS + 1000;
  }
  assert.deepEqual(checkQuota(state, now + 1), {
    allowed: false,
    reason: REASON_DAILY_LIMIT,
  });
});

test('recordTrigger 记录日期、计数与触发时间', () => {
  const state = recordTrigger(emptyQuotaState(), T0);
  assert.equal(state.date, '2026-11-30');
  assert.equal(state.count, 1);
  assert.equal(state.lastTriggeredAt, at(T0));
  assert.equal(state.comment, '反馈处理配额：每日最多 3 次采集触发，30 分钟冷却');
});

test('recordTrigger 跨天从 1 重新计数', () => {
  let state = recordTrigger(emptyQuotaState(), T0);
  state = recordTrigger(state, T0 + COOLDOWN_MS);
  assert.equal(state.count, 2);
  const next = recordTrigger(state, Date.UTC(2026, 11, 1, 0, 0, 0));
  assert.equal(next.count, 1);
});

test('陈旧日期视为当日计数为 0', () => {
  const state = { date: '2026-01-01', count: 3, lastTriggeredAt: '' };
  assert.equal(checkQuota(state, T0).allowed, true);
});

test('loadQuotaState 缺文件时返回默认状态', async () => {
  const state = await loadQuotaState({
    readFile: async () => {
      throw new Error('ENOENT');
    },
  });
  assert.deepEqual(state, emptyQuotaState());
});

test('loadQuotaState 读取并合并已存状态', async () => {
  const stored = { date: '2026-11-30', count: 2, lastTriggeredAt: at(T0) };
  const state = await loadQuotaState({
    readFile: async (file) => {
      assert.equal(file, QUOTA_STATE_PATH);
      return JSON.stringify(stored);
    },
  });
  assert.deepEqual(state, { ...emptyQuotaState(), ...stored });
});

test('saveQuotaState 以 injectable IO 写 JSON', async () => {
  const written = [];
  await saveQuotaState(emptyQuotaState(), {
    writeFile: async (file, content) => {
      written.push([file, content]);
    },
  });
  assert.equal(written.length, 1);
  assert.equal(written[0][0], QUOTA_STATE_PATH);
  assert.deepEqual(JSON.parse(written[0][1]), emptyQuotaState());
});
