// 运行结果判定：计划了却零发布必须失败；种子池只剩未配来源的条目时按空闲成功退出。
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOutcome } from '../src/run-outcome.js';

test('计划了却零发布：失败', () => {
  const outcome = runOutcome({ planned: 3, published: 0, unseeded: 0 });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.code, 1);
  assert.equal(outcome.idle, false);
});

test('没有可采集种子：空闲成功', () => {
  const outcome = runOutcome({ planned: 0, published: 0, unseeded: 2 });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.code, 0);
  assert.equal(outcome.idle, true);
  assert.match(outcome.message, /待补充来源/);
});

test('连续空闲轮次计入文案', () => {
  const outcome = runOutcome({ planned: 0, published: 0, unseeded: 38, idleStreak: 2 });
  assert.equal(outcome.idle, true);
  assert.match(outcome.message, /连续 2 轮无产出/);
});

test('首次空闲不带轮次文案', () => {
  const outcome = runOutcome({ planned: 0, published: 0, unseeded: 5, idleStreak: 0 });
  assert.equal(outcome.idle, true);
  assert.doesNotMatch(outcome.message, /连续/);
});

test('全部发布完且没有未配来源种子：成功', () => {
  const outcome = runOutcome({ planned: 0, published: 0, unseeded: 0 });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.code, 0);
});

test('计划部分发布成功：成功', () => {
  const outcome = runOutcome({ planned: 3, published: 1, unseeded: 38 });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.code, 0);
});
