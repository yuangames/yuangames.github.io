// 离线单元测试：只覆盖选品、幂等去重与参数解析，不触网、不写仓库文件。
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectSeries } from '../src/plan.js';
import { normalizeUrl, isDuplicate, markPublished, markSkipped, emptyState } from '../src/state.js';
import { parseArgs, HELP_TEXT } from '../src/cli.js';
import { validatePicks, pickIssues, SERIES_PATTERN } from '../src/picks.js';
import { readPicks } from '../src/picks.js';
import { resolveChannel, pickEntryUrl } from '../src/channels/index.js';
import { config } from '../src/config.js';

const picks = [
  { title: 'A', series: 'a-game', steamAppid: 1, gameSlug: '', priority: 10, status: 'pending', channel: 'gamersky', sourceUrl: 'https://www.gamersky.com/handbook/a-game.shtml' },
  { title: 'B', series: 'b-game', steamAppid: 2, gameSlug: 'game-b', priority: 90, status: 'pending', channel: 'gamersky', sourceUrl: 'https://www.gamersky.com/handbook/b-game.shtml' },
  { title: 'C', series: 'c-game', steamAppid: 3, gameSlug: '', priority: 50, status: 'published', channel: 'gamersky', sourceUrl: 'https://www.gamersky.com/handbook/c-game.shtml' },
  { title: 'D', series: 'd-game', steamAppid: 4, gameSlug: '', priority: 95, status: 'skipped', channel: 'gamersky', sourceUrl: 'https://www.gamersky.com/handbook/d-game.shtml' },
];

test('selectSeries 按 priority 降序取 pending 中最高者，且受 limit 约束', () => {
  const { queue } = selectSeries({ picks, state: emptyState(), taken: new Set(), limit: 3 });
  assert.deepEqual(queue.map((item) => item.series), ['b-game', 'a-game']);
});

test('selectSeries 的 limit 默认取 GUIDES_LIMIT（默认 3）', () => {
  const many = Array.from({ length: 6 }, (_, i) => ({
    title: `T${i}`,
    series: `s-${i}`,
    steamAppid: i + 1,
    gameSlug: '',
    priority: 100 - i,
    status: 'pending',
    channel: 'gamersky',
    sourceUrl: `https://www.gamersky.com/handbook/s-${i}.shtml`,
  }));
  const { queue } = selectSeries({ picks: many, state: emptyState(), taken: new Set() });
  assert.equal(queue.length, 3);
  assert.deepEqual(queue.map((item) => item.series), ['s-0', 's-1', 's-2']);
});

test('--force 无视 priority 排序与 status，并标记 forced', () => {
  const { queue } = selectSeries({
    picks,
    state: emptyState(),
    taken: new Set(),
    limit: 3,
    forced: ['c-game', 'd-game'],
  });
  assert.deepEqual(queue.map((item) => item.series), ['c-game', 'd-game']);
  assert.ok(queue.every((item) => item.forced === true));
});

test('--force 点名已发布过的系列：忽略幂等去重，照常入队', () => {
  const state = emptyState();
  markPublished(state, { series: 'b-game', sourceUrl: 'https://gamersky.com/a/', pages: 5 });
  const { queue, skipped } = selectSeries({
    picks,
    state,
    taken: new Set(['b-game']),
    limit: 3,
    forced: ['b-game'],
  });
  assert.deepEqual(queue.map((item) => item.series), ['b-game']);
  assert.equal(queue[0].forced, true);
  assert.deepEqual(skipped, []);
});

test('--force 点名不存在的 slug：静默跳过，不影响其它条目', () => {
  const { queue, skipped } = selectSeries({
    picks,
    state: emptyState(),
    taken: new Set(),
    limit: 3,
    forced: ['nope-game', 'a-game'],
  });
  assert.deepEqual(queue.map((item) => item.series), ['a-game']);
  assert.deepEqual(skipped, []);
});

