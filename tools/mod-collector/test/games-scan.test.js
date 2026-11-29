import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGameList, collectGameCandidates } from '../src/channels/3dmgame.js';

const gameListPayload = {
  data: {
    count: 2,
    data: [
      { id: 4, game_name: '巫师3：狂猎', game_ename: 'The Witcher 3: Wild Hunt', game_path: 'TheWitcher3' },
      { id: 6, game_name: '辐射4', game_ename: 'Fallout 4', game_path: 'Fallout4' },
    ],
  },
};

const modListPayload = (id) => ({
  data: {
    count: 1,
    mods: [
      {
        id,
        mods_title: '任务倍率',
        game_name: '巫师3：狂猎',
        game_path: 'TheWitcher3',
        user_nickName: 'A100N',
        mods_image_url: '/cover.png',
      },
    ],
  },
});

const gameIndex = [
  { slug: 'game-witcher-3-wild-hunt-remastered', title: '巫师3：狂猎 — 重制版', subtitle: 'The Witcher 3: Wild Hunt - Remastered' },
];

test('解析游戏列表：保留 3DM 游戏 id 与中英文名', () => {
  const games = parseGameList(gameListPayload);
  assert.equal(games.length, 2);
  assert.equal(games[0].gameId, '4');
  assert.equal(games[0].name, '巫师3：狂猎');
  assert.equal(games[0].ename, 'The Witcher 3: Wild Hunt');
  assert.equal(games[0].path, 'TheWitcher3');
});

test('逐游戏扫描：getList 匹配已收录游戏后用 gameId 数组过滤 getModlist', async () => {
  const calls = [];
  const fetchJson = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/api/game/getList')) return gameListPayload;
    return modListPayload(261926);
  };
  const result = await collectGameCandidates({
    gameIndex,
    aliases: {},
    window: 5,
    fetchJson,
    sleep: async () => {},
  });
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].sourceId, '261926');
  assert.equal(result.games.length, 1);
  assert.equal(result.games[0].slug, 'game-witcher-3-wild-hunt-remastered');
  const modCall = calls.find((call) => call.url.includes('getModlist'));
  assert.deepEqual(modCall.options.body.gameId, ['4']);
  assert.equal(modCall.options.body.pageSize, 5);
});

test('无法关联或歧义的游戏不进逐游戏扫描', async () => {
  const fetchJson = async (url) => (url.endsWith('/api/game/getList') ? gameListPayload : modListPayload(1));
  const result = await collectGameCandidates({
    gameIndex: [{ slug: 'game-oxygen-not-included', title: '缺氧', subtitle: '' }],
    aliases: {},
    fetchJson,
    sleep: async () => {},
  });
  assert.equal(result.entries.length, 0);
  assert.equal(result.games.length, 0);
});
