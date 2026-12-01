import test from 'node:test';
import assert from 'node:assert/strict';
import { collapseSeries, related } from '../src/lib/collections.ts';

const mk = (id, desk, { series = null, page = null, tags = [], date = '2026-01-01' } = {}) => ({
  id,
  href: `/${desk}/${id}/`,
  desk: { id: desk },
  data: { series, page, tags, date: new Date(date) },
});

test('同一系列的续页折叠为第一页并带上页数', () => {
  const items = [
    mk('g1', 'guides', { series: 'cyberpunk', page: 1 }),
    mk('g2', 'guides', { series: 'cyberpunk', page: 2 }),
    mk('x', 'games'),
  ];
  const folded = collapseSeries(items);
  assert.equal(folded.length, 2);
  assert.equal(folded[0].id, 'g1');
  assert.equal(folded[0].seriesPages, 2);
  assert.equal(folded[1].id, 'x');
});

test('不同栏目的同名系列不合并', () => {
  const items = [
    mk('a', 'guides', { series: 'same', page: 1 }),
    mk('b', 'mods', { series: 'same', page: 1 }),
  ];
  assert.equal(collapseSeries(items).length, 2);
});

test('相关阅读按标签双倍权重、同栏目次之', () => {
  const item = mk('me', 'games', { tags: ['rpg'] });
  const sameTagOtherDesk = mk('t1', 'guides', { tags: ['rpg'] });
  const sameDesk = mk('t2', 'games');
  const unrelated = mk('t3', 'mods');
  const ranked = related(item, [unrelated, sameDesk, sameTagOtherDesk], 2);
  assert.deepEqual(ranked.map((entry) => entry.id), ['t1', 't2']);
});
