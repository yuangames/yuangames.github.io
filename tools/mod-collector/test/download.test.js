import test from 'node:test';
import assert from 'node:assert/strict';
import { filterDownloadLinks } from '../src/download.js';

const detail = (overrides = {}) => ({
  downloadEntries: [],
  url: '',
  originalUrl: '',
  content: '',
  directions: '',
  ...overrides,
});

const entry = (overrides = {}) => ({
  format: '',
  label: '',
  url: '',
  size: '',
  version: '',
  host: '',
  kind: 'unknown',
  name: '',
  desc: '',
  latest: true,
  ...overrides,
});

test('网盘入口转 netdisk，并从资源描述中提取提取码', () => {
  const { links, reasons } = filterDownloadLinks(detail({
    downloadEntries: [{
      format: '',
      label: '迅雷网盘',
      url: 'https://pan.xunlei.com/s/VP7XNSK-3wja3_UjjC7y82OXA1',
      size: '0.03MB',
      version: '1.6',
      host: 'pan.xunlei.com',
      kind: 'netdisk',
      name: 'More XP and Gold from Quests.zip',
      desc: '提取码：83y6',
      latest: true,
    }],
  }));
  assert.deepEqual(reasons, []);
  assert.equal(links.length, 1);
  assert.equal(links[0].type, 'netdisk');
  assert.equal(links[0].url, 'https://pan.xunlei.com/s/VP7XNSK-3wja3_UjjC7y82OXA1');
  assert.equal(links[0].code, '83y6');
  assert.equal(links[0].label, '迅雷网盘');
  assert.equal(links[0].version, '1.6');
});

test('本地下载直链与来源站页面入口都转 page', () => {
  const { links } = filterDownloadLinks(detail({
    url: 'https://mod.3dmgame.com/mod/261926',
    downloadEntries: [
      entry({
        format: '本地下载',
        label: '本地下载',
        url: 'https://dmod.3dmgame.com/static/upload/resource2/202611/w3-reward.zip',
        size: '1.2MB',
        version: '1.6',
        host: 'dmod.3dmgame.com',
        kind: 'direct',
        name: 'w3-reward.zip',
      }),
      entry({ label: '来源页', url: 'https://mod.3dmgame.com/mod/261926', host: 'mod.3dmgame.com' }),
    ],
  }));
  assert.equal(links.length, 2);
  assert.equal(links[0].type, 'page');
  assert.equal(links[0].url, 'https://dmod.3dmgame.com/static/upload/resource2/202611/w3-reward.zip');
  assert.equal(links[1].type, 'page');
  assert.equal(links[1].url, 'https://mod.3dmgame.com/mod/261926');
});

test('来源站自身域名的页面保留为 page，外部 URL 一律丢弃', () => {
  const { links, reasons } = filterDownloadLinks(detail({
    url: 'https://patch.ali213.net/showpatch/31789.html',
    downloadEntries: [
      entry({ label: '游侠下载页', url: 'https://patch.ali213.net/showpatch/31789.html', host: 'patch.ali213.net' }),
      entry({ label: '外部下载', url: 'https://example.com/mod.zip', host: 'example.com' }),
      entry({ label: '外部页面', url: 'https://forum.example.org/thread/1', host: 'forum.example.org' }),
    ],
  }));
  assert.deepEqual(links.map((link) => link.type), ['page']);
  assert.equal(links[0].url, 'https://patch.ali213.net/showpatch/31789.html');
  assert.ok(reasons.filter((reason) => /external/.test(reason)).length >= 2);
});

test('爱发电作者页从简介中提取为 afdian', () => {
  const { links } = filterDownloadLinks(detail({
    content: '感谢支持：https://afdian.com/a/zhuangxi 欢迎关注。',
  }));
  assert.equal(links.length, 1);
  assert.equal(links[0].type, 'afdian');
  assert.equal(links[0].url, 'https://afdian.com/a/zhuangxi');
  assert.equal(links[0].label, '作者主页');
});

test('磁力与种子入口被拒绝，且不是唯一入口时不影响合法入口', () => {
  const { links, reasons } = filterDownloadLinks(detail({
    downloadEntries: [
      { format: '磁力', label: '磁力链接', url: 'magnet:?xt=urn:btih:abc', size: '', version: '', host: '', kind: 'unknown', name: 'x', desc: '', latest: true },
      { format: '本地下载', label: '本地下载', url: 'https://dmod.3dmgame.com/a.zip', size: '', version: '', host: 'dmod.3dmgame.com', kind: 'direct', name: 'a.zip', desc: '', latest: true },
    ],
  }));
  assert.equal(links.length, 1);
  assert.match(reasons[0], /forbidden/);
  assert.match(reasons[0], /magnet|磁力/);
});

test('破解、激活、付费与捆绑本体入口被拒绝', () => {
  const entries = [
    { label: '破解补丁', url: 'https://example.com/crack.zip', format: '破解', kind: 'unknown', name: 'crack.zip', desc: '', latest: true },
    { label: '激活码', url: 'https://example.com/key', format: '激活', kind: 'unknown', name: 'key', desc: '', latest: true },
    { label: '付费下载', url: 'https://example.com/pay', format: '付费', kind: 'unknown', name: 'pay', desc: '', latest: true },
    { label: '捆绑本体整合包', url: 'https://example.com/bundle.zip', format: '整合包', kind: 'unknown', name: 'bundle.zip', desc: '', latest: true },
  ];
  const { links, reasons } = filterDownloadLinks(detail({ downloadEntries: entries }));
  assert.equal(links.length, 0);
  assert.ok(reasons.some((reason) => /forbidden/.test(reason)));
  assert.ok(reasons.some((reason) => /no-valid-download/.test(reason)));
});

test('爱发电付费帖子不是作者页，被拒绝', () => {
  const { links, reasons } = filterDownloadLinks(detail({
    content: '支持作者：https://afdian.com/p/abc123',
  }));
  assert.equal(links.length, 0);
  assert.ok(reasons.some((reason) => /paid|付费/.test(reason)));
});

test('同一 URL 去重，旧版本资源让位给最新版本', () => {
  const { links } = filterDownloadLinks(detail({
    downloadEntries: [
      { format: '本地下载', label: '本地下载', url: 'https://dmod.3dmgame.com/v1.zip', size: '', version: '1.0', host: 'dmod.3dmgame.com', kind: 'direct', name: 'mod.zip', desc: '', latest: false },
      { format: '本地下载', label: '本地下载', url: 'https://dmod.3dmgame.com/v2.zip', size: '', version: '2.0', host: 'dmod.3dmgame.com', kind: 'direct', name: 'mod.zip', desc: '', latest: true },
    ],
  }));
  assert.equal(links.length, 1);
  assert.equal(links[0].url, 'https://dmod.3dmgame.com/v2.zip');
});
