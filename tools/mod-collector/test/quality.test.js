import test from 'node:test';
import assert from 'node:assert/strict';
import { modQualityReasons, REQUIRED_MOD_FIELDS } from '../src/quality.js';

const mod = (overrides = {}) => ({
  title: '任务倍率',
  game: 'game-witcher-3-wild-hunt-remastered',
  modAuthor: 'A100N',
  sourceName: '3DM MOD站',
  sourceUrl: 'https://mod.3dmgame.com/mod/261926',
  downloadLinks: [{ type: 'page', label: '本地下载', url: 'https://dmod.3dmgame.com/a.zip' }],
  cover: 'https://mod.3dmgame.com/cover.png',
  descriptionParagraphs: ['调整任务奖励倍率。'],
  ...overrides,
});

const games = ['game-witcher-3-wild-hunt-remastered', 'game-rimworld'];

test('必填字段清单与模板一致', () => {
  assert.deepEqual(REQUIRED_MOD_FIELDS, ['title', 'game', 'modAuthor', 'sourceName', 'sourceUrl', 'downloadLinks']);
});

test('合格 mod 没有质量门原因', () => {
  assert.deepEqual(modQualityReasons(mod(), { gameSlugs: games }), []);
});

test('缺字段与缺下载信息被逐项指出', () => {
  const reasons = modQualityReasons(mod({ modAuthor: '', downloadLinks: [] }), { gameSlugs: games });
  assert.ok(reasons.includes('missing:modAuthor'));
  assert.ok(reasons.includes('missing:downloadLinks'));
  assert.ok(reasons.includes('download-links'));
});

test('游戏不存在或不明确时跳过', () => {
  assert.ok(modQualityReasons(mod({ game: 'game-not-there' }), { gameSlugs: games }).includes('game-missing'));
  assert.ok(modQualityReasons(mod({ game: '' }), { gameSlugs: games }).includes('missing:game'));
});

test('违禁下载入口与未知类型不通过', () => {
  const reasons = modQualityReasons(mod({
    downloadLinks: [
      { type: 'page', label: '本地下载', url: 'https://dmod.3dmgame.com/a.zip' },
      { type: 'netdisk', label: '磁力', url: 'magnet:?xt=urn:btih:abc' },
    ],
  }), { gameSlugs: games });
  assert.ok(reasons.includes('download-links'));
  assert.ok(modQualityReasons(mod({
    downloadLinks: [{ type: 'torrent', label: '种子', url: 'https://example.com/a.torrent' }],
  }), { gameSlugs: games }).includes('download-links'));
});

test('封面缺失或简介为空不通过', () => {
  assert.ok(modQualityReasons(mod({ cover: '' }), { gameSlugs: games }).includes('cover-missing'));
  assert.ok(modQualityReasons(mod({ coverFile: '' }), { gameSlugs: games }).includes('cover-missing'));
  assert.ok(modQualityReasons(mod({ descriptionParagraphs: [] }), { gameSlugs: games }).includes('description-empty'));
});