test('selectSeries 忽略未配来源的种子，且不让它们占用 limit', () => {
  const mixed = [
    { title: '未配来源', series: 'no-source', steamAppid: 9, gameSlug: '', priority: 100, status: 'pending' },
    { title: '已配来源', series: 'has-source', steamAppid: 8, gameSlug: '', priority: 90, status: 'pending', channel: 'gamersky', sourceUrl: 'https://www.gamersky.com/handbook/has-source.shtml' },
    { title: '另一个已配来源', series: 'has-source-2', steamAppid: 7, gameSlug: '', priority: 80, status: 'pending', channel: 'gamersky', sourceUrl: 'https://www.gamersky.com/handbook/has-source-2.shtml' },
  ];
  const { queue, skipped } = selectSeries({ picks: mixed, state: emptyState(), taken: new Set(), limit: 1 });
  assert.deepEqual(queue.map((item) => item.series), ['has-source']);
  const configSkip = skipped.find((item) => item.series === 'no-source');
  assert.equal(configSkip?.config, true);
  assert.equal(configSkip?.reason, 'no-channel');
});

test('isDuplicate 只拦已发布记录，跳过记录可被重试', () => {
  const state = emptyState();
  markSkipped(state, 'z-game', '质量门未通过');
  assert.equal(isDuplicate({ series: 'z-game', sourceUrl: '' }, state, new Set()), false);
  markPublished(state, {
    series: 'p-game',
    sourceUrl: 'https://www.gamersky.com/a/',
    pages: 2,
    publishedAt: '2026-11-29',
  });
  assert.equal(isDuplicate({ series: 'p-game', sourceUrl: '' }, state, new Set()), true);
});

test('幂等：state 里已有该系列时不重复发布', () => {
  const state = emptyState();
  markPublished(state, { series: 'b-game', sourceUrl: 'https://gamersky.com/a/', pages: 5 });
  const { queue, skipped } = selectSeries({ picks, state, taken: new Set(), limit: 3 });
  assert.deepEqual(queue.map((item) => item.series), ['a-game']);
  assert.deepEqual(skipped.map((item) => item.series), ['b-game']);
});

test('幂等：已占用文件名参与去重（第 1 页与任意续页 slug）', () => {
  // 无 state 记录时也要靠 taken 命中：第 1 页 <series>.md、历史 <series>-1、任意续页 -<n>。
  for (const occupied of ['b-game', 'b-game-1', 'b-game-2', 'b-game-7']) {
    const { queue } = selectSeries({
      picks,
      state: emptyState(),
      taken: new Set([occupied]),
      limit: 3,
    });
    assert.deepEqual(
      queue.map((item) => item.series),
      ['a-game'],
      `占用 ${occupied} 时应跳过 b-game`,
    );
  }
});

test('幂等：state 记录里的各续页 slug 也参与去重', () => {
  const state = emptyState();
  markPublished(state, {
    series: 'b-game',
    sourceUrl: 'https://gamersky.com/a/',
    pages: [
      { page: 1, sourceUrl: 'https://gamersky.com/a/', splitMode: 'source-page' },
      { page: 2, sourceUrl: 'https://gamersky.com/a_2.shtml', splitMode: 'source-page' },
    ],
  });
  // 清空被占用的第 1 页文件名，只留续页占用：仍应判定重复。
  const taken = new Set(['b-game-2']);
  const { queue } = selectSeries({ picks, state, taken, limit: 3 });
  assert.deepEqual(queue.map((item) => item.series), ['a-game']);
});

test('state.pages[] 新形态也能枚举续页 slug', () => {
  const state = emptyState();
  markPublished(state, {
    series: 'b-game',
    sourceUrl: 'https://gamersky.com/a/',
    pages: [
      { page: 1, sourceUrl: 'https://gamersky.com/a/' },
      { page: 2, sourceUrl: 'https://gamersky.com/a_2.shtml' },
      { page: 3, sourceUrl: 'https://gamersky.com/a_3.shtml' },
    ],
  });
  const taken = new Set(['b-game-3']);
  const { queue } = selectSeries({ picks, state, taken, limit: 3 });
  assert.deepEqual(queue.map((item) => item.series), ['a-game']);
});

