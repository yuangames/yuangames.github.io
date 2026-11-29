import test from 'node:test';
import assert from 'node:assert/strict';
import { readSources, selectSource } from '../src/sources.js';

test('源注册表含启用的 3DM MOD 站，窗口 20', async () => {
  const sources = await readSources();
  const source = sources.find((item) => item.id === '3dmgame');
  assert.ok(source);
  assert.equal(source.enabled, true);
  assert.equal(source.tier, '综合查资源');
  assert.equal(source.window, 20);
  assert.equal(source.entryUrl, 'https://mod.3dmgame.com/');
  assert.equal(source.listUrl, 'https://mod.3dmgame.com/mods');
});

test('默认选第一个启用源，可按 id 指定', async () => {
  const sources = await readSources();
  assert.equal(selectSource(sources).id, '3dmgame');
  assert.equal(selectSource(sources, '3dmgame').id, '3dmgame');
  assert.equal(selectSource(sources, 'missing'), null);
});
