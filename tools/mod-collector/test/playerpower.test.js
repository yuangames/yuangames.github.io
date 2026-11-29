import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  parseGameList,
  parseModList,
  parseModDetail,
  collectCandidates,
  collectGameCandidates,
  fetchModDetail,
} from '../src/channels/playerpower.js';

const here = import.meta.dirname;
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'playerpower', name), 'utf8');

const jsonFixture = async (name) => JSON.parse(await fixture(name));

test('解析游戏搜索：id/名称/别名/模组数', async () => {
  const games = parseGameList(await jsonFixture('suggestions.json'));
  assert.equal(games.length, 10);
  const [first] = games;
  assert.equal(first.gameId, '636');
  assert.equal(first.name, '无人深空');
  assert.equal(first.ename, "No Man's Sky");
  assert.equal(first.modCount, 1178);
});

test('解析全站列表：详情 URL、作者、游戏、更新时间与大小', async () => {
  const entries = parseModList(await jsonFixture('list.json'));
  assert.equal(entries.length, 3);
  const [first] = entries;
  assert.equal(first.sourceId, '343889');
  assert.equal(first.title, '【汉化升级】哥布林地图');
  assert.equal(first.url, 'https://www.wanjiadongli.com/mods/343889');
  assert.equal(first.gameName, '艾尔登法环');
  assert.equal(first.modAuthor, '亚兹勒工作室');
  assert.equal(first.updatedAt, '2026-10-26');
  assert.equal(first.size, '16.7 KB');
});

test('解析单游戏列表：条目只带基础字段，游戏名由调用方补齐', async () => {
  const entries = parseModList(await jsonFixture('game-mods.json'));
  assert.equal(entries.length, 5);
  const [first] = entries;
  assert.equal(first.sourceId, '180053');
  assert.equal(first.cover, 'https://pic.wanjiadongli.com/mod/b0bc526a72c381e11a04ccaaca56ab49af17b67.png');
  assert.equal(first.modAuthor, '');
  assert.equal(first.gameName, '');
});

test('解析详情页：作者、版本、截图与详情页下载入口', async () => {
  const url = 'https://www.wanjiadongli.com/mods/180053';
  const detail = parseModDetail(await jsonFixture('detail.json'), url);
  assert.equal(detail.sourceId, '180053');
  assert.equal(detail.title, '无人深空次时代画质MOD V2.0——UP陶沐谦');
  assert.equal(detail.url, url);
  assert.equal(detail.gameName, '无人深空');
  assert.equal(detail.gameEname, "No Man's Sky");
  assert.equal(detail.modAuthor, '陶沐谦');
  assert.equal(detail.modVersion, 'V2.0');
  assert.equal(detail.publishedAt, '2025-02-17');
  assert.equal(detail.updatedAt, '2025-02-17');
  assert.equal(detail.screenshots.length, 4);
  assert.ok(detail.descriptionParagraphs.some((paragraph) => paragraph.includes('reshader')));
  assert.equal(detail.downloadEntries.length, 1);
  assert.equal(detail.downloadEntries[0].kind, 'page');
  assert.equal(detail.downloadEntries[0].url, url);
  assert.equal(detail.descriptionSourceUrl, url);
});

test('详情缺失作者时回退匿名作者', async () => {
  const payload = await jsonFixture('detail.json');
  delete payload.result.author;
  const detail = parseModDetail(payload, 'https://www.wanjiadongli.com/mods/180053');
  assert.equal(detail.modAuthor, '匿名作者');
});

test('候选窗口按 current 翻页并去重截断', async () => {
  const list = await fixture('list.json');
  const calls = [];
  const entries = await collectCandidates({
    window: 10,
    pageSize: 3,
    fetchJson: async (url) => {
      calls.push(url);
      return url.includes('current=1') ? JSON.parse(list) : { code: 200, result: { data: [], last: 6666 } };
    },
    sleep: async () => {},
  });
  assert.equal(entries.length, 3);
  assert.match(calls[0], /\/mods\?current=1&size=3$/);
  assert.match(calls[1], /\/mods\?current=2&size=3$/);
});

