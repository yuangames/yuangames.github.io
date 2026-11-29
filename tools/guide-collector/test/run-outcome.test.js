// 运行结果判定：零发布与无可采集种子都必须非零退出，避免「绿跑空」。
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOutcome } from '../src/run-outcome.js';

test('计划了却零发布：失败', () => {
  const outcome = runOutcome({ planned: 3, published: 0, unseeded: 0 });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.code, 1);
});

test('没有可采集种子：失败', () => {
  const outcome = runOutcome({ planned: 0, published: 0, unseeded: 2 });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.code, 1);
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
