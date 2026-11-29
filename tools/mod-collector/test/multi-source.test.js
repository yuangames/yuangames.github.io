import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { runRound } from '../src/index.js';
import { emptyState } from '../src/state.js';

const here = import.meta.dirname;
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'ali213', name), 'utf8');

async function temporaryDirs(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-round-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return {
    articlesDir: path.join(root, 'articles'),
    assetsDir: path.join(root, 'assets'),
    stateFile: path.join(root, 'state.json'),
  };
}

test('单源失败只记录并跳过，不阻断整轮其他源', async (t) => {
  const dirs = await temporaryDirs(t);
  const listHtml = await fixture('list.html');
  const detailHtml = await fixture('detail.html');
  const logs = [];
  const { outcomes, failed } = await runRound({
    sources: [
      { id: '3dmgame', name: '3DM MOD站', adapter: '3dmgame' },
      { id: 'ali213', name: '游侠网', adapter: 'ali213' },
    ],
    window: 5,
    limit: 10,
    dryRun: true,
    gameIndex: [],
    aliases: {},
    fetchJson: async () => { throw new Error('3DM 网络故障'); },
    fetchText: async (url) => {
      if (url.includes('class16_1.html')) return listHtml;
      if (url.includes('/showpatch/')) return detailHtml;
      return '';
    },
    sleep: async () => {},
    stdout: (line) => logs.push(line),
    today: '2026-11-29',
    ...dirs,
  });

  assert.equal(failed, 1);
  assert.equal(outcomes.length, 2);
  assert.equal(outcomes[0].ok, false);
  assert.equal(outcomes[0].source.id, '3dmgame');
  assert.match(outcomes[0].error, /3DM 网络故障/);
  assert.equal(outcomes[1].ok, true);
  assert.equal(outcomes[1].source.id, 'ali213');
  assert.match(logs.join('\n'), /3DM MOD站 采集失败，已跳过/);
});

test('三级综合源整轮：游民星空失败只记录，3DM 与游侠继续', async (t) => {
  const dirs = await temporaryDirs(t);
  const listHtml = await fixture('list.html');
  const detailHtml = await fixture('detail.html');
  const logs = [];
  const { outcomes, failed } = await runRound({
    sources: [
      { id: '3dmgame', name: '3DM MOD站', adapter: '3dmgame' },
      { id: 'ali213', name: '游侠网', adapter: 'ali213' },
      { id: 'gamersky', name: '游民星空', adapter: 'gamersky' },
    ],
    window: 5,
    limit: 10,
    dryRun: true,
    gameIndex: [],
    aliases: {},
    fetchJson: async () => { throw new Error('3DM 网络故障'); },
    fetchText: async (url) => {
      if (url.includes('gamersky.com')) throw new Error('游民网络故障');
      if (url.includes('class16_1.html')) return listHtml;
      if (url.includes('/showpatch/')) return detailHtml;
      return '';
    },
    sleep: async () => {},
    stdout: (line) => logs.push(line),
    today: '2026-11-29',
    ...dirs,
  });

  assert.equal(failed, 2);
  assert.equal(outcomes.length, 3);
  assert.equal(outcomes[1].ok, true);
  assert.equal(outcomes[2].ok, false);
  assert.equal(outcomes[2].source.id, 'gamersky');
  assert.match(outcomes[2].error, /游民网络故障/);
  assert.match(logs.join('\n'), /游民星空 采集失败，已跳过/);
});

test('深度源中单个失败只记录，其他深度源继续', async (t) => {
  const dirs = await temporaryDirs(t);
  const logs = [];
  const { outcomes, failed } = await runRound({
    sources: [
      { id: 'mountblade', name: '骑砍中文站', adapter: 'mountblade' },
      { id: 'afdian', name: '爱发电', adapter: 'afdian', authors: ['someone'] },
      { id: 'caimogu', name: '踩蘑菇', adapter: 'caimogu' },
    ],
    window: 5,
    limit: 10,
    dryRun: true,
    gameIndex: [],
    aliases: {},
    fetchJson: async () => { throw new Error('爱发电网络故障'); },
    fetchText: async () => '',
    sleep: async () => {},
    stdout: (line) => logs.push(line),
    today: '2026-11-29',
    ...dirs,
  });

  assert.equal(failed, 1);
  assert.equal(outcomes.length, 3);
  assert.equal(outcomes[0].ok, true);
  assert.equal(outcomes[1].ok, false);
  assert.equal(outcomes[1].source.id, 'afdian');
  assert.match(outcomes[1].error, /爱发电网络故障/);
  assert.equal(outcomes[2].ok, true);
  assert.match(logs.join('\n'), /爱发电 采集失败，已跳过/);
});

