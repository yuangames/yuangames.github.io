import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { decodeEntities, normalizeName, resolveGameSlug, loadMapping, loadPublishedSlugs } from '../src/games.js';

const tmpFile = async (name, content) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trainer-mapping-'));
  const file = path.join(dir, name);
  if (content !== undefined) await fs.writeFile(file, content, 'utf8');
  return file;
};

const mapping = [
  { appid: '1091500', nameEn: 'Cyberpunk 2077', nameCn: '赛博朋克 2077' },
  { appid: '275850', nameEn: "No Man's Sky", nameCn: '无人深空' },
  { appid: '999', nameEn: 'Same Name', nameCn: '同名游戏' },
  { appid: '1000', nameEn: 'Same Name', nameCn: '同名游戏' },
  { appid: '5', nameEn: 'Delisted Game', nameCn: '已下架游戏', delisted: true },
];
const published = new Map([['1091500', 'game-cyberpunk-2077'], ['275850', 'game-no-mans-sky'], ['5', 'game-delisted']]);
const context = { mapping, published };

test('实体与标点归一化后可匹配', () => {
  assert.equal(decodeEntities('No Man&#8217;s Sky'), 'No Man’s Sky');
  assert.equal(normalizeName('No Man&#8217;s Sky'), 'nomanssky');
});

test('英文名与中文名都能解析到站内 slug', () => {
  assert.deepEqual(resolveGameSlug({ gameName: 'Cyberpunk 2077' }, context), {
    appid: '1091500',
    slug: 'game-cyberpunk-2077',
  });
  assert.equal(resolveGameSlug({ gameName: '赛博朋克2077' }, context).slug, 'game-cyberpunk-2077');
  assert.equal(resolveGameSlug({ gameName: 'No Man&#8217;s Sky' }, context).slug, 'game-no-mans-sky');
});

test('同名多 appid 视为歧义，返回 null 而不是乱选', () => {
  assert.equal(resolveGameSlug({ gameName: 'Same Name' }, context), null);
});

test('未发布或已下架的游戏不产生死链', () => {
  assert.equal(resolveGameSlug({ gameName: 'Delisted Game' }, context), null);
  assert.equal(
    resolveGameSlug({ gameName: 'Unpublished' }, { mapping: [{ appid: '7', nameEn: 'Unpublished', nameCn: '未发布' }], published }),
    null,
  );
  assert.equal(resolveGameSlug({ gameName: 'Unknown' }, context), null);
  assert.equal(resolveGameSlug({}, context), null);
});

test('映射与发布记录缺失时按无补强处理', async () => {
  assert.deepEqual(await loadMapping(await tmpFile('missing.json')), []);
  assert.deepEqual(await loadMapping(await tmpFile('broken.json', 'nope')), []);
  assert.equal((await loadPublishedSlugs(await tmpFile('state.json', '{"games":{"1":{"slug":"game-one"}}}'))).get('1'), 'game-one');
  assert.equal((await loadPublishedSlugs(await tmpFile('none.json'))).size, 0);
});