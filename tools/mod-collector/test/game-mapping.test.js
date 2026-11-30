import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildMappingIndex, loadMapping, loadPublishedSlugs } from '../src/games.js';

const tmpFile = async (name, content) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mod-mapping-'));
  const file = path.join(dir, name);
  if (content !== undefined) await fs.writeFile(file, content, 'utf8');
  return file;
};

test('映射补强索引只并入已发布且未重复的游戏', () => {
  const published = new Map([['1', 'game-example'], ['2', 'game-other']]);
  const entries = [
    { appid: '1', nameEn: 'Example', nameCn: '示例游戏' },
    { appid: '2', nameEn: 'Other', nameCn: '另一款' },
    { appid: '3', nameEn: 'Pending', nameCn: '未发布' },
    { appid: '4', nameEn: 'Unpublished', nameCn: '无发布记录' },
    { appid: '5', nameEn: 'Delisted', nameCn: '已下架', delisted: true },
    { appid: null, nameEn: 'No Appid', nameCn: '无 appid' },
  ];
  const merged = buildMappingIndex(entries, published, [
    { slug: 'game-example', title: '示例游戏', subtitle: 'Example' },
  ]);
  assert.deepEqual(merged.map((game) => game.slug), ['game-other']);
  assert.equal(merged[0].title, '另一款');
  assert.equal(merged[0].subtitle, 'Other');
});

test('映射文件缺失或损坏时返回空表，不阻断采集', async () => {
  assert.deepEqual(await loadMapping(await tmpFile('missing.json')), []);
  assert.deepEqual(await loadMapping(await tmpFile('broken.json', '{ oops')), []);
  assert.deepEqual(await loadMapping(await tmpFile('empty.json', '{"games":[]}')), []);
});

test('发布记录读取 appid 到 slug，缺失时返回空表', async () => {
  const file = await tmpFile('state.json', JSON.stringify({ games: { 1: { slug: 'game-example' }, 2: {} } }));
  const published = await loadPublishedSlugs(file);
  assert.equal(published.get('1'), 'game-example');
  assert.equal(published.has('2'), false);
  assert.equal((await loadPublishedSlugs(await tmpFile('none.json'))).size, 0);
});