test('归一化 URL 后同一篇文章算重复', () => {
  const state = emptyState();
  markPublished(state, { series: 'x', sourceUrl: 'https://www.gamersky.com/a/?utm_source=feed#top' });
  assert.equal(
    isDuplicate({ series: 'y', sourceUrl: 'https://gamersky.com/a/' }, state),
    true,
  );
  assert.equal(isDuplicate({ series: 'y', sourceUrl: 'https://3dmgame.com/b/' }, state), false);
});

test('normalizeUrl 处理非法输入', () => {
  assert.equal(normalizeUrl(undefined), '');
  assert.equal(normalizeUrl('   '), '');
  assert.equal(normalizeUrl('not a url'), 'notaurl');
});

test('markSkipped 记录原因且不覆盖 publishedAt', () => {
  const state = emptyState();
  markSkipped(state, 'z-game', '质量门未通过');
  assert.equal(state.series['z-game'].skippedReason, '质量门未通过');
  assert.equal(state.series['z-game'].pages, 0);
});

test('markPublished 记录 ADR-0003 追溯字段：fetchedAt / authorization / pages[]', () => {
  const state = emptyState();
  const record = markPublished(state, {
    series: 'elden-ring',
    sourceUrl: 'https://gamersky.com/a/',
    contentHash: 'hash',
    pages: 7,
    forced: true,
    publishedAt: '2026-11-28',
    fetchedAt: '2026-11-28T09:00:00.000Z',
    authorization: 'manual-review',
    pageRecords: [
      { page: 1, sourceUrl: 'https://gamersky.com/a/', splitMode: 'source-page' },
      { page: 2, sourceUrl: 'https://gamersky.com/a_2.shtml', splitMode: 'source-page' },
    ],
  });
  // 兼容旧调用：只给数字页数也能正常写记录。
  assert.equal(record.fetchedAt, '2026-11-28T09:00:00.000Z');
  assert.equal(record.authorization, 'manual-review');
  assert.deepEqual(record.pages, [
    { page: 1, sourceUrl: 'https://gamersky.com/a/', splitMode: 'source-page' },
    { page: 2, sourceUrl: 'https://gamersky.com/a_2.shtml', splitMode: 'source-page' },
  ]);
  // 旧记录缺字段时 loadState + markSkipped/markPublished 都不报错，也不补造数据。
  const legacy = { version: 1, series: { old: { sourceUrl: 'https://x.com/a', pages: 3 } } };
  markSkipped(legacy, 'old', '门禁不过');
  assert.equal(legacy.series.old.pages, 3);
  assert.equal(legacy.series.old.fetchedAt, null);
  assert.equal(legacy.series.old.skippedReason, '门禁不过');
});

test('markPublished 覆盖跳过记录里的空 sourceUrl / contentHash', () => {
  const state = emptyState();
  markSkipped(state, 'z-game', '未知渠道', { sourceUrl: '' });
  markPublished(state, { series: 'z-game', sourceUrl: 'https://www.gamersky.com/a/', contentHash: 'hash', pages: 2, publishedAt: '2026-11-29' });
  assert.equal(state.series['z-game'].sourceUrl, 'https://gamersky.com/a');
  assert.equal(state.series['z-game'].contentHash, 'hash');
  assert.equal(state.series['z-game'].publishedAt, '2026-11-29');
});

