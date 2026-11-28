import test from 'node:test';
import assert from 'node:assert/strict';
import { gameClassification } from '../src/lib/game-meta.ts';

test('基础资料页区分正式 3A 与 3A 候选', () => {
  assert.equal(gameClassification({ platforms: ['PC'], isConfirmed3A: true }), 'PC · 3A');
  assert.equal(gameClassification({ platforms: ['PC'], isConfirmed3A: false }), 'PC · 3A 候选');
});

test('旧文章缺少确认字段时沿用标签，且不补出空分类', () => {
  assert.equal(gameClassification({ platforms: ['PC'], tags: ['3A'] }), 'PC · 3A');
  assert.equal(gameClassification({ platforms: ['PC'], tags: ['3A 候选'] }), 'PC · 3A 候选');
  assert.equal(gameClassification({ platforms: ['PC'], tags: ['角色扮演'] }), undefined);
  assert.equal(gameClassification({ platforms: ['Windows'], isConfirmed3A: true }), undefined);
});
