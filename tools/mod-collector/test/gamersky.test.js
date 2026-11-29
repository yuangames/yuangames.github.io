import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseModList,
  parseModDetail,
  collectCandidates,
  fetchModDetail,
} from '../src/channels/gamersky.js';
import { filterDownloadLinks } from '../src/download.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'gamersky', name), 'utf8');

test('解析游民列表页：条目字段、详情 URL 与日期', async () => {
  const entries = parseModList(await fixture('list.html'));
  assert.equal(entries.length, 3);
  const [first, second] = entries;
  assert.equal(first.sourceId, '2130010');
  assert.equal(first.title, '《红色沙漠》加强铜耳环MOD');
  assert.equal(first.url, 'https://down.gamersky.com/pc/202604/2130010.shtml');
  assert.equal(first.size, '394 KB');
  assert.equal(first.updatedAt, '2026-04-24');
  assert.equal(second.sourceId, '2129996');
  assert.equal(second.gameName, '红色沙漠');
});

test('解析游民详情页：字段、作者、网盘入口与访问密码', async () => {
  const url = 'https://down.gamersky.com/pc/202604/2130010.shtml';
  const detail = parseModDetail(await fixture('detail.html'), url);
  assert.equal(detail.sourceId, '2130010');
  assert.equal(detail.title, '《红色沙漠》加强铜耳环MOD');
  assert.equal(detail.gameName, '红色沙漠');
  assert.equal(detail.gameEname, 'Crimson Desert');
  assert.equal(detail.modAuthor, '亚路嘉');
  assert.equal(detail.publishedAt, '2026-04-24');
  // 详情页更新日期为空（--）时回退到发布日期。
  assert.equal(detail.updatedAt, '2026-04-24');
  assert.equal(detail.cover, 'https://imgs.gamersky.com/upimg/new_preview/2026/04/24/origin_b_202604241051089460.jpg');
  assert.equal(detail.downloadEntries.length, 3);
  const [thunder, quark, chengtong] = detail.downloadEntries;
  assert.equal(thunder.label, '迅雷网盘');
  assert.equal(thunder.kind, 'netdisk');
  assert.equal(quark.label, '夸克网盘');
  assert.equal(chengtong.label, '城通网盘');
  assert.equal(chengtong.code, 'GamerSky');
  assert.equal(detail.screenshots.length, 0);
  assert.equal(detail.descriptionSourceUrl, url);
});

test('详情页缺作者时回退到发布站点，缺网盘入口时回退到下载页', async () => {
  const html = (await fixture('detail.html'))
    .replace('<p>By 亚路嘉</p>', '')
    .replace(/<a class="down2[\s\S]*?<\/a>/g, '');
  const detail = parseModDetail(html, 'https://down.gamersky.com/pc/202604/2130010.shtml');
  assert.equal(detail.modAuthor, '游民星空');
  assert.equal(detail.downloadEntries.length, 1);
  assert.equal(detail.downloadEntries[0].kind, 'page');
  assert.equal(detail.downloadEntries[0].url, 'https://down.gamersky.com/pc/202604/2130010.shtml');
});

test('游民下载入口经白名单后归类为 netdisk，城通带访问密码', async () => {
  const detail = parseModDetail(await fixture('detail.html'), 'https://down.gamersky.com/pc/202604/2130010.shtml');
  const { links, reasons } = filterDownloadLinks(detail);
  assert.deepEqual(reasons, []);
  assert.equal(links.length, 3);
  assert.ok(links.every((link) => link.type === 'netdisk'));
  const chengtong = links.find((link) => link.label === '城通网盘');
  assert.equal(chengtong.code, 'GamerSky');
  assert.equal(chengtong.url, 'http://db4.gamersky.com/Common/ShowDownloadUrl.aspx?urlid=2&id=2130010');
});

test('候选窗口跨页抓取：列表页 + JSONP 分页并去重截断', async () => {
  const listHtml = await fixture('list.html');
  const page2 = await fixture('list-page2.jsonp');
  const calls = [];
  const fetchText = async (url) => {
    calls.push(url);
    if (url.includes('LabelJsonpAjax.aspx')) return page2;
    return listHtml;
  };
  const entries = await collectCandidates({ window: 4, fetchText, sleep: async () => {} });
  assert.equal(entries.length, 4);
  assert.equal(entries[3].sourceId, '2129977');
  assert.match(calls[1], /LabelJsonpAjax\.aspx/);
  assert.match(calls[1], /page%22%3A2|page":2/);
});

test('窗口无效时抛错', async () => {
  await assert.rejects(
    collectCandidates({ window: 0, fetchText: async () => '', sleep: async () => {} }),
    /候选窗口无效/,
  );
});

test('详情请求使用列表条目携带的完整 URL', async () => {
  const calls = [];
  const fetchText = async (url) => {
    calls.push(url);
    return fixture('detail.html');
  };
  const url = 'https://down.gamersky.com/pc/202604/2130010.shtml';
  const detail = await fetchModDetail('2130010', { fetchText, url });
  assert.deepEqual(calls, [url]);
  assert.equal(detail.sourceId, '2130010');
});