test('parseArgs 解析 --dry-run 与 --force 列表', () => {
  const options = parseArgs(['--dry-run', '--force', 'a,b', '--force=c']);
  assert.equal(options.dryRun, true);
  assert.deepEqual(options.force, ['a', 'b', 'c']);
  assert.equal(parseArgs([]).dryRun, false);
  assert.deepEqual(parseArgs(['--force=elden-ring']).force, ['elden-ring']);
  assert.equal(parseArgs(['--help']).help, true);
});

test('parseArgs 对缺失值与未知参数报错/收集', () => {
  assert.throws(() => parseArgs(['--force']), /--force/);
  assert.throws(() => parseArgs(['--limit', '0']), /--limit/);
  assert.deepEqual(parseArgs(['--nope']).unknown, ['--nope']);
});

test('SERIES_PATTERN 只接受小写 ASCII slug', () => {
  assert.match('elden-ring', SERIES_PATTERN);
  assert.doesNotMatch('Elden-Ring', SERIES_PATTERN);
  assert.doesNotMatch('艾尔登法环', SERIES_PATTERN);
  assert.doesNotMatch('elden_ring', SERIES_PATTERN);
});

test('pickIssues 校验字段完整性', () => {
  assert.deepEqual(pickIssues({}), [
    '第 1 条缺少字段 title',
    '第 1 条缺少字段 series',
    '第 1 条缺少字段 steamAppid',
    '第 1 条缺少字段 gameSlug',
    '第 1 条缺少字段 priority',
    '第 1 条缺少字段 status',
  ]);
  assert.deepEqual(
    pickIssues({ title: 'X', series: 'bad slug', steamAppid: -1, gameSlug: 'nope', priority: 'high', status: 'todo' }),
    [
      '第 1 条 series 不是合法 slug：bad slug',
      '第 1 条 gameSlug 不是合法的 game- 前缀 slug：nope',
      '第 1 条 steamAppid 必须是正整数',
      '第 1 条 priority 必须是数字',
      '第 1 条 status 只能是 pending | published | skipped',
    ],
  );
  assert.deepEqual(
    pickIssues({ title: 'X', series: 'ok', steamAppid: 1, gameSlug: '', priority: 1, status: 'pending' }),
    [],
  );
});

test('picks.json 种子：字段齐备、slug 合法、series 唯一', async () => {
  const seeded = await readPicks();
  assert.ok(seeded.length >= 40, `种子只有 ${seeded.length} 条`);
  const issues = validatePicks(seeded);
  assert.deepEqual(issues, []);
  for (const required of ['title', 'series', 'steamAppid', 'gameSlug', 'priority', 'status']) {
    for (const pick of seeded) assert.ok(required in pick, `${pick.series} 缺 ${required}`);
  }
  // 必含作品点名。
  for (const name of ['艾尔登法环', '博德之门 3', '黑神话：悟空', '赛博朋克 2077', '荒野大镖客：救赎 2', '战神 (2018)', '只狼：影逝二度']) {
    assert.ok(seeded.some((pick) => pick.title === name), `缺少 ${name}`);
  }
});

test('picks.json 已配来源的种子渠道与入口可解析', async () => {
  const seeded = await readPicks();
  const withSource = seeded.filter((pick) => pick.sourceUrl || pick.channel);
  assert.ok(withSource.length >= 2, `只有 ${withSource.length} 个种子配了来源`);
  for (const pick of withSource) {
    assert.doesNotThrow(() => resolveChannel(pick), `${pick.series} 渠道无法解析`);
    assert.ok(pickEntryUrl(pick), `${pick.series} 缺入口 URL`);
  }
});

test('config 路径指向仓库内的 articles / assets / state / picks', () => {
  assert.match(config.paths.articles, /workbuddy[\\/]src[\\/]content[\\/]articles$/);
  assert.match(config.paths.assets, /workbuddy[\\/]src[\\/]assets[\\/]guides$/);
  assert.match(config.paths.stateFile, /guide-collector[\\/]state\.json$/);
  assert.match(config.paths.picksFile, /guide-collector[\\/]data[\\/]picks\.json$/);
});