const png = (color) =>
  sharp({ create: { width: 1280, height: 720, channels: 3, background: color } }).png().toBuffer();

const aliFixture = (name) => fs.readFile(path.join(here, 'fixtures', 'ali213', name), 'utf8');
const skyFixture = (name) => fs.readFile(path.join(here, 'fixtures', 'gamersky', name), 'utf8');

const roundGameIndex = [
  { slug: 'game-sekiro-shadows-die-twice', title: '只狼：影逝二度', subtitle: 'Sekiro: Shadows Die Twice' },
  { slug: 'game-crimson-desert', title: '红色沙漠', subtitle: 'Crimson Desert' },
];

async function roundSetup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-round-publish-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const aliList = await aliFixture('list.html');
  const aliDetail = await aliFixture('detail.html');
  const skyList = await skyFixture('list.html');
  const skyDetail = await skyFixture('detail.html');
  const deps = {
    window: 3,
    gameIndex: roundGameIndex,
    aliases: {},
    fetchText: async (url) => {
      if (url.includes('class16_1.html')) return aliList;
      if (url.includes('/showpatch/')) return aliDetail;
      if (url.includes('LabelJsonpAjax.aspx')) return '';
      if (url.includes('/oth/mod/')) return skyList;
      if (url.includes('2130010.shtml')) return skyDetail;
      return '';
    },
    download: async (url) => png(url.includes('origin_b_') || url.includes('logo') ? '#336699' : '#993366'),
    sleep: async () => {},
    stdout: () => {},
    today: '2026-11-29',
    state: emptyState(),
    articlesDir: path.join(root, 'articles'),
    assetsDir: path.join(root, 'assets'),
    stateFile: path.join(root, 'state.json'),
  };
  return deps;
}

test('整轮限额是整轮总量：达到 --limit 后不再运行后续源', async (t) => {
  const deps = await roundSetup(t);
  const { outcomes } = await runRound({
    ...deps,
    sources: [
      { id: 'ali213', name: '游侠网', adapter: 'ali213' },
      { id: 'gamersky', name: '游民星空', adapter: 'gamersky' },
    ],
    limit: 1,
  });
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].ok, true);
  assert.equal(outcomes[0].result.result.added, 1);
});

test('前一个源没吃满额度时，剩余额度传给后续源', async (t) => {
  const deps = await roundSetup(t);
  const { outcomes } = await runRound({
    ...deps,
    sources: [
      { id: 'ali213', name: '游侠网', adapter: 'ali213' },
      { id: 'gamersky', name: '游民星空', adapter: 'gamersky' },
    ],
    limit: 2,
  });
  assert.equal(outcomes.length, 2);
  assert.equal(outcomes[1].ok, true, outcomes[1].error);
  assert.deepEqual(outcomes.map((outcome) => outcome.result.result.added), [1, 1]);
});

test('全部源失败时 failed 等于源数量', async (t) => {
  const dirs = await temporaryDirs(t);
  const { outcomes, failed } = await runRound({
    sources: [
      { id: '3dmgame', name: '3DM MOD站', adapter: '3dmgame' },
      { id: 'ali213', name: '游侠网', adapter: 'ali213' },
    ],
    window: 5,
    dryRun: true,
    gameIndex: [],
    aliases: {},
    fetchJson: async () => { throw new Error('3DM 网络故障'); },
    fetchText: async () => { throw new Error('游侠网络故障'); },
    sleep: async () => {},
    stdout: () => {},
    today: '2026-11-29',
    ...dirs,
  });
  assert.equal(failed, 2);
  assert.deepEqual(outcomes.map((outcome) => outcome.ok), [false, false]);
});
