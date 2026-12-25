import test from 'node:test';
import assert from 'node:assert/strict';
import { updateMapping } from '../src/mapping.js';
import { nameKey } from '../src/namemap.js';

const entry = (overrides = {}) => ({
  appid: '1',
  nameEn: 'One',
  nameCn: '一款',
  nameCnSource: 'steam',
  releaseDate: '2020-01-01',
  platforms: ['Windows'],
  genres: [],
  categories: [],
  singlePlayer: true,
  gamerskyUrl: '',
  delisted: false,
  updatedAt: '2026-11-30',
  ...overrides,
});

const detail = ({ name = 'Example', comingSoon = false, date = '2020-01-01' } = {}) => ({
  name,
  type: 'game',
  releaseDate: { date, comingSoon },
  platforms: { windows: true, mac: false, linux: false },
  genres: [],
  categories: [{ id: 2, description: '单人' }],
});

const emptyList = () => ({ comment: '', updatedAt: '', games: [] });
const noSleep = async () => {};
const emptySteam = async () => ({ entries: [], excluded: [] });
const emptyGamersky = async () => ({ main: [], comingSoon: [], pending: [], unmatched: [] });

test('每日合并 Steam 与游民，补英文名并把游民名写入待核对区', async () => {
  const nameTable = { pending: {} };
  const saved = {};
  const report = await updateMapping({
    mapping: emptyList(),
    comingSoon: emptyList(),
    nameTable,
    today: '2026-11-30',
    sleep: noSleep,
    fetchText: async () => '<html/>',
    fetchDetails: async () => detail({ name: 'Three' }),
    steamCollector: async () => ({
      entries: [entry({ appid: '2', nameEn: 'Two', nameCn: '二款' })],
      excluded: [],
    }),
    gamerskyCollector: async () => ({
      main: [entry({ appid: '3', nameEn: '', nameCn: '三款', nameCnSource: 'gamersky', gamerskyUrl: 'https://www.gamersky.com/z/three/' })],
      comingSoon: [entry({ appid: '4', nameEn: '', nameCn: '四款', nameCnSource: 'gamersky', matchStatus: 'matched' })],
      pending: [{ appid: '3', nameEn: 'Three', nameCn: '三款' }],
      unmatched: [{ nameCn: '无主之影' }],
    }),
    saveMain: async (data) => { saved.main = data; },
    saveSoon: async (data) => { saved.soon = data; },
  });

  assert.equal(report.ok, true);
  assert.equal(report.added, 2);
  assert.equal(report.soonAdded, 0);
  assert.equal(report.pendingAdded, 1);
  assert.equal(report.unmatched, 1);
  assert.equal(saved.main.games.find((game) => game.appid === '3').nameEn, 'Three');
  assert.equal(nameTable.pending[nameKey('Three')], '三款');
  // 观察名单里的已发售条目会晋升进主映射，并从 coming-soon 移除。
  assert.equal(report.promoted, 1);
  assert.ok(saved.main.games.some((game) => game.appid === '4'));
  assert.equal(saved.soon.games.length, 0);
});

test('游民快照失败时记录原因，Steam 结果照常写入', async () => {
  const saved = {};
  const report = await updateMapping({
    mapping: emptyList(),
    comingSoon: emptyList(),
    nameTable: { pending: {} },
    today: '2026-11-30',
    sleep: noSleep,
    fetchText: async () => '<html/>',
    steamCollector: async () => ({ entries: [entry({ appid: '2' })], excluded: [] }),
    gamerskyCollector: async () => { throw new Error('热榜解析为空'); },
    saveMain: async (data) => { saved.main = data; },
    saveSoon: async () => {},
  });

  assert.equal(report.ok, false);
  assert.equal(report.added, 1);
  assert.deepEqual(report.errors, [{ stage: 'gamersky', reason: '热榜解析为空' }]);
  assert.equal(saved.main.games.length, 1);
});

test('只回补超过刷新窗口的条目，新条目不动', async () => {
  const mapping = {
    comment: '',
    updatedAt: '2026-11-01',
    games: [
      entry({ appid: '1', nameEn: 'Old One', nameCn: '旧一款', updatedAt: '2026-10-01' }),
      entry({ appid: '2', nameEn: 'Fresh One', nameCn: '新一款', updatedAt: '2026-11-29' }),
    ],
  };
  const refreshedAppids = [];
  const saved = {};
  const report = await updateMapping({
    mapping,
    comingSoon: emptyList(),
    nameTable: { pending: {} },
    today: '2026-11-30',
    sleep: noSleep,
    fetchText: async () => '<html/>',
    fetchDetails: async (appid, language) => {
      refreshedAppids.push(`${appid}:${language}`);
      return detail({ name: appid === '1' ? 'Renamed One' : 'Fresh One' });
    },
    steamCollector: emptySteam,
    gamerskyCollector: emptyGamersky,
    saveMain: async (data) => { saved.main = data; },
    saveSoon: async () => {},
  });

  assert.equal(report.refreshed, 1);
  assert.deepEqual(refreshedAppids, ['1:schinese', '1:english']);
  const after = saved.main.games.find((game) => game.appid === '1');
  assert.equal(after.nameEn, 'Renamed One');
  assert.equal(after.updatedAt, '2026-11-30');
  assert.equal(saved.main.games.find((game) => game.appid === '2').updatedAt, '2026-11-29');
});

