import test from 'node:test';
import assert from 'node:assert/strict';
import { readSources, selectSource, selectSources } from '../src/sources.js';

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

test('注册表在 3DM 之后登记游侠网，层级为综合查资源', async () => {
  const sources = await readSources();
  assert.equal(sources[0].id, '3dmgame');
  const ali = sources.find((source) => source.id === 'ali213');
  assert.ok(ali);
  assert.equal(ali.adapter, 'ali213');
  assert.equal(ali.tier, '综合查资源');
  assert.equal(ali.enabled, true);
  assert.equal(ali.entryUrl, 'https://patch.ali213.net/');
  assert.equal(ali.listUrl, 'https://patch.ali213.net/showclass/class16_1.html');
});

test('注册表在游侠之后登记游民星空，层级为综合查资源', async () => {
  const sources = await readSources();
  assert.deepEqual(
    sources.map((source) => source.id),
    ['3dmgame', 'ali213', 'gamersky', 'xmodo', 'playerpower', 'caimogu', 'mountblade', 'afdian'],
  );
  const sky = sources.find((source) => source.id === 'gamersky');
  assert.equal(sky.adapter, 'gamersky');
  assert.equal(sky.tier, '综合查资源');
  assert.equal(sky.enabled, true);
  assert.equal(sky.entryUrl, 'https://down.gamersky.com/oth/mod/');
  assert.equal(sky.listUrl, 'https://down.gamersky.com/oth/mod/');
});

test('深度层登记踩蘑菇（打赏降级停用）、骑砍中文站与爱发电', async () => {
  const sources = await readSources();
  const caimogu = sources.find((source) => source.id === 'caimogu');
  assert.equal(caimogu.adapter, 'caimogu');
  assert.equal(caimogu.tier, '找深度/原创');
  assert.equal(caimogu.enabled, false);
  assert.match(caimogu.disabledReason, /影响力|打赏/);

  const mountblade = sources.find((source) => source.id === 'mountblade');
  assert.equal(mountblade.adapter, 'mountblade');
  assert.equal(mountblade.tier, '找深度/原创');
  assert.equal(mountblade.enabled, true);
  assert.equal(mountblade.entryUrl, 'https://bbs.mountblade.com.cn/download.html');

  const afdian = sources.find((source) => source.id === 'afdian');
  assert.equal(afdian.adapter, 'afdian');
  assert.equal(afdian.tier, '找深度/原创');
  assert.equal(afdian.enabled, true);
  assert.ok(Array.isArray(afdian.authors) && afdian.authors.length > 0);
});

test('整轮默认取全部启用源，--source 只取指定源', async () => {
  const sources = await readSources();
  assert.deepEqual(
    selectSources(sources).map((source) => source.id),
    ['3dmgame', 'ali213', 'gamersky', 'playerpower', 'mountblade', 'afdian'],
  );
  assert.deepEqual(selectSources(sources, 'ali213').map((source) => source.id), ['ali213']);
  assert.deepEqual(selectSources(sources, 'missing'), []);
  const disabled = sources.map((source) => (source.id === 'gamersky' ? { ...source, enabled: false } : source));
  assert.deepEqual(
    selectSources(disabled).map((source) => source.id),
    ['3dmgame', 'ali213', 'playerpower', 'mountblade', 'afdian'],
  );
});
