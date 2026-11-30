import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESULT_MARKER,
  parseFeedbackFields,
  resultSummary,
  sortFeedbackEntries,
  statusFromLabels,
  toFeedbackEntry,
} from '../src/lib/feedback-list.ts';

const body = `<!-- feedback-form:v1 -->
### 游戏            Factorio（异星工厂）
### 游戏 appid      526870
### 游戏页面        game-factorio
### 游戏英文名      Factorio
### 反馈类型        游戏资料
### 建议中文名
### 建议英文名
### 反馈内容        简介里的发售日写错了。`;

test('状态标签映射到处理状态，缺少状态标签时落在待处理', () => {
  assert.equal(statusFromLabels([{ name: 'feedback:done' }]), 'done');
  assert.equal(statusFromLabels(['feedback', 'feedback:processing']), 'processing');
  assert.equal(statusFromLabels(['feedback:failed']), 'failed');
  assert.equal(statusFromLabels(['feedback:skipped']), 'skipped');
  assert.equal(statusFromLabels(['feedback']), 'pending');
  assert.equal(statusFromLabels([]), 'pending');
});

test('同时存在完成与处理中标签时，完成优先', () => {
  assert.equal(
    statusFromLabels(['feedback:processing', 'feedback:done']),
    'done',
  );
});

test('从正文解析游戏名与反馈类型，不被“游戏 appid”等长标签混淆', () => {
  assert.deepEqual(parseFeedbackFields(body), {
    game: 'Factorio（异星工厂）',
    type: '游戏资料',
  });
});

test('正文缺少字段时返回空串，正文为空时同样返回空串', () => {
  assert.deepEqual(parseFeedbackFields('### 反馈类型        模组'), {
    game: '',
    type: '模组',
  });
  assert.deepEqual(parseFeedbackFields(null), { game: '', type: '' });
  assert.deepEqual(parseFeedbackFields(undefined), { game: '', type: '' });
});

test('取最新一条含结果前缀的评论，剥掉前缀作为摘要', () => {
  const comments = [
    { body: `${RESULT_MARKER}\n第一轮结果：页面已更新。`, created_at: '2026-11-01T00:00:00Z' },
    { body: '普通评论，没有前缀。', created_at: '2026-11-02T00:00:00Z' },
    { body: `${RESULT_MARKER}\n最终结果：映射已更新。`, created_at: '2026-11-03T00:00:00Z' },
  ];
  assert.equal(resultSummary(comments), '最终结果：映射已更新。');
});

test('没有含结果前缀的评论时摘要为空', () => {
  assert.equal(resultSummary([{ body: '还没处理完。', created_at: '2026-11-01T00:00:00Z' }]), null);
  assert.equal(resultSummary([]), null);
});

test('条目由 issue 与评论合成，游戏名缺失时回退到标题', () => {
  const entry = toFeedbackEntry(
    {
      number: 12,
      title: '[反馈] 游戏资料 · Factorio',
      body,
      html_url: 'https://github.com/yuangames/yuangames.github.io/issues/12',
      created_at: '2026-11-01T00:00:00Z',
      labels: [{ name: 'feedback:done' }],
    },
    [{ body: `${RESULT_MARKER}\n已更新。`, created_at: '2026-11-02T00:00:00Z' }],
  );
  assert.equal(entry.number, 12);
  assert.equal(entry.status, 'done');
  assert.equal(entry.game, 'Factorio（异星工厂）');
  assert.equal(entry.type, '游戏资料');
  assert.equal(entry.summary, '已更新。');
  assert.equal(
    entry.url,
    'https://github.com/yuangames/yuangames.github.io/issues/12',
  );
  assert.equal(entry.createdAt, '2026-11-01T00:00:00Z');
});

test('同一时间按 issue 号倒序，排序结果确定', () => {
  const make = (number, createdAt) =>
    toFeedbackEntry(
      {
        number,
        title: `[反馈] ${number}`,
        body: null,
        html_url: `https://github.com/yuangames/yuangames.github.io/issues/${number}`,
        created_at: createdAt,
        labels: [],
      },
      [],
    );
  const sorted = sortFeedbackEntries([
    make(2, '2026-11-01T00:00:00Z'),
    make(3, '2026-11-01T00:00:00Z'),
    make(1, '2026-11-02T00:00:00Z'),
  ]);
  assert.deepEqual(sorted.map((entry) => entry.number), [1, 3, 2]);
});

test('正文没有游戏名时用 issue 标题兜底，没有结果评论时摘要为空', () => {
  const entry = toFeedbackEntry(
    {
      number: 13,
      title: '[反馈] 站点问题 · 首页错位',
      body: '### 反馈类型        站点问题',
      html_url: 'https://github.com/yuangames/yuangames.github.io/issues/13',
      created_at: '2026-11-01T00:00:00Z',
      labels: ['feedback', 'feedback:processing'],
    },
    [],
  );
  assert.equal(entry.game, '[反馈] 站点问题 · 首页错位');
  assert.equal(entry.type, '站点问题');
  assert.equal(entry.status, 'processing');
  assert.equal(entry.summary, null);
});
