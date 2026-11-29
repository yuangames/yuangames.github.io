import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { emptyState, loadState, saveState, modKey } from '../src/state.js';

async function temporaryFile(t) {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'mod-state-')), 'state.json');
  t.after(() => fs.rm(path.dirname(file), { recursive: true, force: true }));
  return file;
}

test('空状态含 mods 索引与版本号', () => {
  const state = emptyState();
  assert.equal(state.version, 1);
  assert.deepEqual(state.mods, {});
});

test('state 文件缺失时返回空状态而不是抛错', async (t) => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'mod-state-')), 'missing.json');
  t.after(() => fs.rm(path.dirname(file), { recursive: true, force: true }));
  assert.deepEqual(await loadState({ file }), emptyState());
});

test('saveState 原子写入并可被 loadState 读回', async (t) => {
  const file = await temporaryFile(t);
  const state = emptyState();
  state.mods['game-witcher-3-wild-hunt-remastered|261926'] = {
    slug: 'mod-witcher-3-261926',
    sources: [{ name: '3dmgame', url: 'https://mod.3dmgame.com/mod/261926' }],
    hash: 'abc',
    publishedAt: '2026-11-29',
    retries: 0,
    abandonedReason: null,
  };
  await saveState(state, { file });
  const text = await fs.readFile(file, 'utf8');
  assert.match(text, /\n$/);
  assert.deepEqual(await loadState({ file }), state);
});

test('saveState 失败时清理临时文件', async (t) => {
  const file = await temporaryFile(t);
  const dir = path.dirname(file);
  const failingWrite = async () => { throw new Error('disk full'); };
  await assert.rejects(saveState(emptyState(), { file, writeFile: failingWrite }), /disk full/);
  const leftovers = (await fs.readdir(dir)).filter((name) => name.includes('.tmp'));
  assert.deepEqual(leftovers, []);
});

test('去重主键是游戏 + 来源站 mod id', () => {
  assert.equal(modKey({ game: 'game-rimworld', sourceId: '123' }), 'game-rimworld|123');
});
