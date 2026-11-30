import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { seedMapping, findAppIdByTitle } from '../src/seed.js';
import { upsertGames } from '../src/game-list.js';

const stateFileWith = async (games) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seed-'));
  const file = path.join(dir, 'state.json');
  await fs.writeFile(file, JSON.stringify({ games }), 'utf8');
  return file;
};

const detail = ({ name = 'Example', type = 'game', comingSoon = false, date = '2020-01-01', windows = true } = {}) => ({
  name,
  type,
  releaseDate: { date, comingSoon },
  platforms: { windows, mac: false, linux: false },
  genres: ['动作'],
  categories: [{ id: 2, description: '单人' }],
});

const emptyList = () => ({ comment: '', updatedAt: '', games: [] });
const fastSleep = async () => {};

test('回填 state 与 TOP 候选，按发售状态分流且跳过已收录', async () => {
  const stateFile = await stateFileWith({ 1: { slug: 'game-one' } });
  const mapping = {
    comment: '',
    updatedAt: '',
    games: [{ appid: '1', nameEn: 'One', nameCn: '一款', nameCnSource: 'steam' }],
  };
  const saved = {};
  const report = await seedMapping({
    stateFile,
    mapping,
    comingSoon: emptyList(),
    topEntries: [{ appid: '2', title: 'Two' }, { title: 'Unknown Game' }],
    findAppId: async (title) => (title === 'Unknown Game' ? '3' : null),
    fetchDetails: async (appid, language) => {
      if (appid === '2') return language === 'schinese' ? detail({ name: '二款' }) : detail({ name: 'Two' });
      if (appid === '3') return language === 'schinese'
        ? detail({ name: '三款', comingSoon: true })
        : detail({ name: 'Three', comingSoon: true });
      return null;
    },
    sleep: fastSleep,
    now: () => '2026-11-30',
    saveMain: async (data) => { saved.main = data; },
    saveSoon: async (data) => { saved.soon = data; },
  });

  assert.equal(report.skipped, 1);
  assert.equal(report.added, 1);
  assert.equal(report.soonAdded, 1);
  assert.deepEqual(report.unmatched, []);
  const two = saved.main.games.find((game) => game.appid === '2');
  assert.equal(two.nameEn, 'Two');
  assert.equal(two.nameCn, '二款');
  assert.equal(two.nameCnSource, 'steam');
  assert.equal(two.releaseDate, '2020-01-01');
  const three = saved.soon.games.find((game) => game.appid === '3');
  assert.equal(three.matchStatus, 'matched');
  assert.equal(three.releaseDate, '');
});

test('重复回填幂等，不新增也不覆盖已有中文名', async () => {
  const stateFile = await stateFileWith({ 1: { slug: 'game-one' } });
  const details = async (appid, language) =>
    appid === '1'
      ? (language === 'schinese' ? detail({ name: '新中文名' }) : detail({ name: 'One' }))
      : null;
  const first = await seedMapping({
    stateFile,
    mapping: emptyList(),
    comingSoon: emptyList(),
    topEntries: [],
    fetchDetails: details,
    sleep: fastSleep,
    now: () => '2026-11-30',
    saveMain: async () => {},
    saveSoon: async () => {},
  });
  assert.equal(first.added, 1);

  const mapping = upsertGames(emptyList(), [{ appid: '1', nameEn: 'One', nameCn: '原来的名字', nameCnSource: 'steam' }], { today: '2026-11-30' });
  let saved = 0;
  const second = await seedMapping({
    stateFile,
    mapping,
    comingSoon: emptyList(),
    topEntries: [],
    fetchDetails: details,
    sleep: fastSleep,
    now: () => '2026-12-01',
    saveMain: async () => { saved += 1; },
    saveSoon: async () => { saved += 1; },
  });
  assert.equal(second.skipped, 1);
  assert.equal(second.added, 0);
  assert.equal(saved, 0);
  assert.equal(mapping.games[0].nameCn, '原来的名字');
});

test('dry-run 只演算不写文件', async () => {
  const stateFile = await stateFileWith({ 1: {} });
  let saved = 0;
  const report = await seedMapping({
    stateFile,
    mapping: emptyList(),
    comingSoon: emptyList(),
    topEntries: [],
    fetchDetails: async (appid, language) => (language === 'schinese' ? detail() : detail({ name: 'Example' })),
    sleep: fastSleep,
    now: () => '2026-11-30',
    dryRun: true,
    saveMain: async () => { saved += 1; },
    saveSoon: async () => { saved += 1; },
  });
  assert.equal(report.added, 1);
  assert.equal(saved, 0);
});

test('非 Windows 与非游戏条目进入失败清单，不写映射', async () => {
  const stateFile = await stateFileWith({ 1: {}, 2: {} });
  const report = await seedMapping({
    stateFile,
    mapping: emptyList(),
    comingSoon: emptyList(),
    topEntries: [],
    fetchDetails: async (appid) => {
      if (appid === '1') return detail({ windows: false });
      return detail({ type: 'dlc' });
    },
    sleep: fastSleep,
    now: () => '2026-11-30',
    saveMain: async () => { throw new Error('不应写入'); },
    saveSoon: async () => { throw new Error('不应写入'); },
  });
  assert.equal(report.added, 0);
  assert.deepEqual(report.failed.map((item) => item.reason).sort(), ['not-a-game', 'not-windows']);
});

test('标题反查只接受归一化后完全相等的首条', async () => {
  const accept = await findAppIdByTitle('Elden Ring', {
    fetchJson: async () => ({ items: [{ id: 1245620, name: 'Elden Ring' }] }),
  });
  assert.equal(accept, '1245620');

  const reject = await findAppIdByTitle('Elden Ring', {
    fetchJson: async () => ({ items: [{ id: 1, name: 'Elden Ring Nightreign' }] }),
  });
  assert.equal(reject, null);

  const empty = await findAppIdByTitle('Nope', { fetchJson: async () => ({ items: [] }) });
  assert.equal(empty, null);
});