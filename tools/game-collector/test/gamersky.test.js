// 游民星空快照与匹配：全部用内联 fixture，绝不访问真实网络。
import test from 'node:test';
import assert from 'node:assert/strict';
import { collectGamersky, parseHotList } from '../src/gamersky.js';

const hotListHtml = `
<html><body>
<div class="hot-list">
  <a href="https://www.gamersky.com/z/eldenring/">  艾尔登法环  </a>
  <a href="/z/cyberpunk2077/"><span>赛博朋克</span> 2077</a>
  <a href="https://www.gamersky.com/z/eldenring/">艾尔登法环（重复链接）</a>
</div>
</body></html>`;

test('parseHotList 抽出专题中文名与规范化 URL，并按 URL 去重', () => {
  const entries = parseHotList(hotListHtml);
  assert.deepEqual(entries, [
    { nameCn: '艾尔登法环', gamerskyUrl: 'https://www.gamersky.com/z/eldenring/' },
    { nameCn: '赛博朋克 2077', gamerskyUrl: 'https://www.gamersky.com/z/cyberpunk2077/' },
  ]);
});

test('parseHotList 排除锚点、专题根、字母索引、非专题页与外站链接', () => {
  const entries = parseHotList(`
    <html><body>
      <a href="#top">回到顶部</a>
      <a href="/z/">专题首页</a>
      <a href="https://www.gamersky.com/z/list_letter/">字母索引</a>
      <a href="https://www.gamersky.com/z/list_letter/a/">字母索引 A</a>
      <a href="https://www.gamersky.com/z/abyss">没有结尾斜杠</a>
      <a href="https://www.gamersky.com/z/abyss/123.html">专题文章</a>
      <a href="http://www.gamersky.com/z/plain/">非 HTTPS</a>
      <a href="https://games.example.com/z/other/">外站专题</a>
      <a href="https://www.gamersky.com/z/kept/">保留的专题</a>
    </body></html>`);
  assert.deepEqual(entries, [
    { nameCn: '保留的专题', gamerskyUrl: 'https://www.gamersky.com/z/kept/' },
  ]);
});

test('parseHotList 解析不到专题时显式失败', () => {
  assert.throws(
    () => parseHotList('<html><body><a href="/news/2026/01/01/1.shtml">新闻</a></body></html>'),
    /解析为空/,
  );
  assert.throws(() => parseHotList(''), /解析为空/);
});

const appdetailsUrl = (appid) =>
  `https://store.steampowered.com/api/appdetails?appids=${appid}&l=schinese&cc=CN`;

const released = (appid, name) => ({
  [appid]: {
    success: true,
    data: { steam_appid: Number(appid), name, release_date: { coming_soon: false, date: '2022 年 2 月 25 日' } },
  },
});

test('映射内按归一化中文名命中时直接取 appid，不再发起 storesearch', async () => {
  const calls = [];
  const result = await collectGamersky({
    html: '<a href="https://www.gamersky.com/z/eldenring/">艾尔登法环</a>',
    games: [{ appid: '1245620', nameEn: 'ELDEN RING', nameCn: '艾尔登法环', nameCnSource: 'steam' }],
    fetchJson: async (url) => {
      calls.push(url);
      if (url.startsWith('https://store.steampowered.com/api/appdetails')) {
        return released('1245620', '艾尔登法环');
      }
      throw new Error(`不应请求：${url}`);
    },
    sleep: async () => {},
    now: () => '2026-11-30',
  });

  assert.deepEqual(calls, [appdetailsUrl('1245620')]);
  assert.equal(result.main.length, 1);
  assert.equal(result.comingSoon.length, 0);
  assert.deepEqual(result.unmatched, []);
  assert.deepEqual(result.main[0], {
    appid: '1245620',
    nameEn: 'ELDEN RING',
    nameCn: '艾尔登法环',
    nameCnSource: 'gamersky',
    gamerskyUrl: 'https://www.gamersky.com/z/eldenring/',
    updatedAt: '2026-11-30',
  });
  assert.deepEqual(result.pending, [result.main[0]]);
});

test('映射未命中时用 storesearch 反查，首条同名才采纳并进 pending', async () => {
  const calls = [];
  const result = await collectGamersky({
    html: '<a href="https://www.gamersky.com/z/stardewvalley/">星露谷物语</a>',
    games: [],
    fetchJson: async (url) => {
      calls.push(url);
      if (url.startsWith('https://store.steampowered.com/api/storesearch/')) {
        return { total: 1, items: [{ type: 'app', id: 413150, name: '星露谷物语' }] };
      }
      if (url.startsWith('https://store.steampowered.com/api/appdetails')) {
        return released('413150', 'Stardew Valley');
      }
      throw new Error(`不应请求：${url}`);
    },
    sleep: async () => {},
    now: () => '2026-11-30',
  });

  assert.equal(calls.length, 2);
  const search = new URL(calls[0]);
  assert.equal(`${search.origin}${search.pathname}`, 'https://store.steampowered.com/api/storesearch/');
  assert.equal(search.searchParams.get('term'), '星露谷物语');
  assert.equal(search.searchParams.get('l'), 'schinese');
  assert.equal(search.searchParams.get('cc'), 'CN');
  assert.equal(calls[1], appdetailsUrl('413150'));

  assert.deepEqual(result.main, [{
    appid: '413150',
    nameEn: '',
    nameCn: '星露谷物语',
    nameCnSource: 'gamersky',
    gamerskyUrl: 'https://www.gamersky.com/z/stardewvalley/',
    updatedAt: '2026-11-30',
  }]);
  assert.deepEqual(result.pending, [result.main[0]]);
  assert.deepEqual(result.unmatched, []);
});

