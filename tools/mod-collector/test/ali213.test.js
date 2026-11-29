import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseModList, parseModDetail, collectCandidates, fetchModDetail } from '../src/channels/ali213.js';
import { filterDownloadLinks } from '../src/download.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'ali213', name), 'utf8');

test('解析游侠列表页：条目字段、详情 URL、游戏名与封面', async () => {
  const entries = parseModList(await fixture('list.html'));
  assert.equal(entries.length, 2);
  const [first, second] = entries;
  assert.equal(first.sourceId, '31789');
  assert.equal(first.title, '《只狼：影逝二度》超分辨率MOD');
  assert.equal(first.url, 'https://patch.ali213.net/showpatch/31789.html');
  assert.equal(first.gameName, '只狼：影逝二度');
  assert.equal(first.cover, 'https://imgs.ali213.net/oday/uploadfile/2018/06/11/20180611113947714.jpg');
  assert.equal(first.size, '30.8MB');
  assert.equal(first.updatedAt, '2026-11-27');
  assert.equal(second.sourceId, '23457');
  assert.equal(second.gameName, '星露谷物语');
});

test('解析游侠详情页：字段、作者、版本、下载入口与截图', async () => {
  const url = 'https://patch.ali213.net/showpatch/31789.html';
  const detail = parseModDetail(await fixture('detail.html'), url);
  assert.equal(detail.sourceId, '31789');
  assert.equal(detail.title, '《只狼：影逝二度》超分辨率MOD');
  assert.equal(detail.gameName, '只狼：影逝二度');
  assert.equal(detail.gameEname, 'Sekiro: Shadows Die Twice');
  assert.equal(detail.modAuthor, 'zipzip133');
  assert.equal(detail.modVersion, '1');
  assert.equal(detail.updatedAt, '2026-11-27 17:51');
  assert.equal(detail.cover, 'https://imgs.ali213.net/oday/uploadfile/2018/06/11/20180611113947714.jpg');
  assert.equal(detail.downloadEntries.length, 1);
  assert.equal(detail.downloadEntries[0].url, url);
  assert.equal(detail.downloadEntries[0].format, '本地下载');
  assert.equal(detail.downloadEntries[0].size, '30.8MB');
  assert.ok(detail.content.includes('超分辨率MOD为游戏添加'));
  assert.ok(detail.screenshots.some((shot) => shot === 'https://img1.ali213.net/patchpic/2026/11/27/584_2026112754747921.png'));
  assert.equal(detail.descriptionSourceUrl, url);
});

test('游侠下载入口经白名单后归类为 page', async () => {
  const detail = parseModDetail(await fixture('detail.html'), 'https://patch.ali213.net/showpatch/31789.html');
  const { links, reasons } = filterDownloadLinks(detail);
  assert.deepEqual(reasons, []);
  assert.equal(links.length, 1);
  assert.equal(links[0].type, 'page');
  assert.equal(links[0].url, 'https://patch.ali213.net/showpatch/31789.html');
  assert.equal(links[0].size, '30.8MB');
});

test('候选窗口跨页抓取 class16_N.html 并截断', async () => {
  const listHtml = await fixture('list.html');
  const calls = [];
  const fetchText = async (url) => {
    calls.push(url);
    return url.endsWith('class16_1.html') ? listHtml : '<div class="fenye"></div>';
  };
  const entries = await collectCandidates({ window: 2, fetchText, sleep: async () => {} });
  assert.equal(entries.length, 2);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /\/showclass\/class16_1\.html$/);

  calls.length = 0;
  const more = await collectCandidates({
    window: 5,
    fetchText,
    sleep: async () => {},
  });
  assert.equal(more.length, 2);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /\/showclass\/class16_2\.html$/);
});

test('窗口无效时抛错', async () => {
  await assert.rejects(
    collectCandidates({ window: 0, fetchText: async () => '', sleep: async () => {} }),
    /候选窗口无效/,
  );
});

test('详情请求打到 /showpatch/<id>.html', async () => {
  const calls = [];
  const fetchText = async (url) => {
    calls.push(url);
    return fixture('detail.html');
  };
  const detail = await fetchModDetail('31789', { fetchText });
  assert.match(calls[0], /\/showpatch\/31789\.html$/);
  assert.equal(detail.sourceId, '31789');
});