test('候选窗口无效时抛错', async () => {
  await assert.rejects(
    collectCandidates({ window: 0, fetchJson: async () => {}, sleep: async () => {} }),
    /候选窗口无效/,
  );
});

test('逐游戏扫描：标题搜索命中后按游标翻页并补游戏名', async () => {
  const suggestions = { code: 200, result: [{ id: 1201, name: '异星工厂/Factorio', alias: 'Factorio', modCount: 7274 }] };
  const page1 = await fixture('game-mods.json');
  const page2 = await fixture('game-mods-page2.json');
  const gameIndex = [{ slug: 'game-factorio', title: '异星工厂', subtitle: 'Factorio' }];
  const calls = [];
  const { games, entries, errors } = await collectGameCandidates({
    gameIndex,
    aliases: {},
    window: 7,
    pageSize: 5,
    fetchJson: async (url) => {
      calls.push(url);
      if (url.includes('/search/suggestions/games')) return suggestions;
      if (url.includes('marker=')) return JSON.parse(page2);
      return JSON.parse(page1);
    },
    sleep: async () => {},
  });
  assert.deepEqual(errors, []);
  assert.equal(games.length, 1);
  assert.equal(games[0].gameId, '1201');
  assert.equal(games[0].slug, 'game-factorio');
  assert.equal(entries.length, 7);
  assert.equal(entries[0].sourceId, '180053');
  assert.equal(entries[0].gameName, '异星工厂/Factorio');
  assert.equal(entries[0].gameEname, 'Factorio');
  const cursored = calls.find((url) => url.includes('marker='));
  assert.match(cursored, /\/games\/1201\/mods\?size=5&marker=WzAsOSw4NDQsMiwyNTk5MzNd$/);
});

test('逐游戏扫描：模糊结果不匹配当前游戏时跳过该游戏', async () => {
  const suggestions = { code: 200, result: [{ id: 9999, name: '幸福工厂', alias: 'Satisfactory', modCount: 0 }] };
  const { games, entries, errors } = await collectGameCandidates({
    gameIndex: [{ slug: 'game-factorio', title: '异星工厂', subtitle: 'Factorio' }],
    aliases: {},
    window: 5,
    fetchJson: async (url) => (url.includes('suggestions') ? suggestions : { result: { data: [] } }),
    sleep: async () => {},
  });
  assert.deepEqual(games, []);
  assert.deepEqual(entries, []);
  assert.deepEqual(errors, []);
});

test('单个游戏搜索失败只跳过该游戏，不影响其他游戏', async () => {
  const suggestions = { code: 200, result: [{ id: 636, name: '无人深空', alias: "No Man's Sky", modCount: 1178 }] };
  const gameIndex = [
    { slug: 'game-no-mans-sky', title: 'No Man\'s Sky 无人深空' },
    { slug: 'game-factorio', title: '异星工厂' },
  ];
  const { games, entries, errors } = await collectGameCandidates({
    gameIndex,
    aliases: { 无人深空: 'game-no-mans-sky' },
    window: 1,
    pageSize: 5,
    fetchJson: async (url) => {
      const noMansSky = encodeURIComponent('无人深空');
      if (url.includes('suggestions') && !url.includes(noMansSky)) throw new Error('搜索故障');
      if (url.includes('suggestions')) return suggestions;
      return JSON.parse(await fixture('game-mods.json'));
    },
    sleep: async () => {},
  });
  assert.equal(games.length, 1);
  assert.equal(games[0].slug, 'game-no-mans-sky');
  assert.equal(entries.length, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0].error, /搜索故障/);
});

test('详情请求走站点 JSON 接口', async () => {
  const calls = [];
  const detail = await fetchModDetail('180053', {
    fetchJson: async (url) => {
      calls.push(url);
      return JSON.parse(await fixture('detail.json'));
    },
  });
  assert.deepEqual(calls, ['https://api.wanjiadongli.com/www/mods/180053']);
  assert.equal(detail.sourceId, '180053');
});