test('dry-run 只演算不保存', async () => {
  let saves = 0;
  const report = await updateMapping({
    mapping: emptyList(),
    comingSoon: emptyList(),
    nameTable: { pending: {} },
    today: '2026-11-30',
    dryRun: true,
    sleep: noSleep,
    fetchText: async () => '<html/>',
    steamCollector: async () => ({ entries: [entry({ appid: '2' })], excluded: [] }),
    gamerskyCollector: emptyGamersky,
    saveMain: async () => { saves += 1; },
    saveSoon: async () => { saves += 1; },
  });
  assert.equal(report.added, 1);
  assert.equal(saves, 0);
});

test('回补时两次都无有效数据视为已下架', async () => {
  const saved = {};
  const report = await updateMapping({
    mapping: {
      comment: '',
      updatedAt: '2026-11-01',
      games: [entry({ appid: '1', updatedAt: '2026-10-01' })],
    },
    comingSoon: emptyList(),
    nameTable: { pending: {} },
    today: '2026-11-30',
    sleep: noSleep,
    fetchText: async () => '<html/>',
    fetchDetails: async () => null,
    steamCollector: emptySteam,
    gamerskyCollector: emptyGamersky,
    saveMain: async (data) => { saved.main = data; },
    saveSoon: async () => {},
  });
  assert.equal(report.refreshed, 1);
  assert.equal(saved.main.games[0].delisted, true);
  assert.equal(saved.main.games[0].nameEn, 'One');
});

test('同一天重复运行不产生 diff', async () => {
  const steamCollector = async () => ({ entries: [entry({ appid: '2', nameEn: 'Two', nameCn: '二款' })], excluded: [] });
  const run = async (mapping) => {
    let saved;
    await updateMapping({
      mapping,
      comingSoon: emptyList(),
      nameTable: { pending: {} },
      today: '2026-11-30',
      sleep: noSleep,
      fetchText: async () => '<html/>',
      steamCollector,
      gamerskyCollector: emptyGamersky,
      saveMain: async (data) => { saved = data; },
      saveSoon: async () => {},
    });
    return saved;
  };
  const first = await run(emptyList());
  const second = await run(first);
  assert.equal(JSON.stringify(second), JSON.stringify(first));
});

test('回补连续 429 时提前中止本轮，剩余条目留下一轮处理', async () => {
  const mapping = {
    comment: '',
    updatedAt: '2026-11-01',
    games: ['1', '2', '3', '4', '5'].map((appid) => entry({ appid, updatedAt: '2026-11-01' })),
  };
  let calls = 0;
  const report = await updateMapping({
    mapping,
    comingSoon: emptyList(),
    nameTable: { pending: {} },
    today: '2026-11-30',
    sleep: noSleep,
    refreshAfterDays: 0,
    refreshLimit: 10,
    fetchText: async () => '<html/>',
    fetchDetails: async () => {
      calls += 1;
      if (calls <= 3) throw new Error('HTTP 429 for appdetails');
      return detail({ name: 'Ok' });
    },
    steamCollector: emptySteam,
    gamerskyCollector: emptyGamersky,
    saveMain: async () => {},
    saveSoon: async () => {},
  });
  assert.equal(calls, 3);
  assert.equal(report.refreshed, 0);
  assert.equal(report.errors.length, 3);
  assert.ok(report.errors.every((item) => /429/.test(item.reason)));
});

test('回补请求间隔带随机抖动，避免固定节奏被限流', async () => {
  const mapping = {
    comment: '',
    updatedAt: '2026-11-01',
    games: [entry({ appid: '1', updatedAt: '2026-11-01' })],
  };
  const waits = [];
  await updateMapping({
    mapping,
    comingSoon: emptyList(),
    nameTable: { pending: {} },
    today: '2026-11-30',
    sleep: async (ms) => { waits.push(ms); },
    refreshAfterDays: 0,
    refreshLimit: 5,
    intervalMs: 1000,
    jitterMs: 300,
    random: () => 0.5,
    fetchText: async () => '<html/>',
    fetchDetails: async () => detail({ name: 'Ok' }),
    steamCollector: emptySteam,
    gamerskyCollector: emptyGamersky,
    saveMain: async () => {},
    saveSoon: async () => {},
  });
  assert.ok(waits.length >= 1, '回补应产生请求间隔');
  assert.ok(waits.every((ms) => ms >= 1000 && ms <= 1300), JSON.stringify(waits));
  assert.ok(waits.includes(1150), JSON.stringify(waits));
});
test('反馈 appid 不在映射时按 appid 直查 Steam 并补入主映射', async () => {
  const saved = {};
  const report = await updateMapping({
    mapping: emptyList(),
    comingSoon: emptyList(),
    nameTable: { pending: {} },
    today: '2026-11-30',
    sleep: noSleep,
    fetchText: async () => '<html/>',
    fetchDetails: async (_appid, language) => detail({ name: language === 'schinese' ? '赛博朋克 2077' : 'Cyberpunk 2077' }),
    steamCollector: emptySteam,
    gamerskyCollector: emptyGamersky,
    feedbackAppid: '1091500',
    saveMain: async (data) => { saved.main = data; },
    saveSoon: async () => {},
  });
  assert.equal(report.ok, true);
  assert.equal(report.feedbackAdded, 1);
  assert.equal(saved.main.games.length, 1);
  assert.equal(saved.main.games[0].appid, '1091500');
  assert.equal(saved.main.games[0].nameCn, '赛博朋克 2077');
  assert.equal(saved.main.games[0].nameEn, 'Cyberpunk 2077');
});