test('storesearch 首条名字不一致时判 unmatched，不调用 appdetails，也不写 pending', async () => {
  const calls = [];
  const result = await collectGamersky({
    html: '<a href="https://www.gamersky.com/z/dreadmoor/">渊舟蚀影</a>',
    games: [],
    fetchJson: async (url) => {
      calls.push(url);
      if (url.startsWith('https://store.steampowered.com/api/storesearch/')) {
        return { total: 1, items: [{ type: 'app', id: 999, name: 'Dreadmoor' }] };
      }
      throw new Error(`不应请求：${url}`);
    },
    sleep: async () => {},
    now: () => '2026-11-30',
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(result.main, []);
  assert.deepEqual(result.pending, []);
  assert.deepEqual(result.comingSoon, [{
    appid: null,
    nameEn: '',
    nameCn: '渊舟蚀影',
    nameCnSource: 'gamersky',
    gamerskyUrl: 'https://www.gamersky.com/z/dreadmoor/',
    matchStatus: 'unmatched',
    updatedAt: '2026-11-30',
  }]);
  assert.deepEqual(result.unmatched, [{
    appid: null,
    nameCn: '渊舟蚀影',
    gamerskyUrl: 'https://www.gamersky.com/z/dreadmoor/',
    reason: 'storesearch-mismatch',
    detail: 'Dreadmoor',
  }]);
});

test('appdetails 标记 coming_soon 的条目进观察名单而非主映射', async () => {
  const result = await collectGamersky({
    html: '<a href="https://www.gamersky.com/z/silksong/">丝之歌</a>',
    games: [{ appid: '1030300', nameEn: 'Hollow Knight: Silksong', nameCn: '丝之歌', nameCnSource: 'steam' }],
    fetchJson: async (url) => {
      if (url.startsWith('https://store.steampowered.com/api/appdetails')) {
        return {
          '1030300': {
            success: true,
            data: { name: '丝之歌', release_date: { coming_soon: true, date: '待定' } },
          },
        };
      }
      throw new Error(`不应请求：${url}`);
    },
    sleep: async () => {},
    now: () => '2026-11-30',
  });

  assert.deepEqual(result.main, []);
  assert.deepEqual(result.comingSoon, [{
    appid: '1030300',
    nameEn: 'Hollow Knight: Silksong',
    nameCn: '丝之歌',
    nameCnSource: 'gamersky',
    gamerskyUrl: 'https://www.gamersky.com/z/silksong/',
    matchStatus: 'matched',
    updatedAt: '2026-11-30',
  }]);
  assert.deepEqual(result.pending, [{
    appid: '1030300',
    nameEn: 'Hollow Knight: Silksong',
    nameCn: '丝之歌',
    nameCnSource: 'gamersky',
    gamerskyUrl: 'https://www.gamersky.com/z/silksong/',
    updatedAt: '2026-11-30',
  }]);
  assert.deepEqual(result.unmatched, []);
});

test('appdetails 失败时进观察名单并标 unmatched，记录原因且不写 pending', async () => {
  const result = await collectGamersky({
    html: '<a href="https://www.gamersky.com/z/khazan/">第一狂战士：卡赞</a>',
    games: [{
      appid: '2358720',
      nameEn: 'The First Berserker: Khazan',
      nameCn: '第一狂战士：卡赞',
      nameCnSource: 'steam',
    }],
    fetchJson: async () => {
      throw new Error('appdetails boom');
    },
    sleep: async () => {},
    now: () => '2026-11-30',
  });

  assert.deepEqual(result.main, []);
  assert.deepEqual(result.pending, []);
  assert.deepEqual(result.comingSoon, [{
    appid: '2358720',
    nameEn: 'The First Berserker: Khazan',
    nameCn: '第一狂战士：卡赞',
    nameCnSource: 'gamersky',
    gamerskyUrl: 'https://www.gamersky.com/z/khazan/',
    matchStatus: 'unmatched',
    updatedAt: '2026-11-30',
  }]);
  assert.deepEqual(result.unmatched, [{
    appid: '2358720',
    nameCn: '第一狂战士：卡赞',
    gamerskyUrl: 'https://www.gamersky.com/z/khazan/',
    reason: 'appdetails-failed',
    detail: 'appdetails boom',
  }]);
});