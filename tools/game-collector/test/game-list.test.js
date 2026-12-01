import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  loadGameList,
  saveGameList,
  loadComingSoon,
  saveComingSoon,
  writeList,
  upsertGames,
  findByName,
  indexEntries,
  isTrustedSource,
  entryKey,
} from '../src/game-list.js';

const tmpFile = async (name = 'game-list.json') => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'game-list-'));
  return path.join(dir, name);
};

const game = (overrides = {}) => ({
  appid: '1091500',
  nameEn: 'Cyberpunk 2077',
  nameCn: '赛博朋克 2077',
  nameCnSource: 'steam',
  releaseDate: '2020-12-09',
  platforms: ['Windows'],
  genres: ['角色扮演'],
  categories: [{ id: 2, description: '单人' }],
  singlePlayer: true,
  gamerskyUrl: '',
  delisted: false,
  updatedAt: '2026-11-30',
  ...overrides,
});

test('缺失文件返回空结构，不抛错', async () => {
  const file = await tmpFile();
  const list = await loadGameList(file);
  assert.deepEqual(list.games, []);
  assert.equal(list.updatedAt, '');
  const coming = await loadComingSoon(file);
  assert.deepEqual(coming.games, []);
});

test('保存后可读回，且不写入内部字段', async () => {
  const file = await tmpFile();
  await saveGameList({ updatedAt: '2026-11-30', games: [game()], internal: 'x' }, file);
  const raw = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(raw.internal, undefined);
  const list = await loadGameList(file);
  assert.equal(list.games.length, 1);
  assert.equal(list.games[0].nameCn, '赛博朋克 2077');
});

test('损坏 JSON 显式失败，不静默清空', async () => {
  const file = await tmpFile();
  await fs.writeFile(file, '{ not json', 'utf8');
  await assert.rejects(() => loadGameList(file), /不是合法 JSON/);
});

test('字段类型错误显式失败', async () => {
  const file = await tmpFile();
  await fs.writeFile(file, JSON.stringify({ games: [{ ...game(), platforms: 'Windows' }] }), 'utf8');
  await assert.rejects(() => loadGameList(file), /platforms 必须为字符串数组/);
});

test('主映射缺少 appid 显式失败，观察名单允许 appid 为空', async () => {
  const file = await tmpFile();
  await fs.writeFile(file, JSON.stringify({ games: [{ ...game(), appid: null }] }), 'utf8');
  await assert.rejects(() => loadGameList(file), /缺少合法 appid/);

  const comingFile = await tmpFile('coming-soon.json');
  await saveComingSoon(
    { updatedAt: '2026-11-30', games: [{ nameEn: '', nameCn: '渊舟蚀影', nameCnSource: 'gamersky', gamerskyUrl: 'https://www.gamersky.com/z/dreadmoor/', matchStatus: 'unmatched', updatedAt: '2026-11-30' }] },
    comingFile,
  );
  const coming = await loadComingSoon(comingFile);
  assert.equal(coming.games[0].matchStatus, 'unmatched');
});

test('原子写入失败时旧文件保持原样', async () => {
  const file = await tmpFile();
  await saveGameList({ updatedAt: '2026-11-30', games: [game()] }, file);
  const before = await fs.readFile(file, 'utf8');
  await assert.rejects(
    () => writeList(file, { updatedAt: '2026-12-01', games: [game({ nameCn: '新名字' })] }, {
      rename: async () => {
        throw new Error('rename boom');
      },
    }),
    /rename boom/,
  );
  assert.equal(await fs.readFile(file, 'utf8'), before);
});

test('同名 appid 重复写入不产生重复条目', () => {
  const first = upsertGames({ updatedAt: '', games: [] }, [game()], { today: '2026-11-30' });
  const second = upsertGames(first, [game({ nameCn: '赛博朋克2077' })], { today: '2026-12-01' });
  assert.equal(second.games.length, 1);
  assert.equal(second.games[0].nameCn, '赛博朋克2077');
});

