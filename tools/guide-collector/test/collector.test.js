// 离线单元测试：只覆盖选品、幂等去重与参数解析，不触网、不写仓库文件。
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectSeries } from '../src/plan.js';
import { normalizeUrl, isDuplicate, markPublished, markSkipped, emptyState } from '../src/state.js';
import { parseArgs, HELP_TEXT } from '../src/cli.js';
import { validatePicks, pickIssues, SERIES_PATTERN } from '../src/picks.js';
import { readPicks } from '../src/picks.js';
import { config } from '../src/config.js';

const picks = [
  { title: 'A', series: 'a-game', steamAppid: 1, gameSlug: '', priority: 10, status: 'pending' },
  { title: 'B', series: 'b-game', steamAppid: 2, gameSlug: 'game-b', priority: 90, status: 'pending' },
  { title: 'C', series: 'c-game', steamAppid: 3, gameSlug: '', priority: 50, status: 'published' },
  { title: 'D', series: 'd-game', steamAppid: 4, gameSlug: '', priority: 95, status: 'skipped' },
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

test('幂等：state 里已有该系列时不重复发布', () => {
  const state = emptyState();
  markPublished(state, { series: 'b-game', sourceUrl: 'https://gamersky.com/a/', pages: 5 });
  const { queue, skipped } = selectSeries({ picks, state, taken: new Set(), limit: 3 });
  assert.deepEqual(queue.map((item) => item.series), ['a-game']);
  assert.deepEqual(skipped.map((item) => item.series), ['b-game']);
});

test('幂等：已占用文件名参与去重', () => {
  const taken = new Set(['b-game-1']);
  const { queue } = selectSeries({ picks, state: emptyState(), taken, limit: 3 });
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

test('config 路径指向仓库内的 articles / assets / state / picks', () => {
  assert.match(config.paths.articles, /workbuddy[\\/]src[\\/]content[\\/]articles$/);
  assert.match(config.paths.assets, /workbuddy[\\/]src[\\/]assets[\\/]guides$/);
  assert.match(config.paths.stateFile, /guide-collector[\\/]state\.json$/);
  assert.match(config.paths.picksFile, /guide-collector[\\/]data[\\/]picks\.json$/);
});
