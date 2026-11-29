import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  parseModList,
  parseModDetail,
  collectCandidates,
  fetchModDetail,
  extractFlight,
} from '../src/channels/caimogu.js';

const here = import.meta.dirname;
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'caimogu', name), 'utf8');

test('还原 RSC flight 并解析列表公开字段与打赏/影响力标记', async () => {
  const html = await fixture('mods.html');
  assert.ok(extractFlight(html).includes('50分钟道具'));
  const entries = parseModList(html);
  assert.equal(entries.length, 2);
  const [gated, free] = entries;
  assert.equal(gated.sourceId, '8');
  assert.equal(gated.title, '50分钟道具');
  assert.equal(gated.url, 'https://mod.caimogu.cc/games/MHWilds/posts/8');
  assert.equal(gated.gameName, '怪物猎人：荒野');
  assert.equal(gated.modAuthor, '无敌恐爆龙');
  assert.equal(gated.cover, 'https://img.caimogu.cc/cover.webp');
  assert.equal(gated.gated, true);
  assert.match(gated.gatingReason, /attachments-require/);
  assert.equal(free.gated, false);
});

test('解析详情：附件受限时没有下载入口，不把详情页伪装成直链', async () => {
  const detail = parseModDetail(
    await fixture('post.html'),
    'https://mod.caimogu.cc/games/MHWilds/posts/8',
  );
  assert.equal(detail.sourceId, '8');
  assert.equal(detail.gameName, '怪物猎人：荒野');
  assert.equal(detail.modAuthor, '无敌恐爆龙');
  assert.equal(detail.modVersion, '1.043');
  assert.equal(detail.cover, 'https://img.caimogu.cc/cover.webp');
  assert.deepEqual(detail.screenshots, ['https://img.caimogu.cc/shot.png']);
  assert.deepEqual(detail.downloadEntries, []);
  assert.equal(detail.gated, true);
  assert.ok(detail.descriptionParagraphs.some((paragraph) => paragraph.includes('50min')));
});

test('候选窗口：/mods 与首页去重截断', async () => {
  const calls = [];
  const entries = await collectCandidates({
    window: 5,
    fetchText: async (url) => {
      calls.push(url);
      return fixture('mods.html');
    },
    sleep: async () => {},
  });
  assert.equal(entries.length, 2);
  assert.match(calls[0], /\/mods$/);
  assert.match(calls[1], /caimogu\.cc\/$/);
});

test('候选窗口无效时抛错', async () => {
  await assert.rejects(
    collectCandidates({ window: 0, fetchText: async () => { throw new Error('不该请求'); } }),
    /候选窗口无效/,
  );
});

test('抓单个详情页：缺少 URL 时明确失败', async () => {
  await assert.rejects(
    fetchModDetail('8', { fetchText: async () => '' }),
    /缺少踩蘑菇详情页 URL/,
  );
  const detail = await fetchModDetail('8', {
    url: 'https://mod.caimogu.cc/games/MHWilds/posts/8',
    fetchText: () => fixture('post.html'),
  });
  assert.equal(detail.title, '50分钟道具');
});