test('下架标记不会因后续刷新丢失', () => {
  const first = upsertGames({ updatedAt: '', games: [] }, [game({ delisted: true })], { today: '2026-11-30' });
  const second = upsertGames(first, [game()], { today: '2026-12-01' });
  assert.equal(second.games[0].delisted, true);
});

test('确认可用的刷新允许恢复上架', () => {
  const first = upsertGames({ updatedAt: '', games: [] }, [game({ delisted: true })], { today: '2026-11-30' });
  const second = upsertGames(first, [game({ delisted: false })], {
    today: '2026-12-01',
    allowUndelist: true,
  });
  assert.equal(second.games[0].delisted, false);
});

test('可信中文名不会被游民或机翻来源覆盖', () => {
  const first = upsertGames({ updatedAt: '', games: [] }, [game()], { today: '2026-11-30' });
  const second = upsertGames(first, [
    game({ nameCn: '赛博朋克（游民译名）', nameCnSource: 'gamersky' }),
  ], { today: '2026-12-01' });
  assert.equal(second.games[0].nameCn, '赛博朋克 2077');
  assert.equal(second.games[0].nameCnSource, 'steam');
  const third = upsertGames(second, [
    game({ nameCn: '赛博朋克2077 官方译名', nameCnSource: 'steam' }),
  ], { today: '2026-12-02' });
  assert.equal(third.games[0].nameCn, '赛博朋克2077 官方译名');
});

test('内容无变化时重复合并不产生 diff', () => {
  const first = upsertGames({ updatedAt: '', games: [] }, [game({ updatedAt: '2026-11-30' })], { today: '2026-11-30' });
  const second = upsertGames(first, [game({ updatedAt: '2026-12-01' })], { today: '2026-12-01' });
  assert.equal(second.games[0].updatedAt, '2026-11-30');
  assert.equal(second.updatedAt, '2026-11-30');
  assert.equal(JSON.stringify(second), JSON.stringify(first));
});

test('游民空英文名不覆盖 Steam 英文名', () => {
  const first = upsertGames({ updatedAt: '', games: [] }, [game({ nameEn: 'Cyberpunk 2077' })], { today: '2026-11-30' });
  const second = upsertGames(first, [game({ nameEn: '', nameCnSource: 'gamersky' })], { today: '2026-12-01' });
  assert.equal(second.games[0].nameEn, 'Cyberpunk 2077');
  assert.equal(second.games[0].nameCn, '赛博朋克 2077');
});

test('来源可信度判定与主键口径', () => {
  assert.equal(isTrustedSource('steam'), true);
  assert.equal(isTrustedSource('gamersky'), false);
  assert.equal(entryKey(game()), 'appid:1091500');
  assert.equal(entryKey({ nameCn: '渊舟蚀影', gamerskyUrl: 'https://www.gamersky.com/z/dreadmoor/' }), 'gamersky:https://www.gamersky.com/z/dreadmoor/');
});

test('按中英文名归一化查询，命中多条全部返回', () => {
  const list = {
    games: [
      game(),
      game({ appid: '275850', nameEn: "No Man's Sky", nameCn: '无人深空', nameCnSource: 'steam' }),
      game({ appid: '999', nameEn: 'Duplicate Name', nameCn: '同名游戏' }),
      game({ appid: '1000', nameEn: 'Duplicate Name', nameCn: '同名游戏' }),
    ],
  };
  assert.equal(findByName(list.games, 'cyberpunk  2077')[0].appid, '1091500');
  assert.equal(findByName(list.games, '无人深空')[0].appid, '275850');
  assert.equal(findByName(list.games, 'Duplicate Name').length, 2);
  assert.deepEqual(findByName(list.games, '不存在'), []);
  assert.equal(indexEntries(list.games).byAppid.get('275850').nameCn, '无人深空');
});