import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  parseModList,
  parseModDetail,
  resolveDownloadEntries,
  collectCandidates,
  fetchModDetail,
} from '../src/channels/mountblade.js';
import { filterDownloadLinks } from '../src/download.js';

const here = import.meta.dirname;
const fixture = (name) => fs.readFile(path.join(here, 'fixtures', 'mountblade', name), 'utf8');

test('列表解析：只收分类含 MOD 的骑砍资源，字段齐全', async () => {
  const entries = parseModList(await fixture('list.html'));
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry.sourceId, '3038');
  assert.equal(entry.title, '魔戒：人类纪元');
  assert.equal(entry.url, 'https://bbs.mountblade.com.cn/download_3038.html');
  assert.equal(entry.gameName, '骑马与砍杀2：霸主');
  assert.equal(entry.modAuthor, 'haterade22');
  assert.equal(entry.modVersion, '1.5.7');
  assert.equal(entry.size, '20.63GB');
  assert.equal(entry.updatedAt, '2026-11-27');
  assert.equal(entry.cover, 'https://bbs.mountblade.com.cn/source/plugin/xlwsq_down/logo/20261128/20261128160606942.png');
});

test('详情解析：字段、截图与原始下载入口', async () => {
  const detail = parseModDetail(
    await fixture('detail.html'),
    'https://bbs.mountblade.com.cn/download_3038.html',
  );
  assert.equal(detail.sourceId, '3038');
  assert.equal(detail.title, '魔戒：人类纪元');
  assert.equal(detail.gameName, '骑马与砍杀2：霸主');
  assert.equal(detail.modAuthor, 'haterade22');
  assert.equal(detail.modVersion, '1.5.7');
  assert.equal(detail.category, '骑砍2:霸主MOD - 霸主其他');
  assert.equal(detail.cover, 'https://bbs.mountblade.com.cn/source/plugin/xlwsq_down/logo/20261128/20261128160606942.png');
  assert.deepEqual(detail.screenshots, [
    'https://images.mountblade.top/forum/202506/30/a.jpg',
    'https://bbs.mountblade.com.cn/source/plugin/xlwsq_down/upimg/3038/b.jpg',
  ]);
  assert.equal(detail.downloadEntries.length, 3);
  assert.equal(detail.downloadEntries[0].kind, 'viewmima');
});

test('解析下载跳转：网盘带提取码，直链保留，迅雷丢弃', async () => {
  const raw = parseModDetail(
    await fixture('detail.html'),
    'https://bbs.mountblade.com.cn/download_3038.html',
  ).downloadEntries;
  const resolved = await resolveDownloadEntries(raw, {
    fetchText: (url) => (url.includes('viewmima') ? fixture('mima.html') : ''),
    resolveUrl: async (url) => {
      if (url.includes('did=12109')) return 'https://pan.baidu.com/s/1GBMiXcJRxxxRzneK2Kz61A';
      if (url.includes('did=12188')) return 'thunder://QUFodHRwOi8vZG93bjEwLm1vdW50YmxhZGVjbi5jb20v';
      if (url.includes('did=12189')) return 'https://resource.aimod.tech/taom.zip';
      return '';
    },
  });
  assert.equal(resolved.length, 2);
  const [netdisk, direct] = resolved;
  assert.equal(netdisk.kind, 'netdisk');
  assert.equal(netdisk.url, 'https://pan.baidu.com/s/1GBMiXcJRxxxRzneK2Kz61A');
  assert.equal(netdisk.code, '7575');
  assert.equal(direct.kind, 'direct');
  assert.equal(direct.url, 'https://resource.aimod.tech/taom.zip');

  const { links, reasons } = filterDownloadLinks({ downloadEntries: resolved });
  assert.deepEqual(links.map((link) => link.type), ['netdisk']);
  assert.equal(links[0].code, '7575');
  // 解析后的外部直链（resource.aimod.tech）不在来源域名内，按白名单丢弃。
  assert.ok(reasons.some((reason) => /external/.test(reason)));
  assert.ok(!resolved.some((entry) => /^(?:thunder|magnet|ed2k):/i.test(entry.url)));
});

test('单个入口解析失败只跳过该入口', async () => {
  const resolved = await resolveDownloadEntries([
    { kind: 'down', label: '本地下载', url: 'https://bbs.mountblade.com.cn/plugin.php?id=xlwsq_down&mod=down&sid=1&did=2', sid: '1', did: '2' },
    { kind: 'down', label: '本地下载', url: 'https://bbs.mountblade.com.cn/plugin.php?id=xlwsq_down&mod=down&sid=1&did=3', sid: '1', did: '3' },
  ], {
    resolveUrl: async (url) => {
      if (url.includes('did=2')) throw new Error('跳转故障');
      return 'https://resource.aimod.tech/ok.zip';
    },
  });
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].url, 'https://resource.aimod.tech/ok.zip');
});

test('抓单个详情页：解析跳转后返回合规入口', async () => {
  const calls = [];
  const detail = await fetchModDetail('3038', {
    fetchText: async (url) => {
      calls.push(url);
      if (url.includes('viewmima')) return fixture('mima.html');
      return fixture('detail.html');
    },
    resolveUrl: async (url) => {
      if (url.includes('did=12109')) return 'https://pan.baidu.com/s/1GBMiXcJRxxxRzneK2Kz61A';
      if (url.includes('did=12189')) return 'https://resource.aimod.tech/taom.zip';
      return 'thunder://x';
    },
  });
  assert.equal(detail.sourceId, '3038');
  assert.equal(detail.downloadEntries.length, 2);
  assert.ok(calls.some((url) => url.includes('viewmima')));
});

test('候选窗口：逐页抓取并按 sourceId 去重截断', async () => {
  const calls = [];
  const entries = await collectCandidates({
    window: 5,
    fetchText: async (url) => {
      calls.push(url);
      return url.includes('download_list_0_0_0_xin.html') ? fixture('list.html') : '';
    },
    sleep: async () => {},
  });
  assert.equal(entries.length, 1);
  assert.match(calls[0], /download_list_0_0_0_xin\.html$/);
  assert.match(calls[1], /paixu=xin&page=2/);
});

test('候选窗口无效时抛错', async () => {
  await assert.rejects(
    collectCandidates({ window: 0, fetchText: async () => { throw new Error('不该请求'); } }),
    /候选窗口无效/,
  );
});
