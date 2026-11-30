import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildGameIndex, writeGameIndex } from '../src/game-index.js';

const game = (overrides = {}) => ({
  appid: '1091500',
  nameEn: 'Cyberpunk 2077',
  nameCn: '赛博朋克 2077',
  nameCnSource: 'steam',
  releaseDate: '2020-12-09',
  platforms: ['Windows'],
  genres: ['角色扮演'],
  delisted: false,
  ...overrides,
});

const state = (games = {}) => ({ version: 2, games });

test('过滤 delisted 条目', () => {
  const games = [
    game({ appid: '100', nameEn: 'Kept', nameCn: '保留', delisted: false }),
    game({ appid: '200', nameEn: 'Gone', nameCn: '下架', delisted: true }),
    game({ appid: '300', nameEn: 'Unset', nameCn: '未标记', delisted: undefined }),
  ];
  const index = buildGameIndex(games, state());
  assert.deepEqual(index.map((entry) => entry.appid), ['100', '300']);
});

test('slug 命中 state 记录，未发布条目为空串', () => {
  const games = [
    game({ appid: '526870', nameEn: 'Factorio', nameCn: '异星工厂' }),
    game({ appid: '100', nameEn: 'No Page', nameCn: '无页面' }),
  ];
  const index = buildGameIndex(games, state({ '526870': { slug: 'game-factorio' } }));
  assert.equal(index.find((entry) => entry.appid === '526870').slug, 'game-factorio');
  assert.equal(index.find((entry) => entry.appid === '100').slug, '');
});

test('按 appid 数值升序，而不是字典序', () => {
  const games = [
    game({ appid: '9', nameEn: 'Nine', nameCn: '九' }),
    game({ appid: '1000', nameEn: 'Thousand', nameCn: '千' }),
    game({ appid: '10', nameEn: 'Ten', nameCn: '十' }),
  ];
  const index = buildGameIndex(games, state());
  assert.deepEqual(index.map((entry) => entry.appid), ['9', '10', '1000']);
});

test('字段类型：appid/releaseDate 为字符串，缺失填空串', () => {
  const games = [
    game({ appid: 526870, nameEn: 'Factorio', nameCn: '异星工厂', releaseDate: undefined }),
    game({ appid: '100', nameEn: 'No Date', nameCn: '无日期', releaseDate: null }),
  ];
  const index = buildGameIndex(games, state());
  assert.equal(index[0].appid, '100');
  assert.equal(index[0].releaseDate, '');
  assert.equal(index[1].appid, '526870');
  assert.equal(index[1].releaseDate, '');
  for (const entry of index) {
    for (const field of ['appid', 'slug', 'nameCn', 'nameEn', 'releaseDate']) {
      assert.equal(typeof entry[field], 'string', `${field} 必须是字符串`);
    }
  }
});

test('写入为 2 空格缩进 + 尾随换行', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'game-index-'));
  const file = path.join(dir, 'game-index.json');
  const games = [game({ appid: '526870', nameEn: 'Factorio', nameCn: '异星工厂' })];
  const published = state({ '526870': { slug: 'game-factorio' } });
  await writeGameIndex(file, games, published);
  const text = await fs.readFile(file, 'utf8');
  assert.ok(text.endsWith('\n'));
  assert.equal(text, `${JSON.stringify(buildGameIndex(games, published), null, 2)}\n`);
});

test('写入支持注入 writer，便于测试', async () => {
  const calls = [];
  const index = await writeGameIndex(
    'ignored.json',
    [game({ appid: '1', nameEn: 'A', nameCn: '甲' })],
    state(),
    {
      mkdir: async () => {},
      writeFile: async (file, text) => { calls.push([file, text]); },
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'ignored.json');
  assert.deepEqual(index.map((entry) => entry.appid), ['1']);
});
