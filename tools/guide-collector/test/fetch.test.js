// 离线单元测试：只吃本地 HTML fixture + 注入的假 HTTP，不触网、不写仓库文件。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

import { fetchSeries, hashBlocks } from '../src/source.js';
import { resolveChannel, matchChannelByHost, listChannelIds } from '../src/channels/index.js';
import { buildPagePlan, candidatePageLinks, inferPageNumber } from '../src/channels/common.js';
import { splitByH2 } from '../src/split.js';
import { stableStringify } from '../src/util.js';
import {
  EmptyContentError,
  MissingEntryUrlError,
  PageFetchError,
  PaginationError,
  UnknownChannelError,
} from '../src/errors.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const readFixture = (rel) => fs.readFile(path.join(here, 'fixtures', rel), 'utf8');

const GS = {
  entry: 'https://www.gamersky.com/handbook/202601/1562001.shtml',
  p2: 'https://www.gamersky.com/handbook/202601/1562001_2.shtml',
  p3: 'https://www.gamersky.com/handbook/202601/1562001_3.shtml',
};

const quiet = { intervalMs: 0, sleep: async () => {} };
const httpFrom = (map) => async (url) => {
  const html = map[url];
  if (html === undefined) throw new Error(`fixture 未覆盖 URL：${url}`);
  return html;
};

const gsEntry = await readFixture('gamersky/multipage-entry.html');
const gs2 = await readFixture('gamersky/multipage-2.html');
const gs3 = await readFixture('gamersky/multipage-3.html');
const singleLong = await readFixture('gamersky/single-long.html');
const emptyDetail = await readFixture('errors/empty-detail.html');
const notitleDetail = await readFixture('errors/notitle-detail.html');

const d3entry = await readFixture('3dmgame/entry.html');
const d3p2 = await readFixture('3dmgame/page-2.html');
const aliEntry = await readFixture('ali213/entry.html');
const aliP2 = await readFixture('ali213/page-2.html');
const s17173Entry = await readFixture('17173/entry.html');
const s17173P2 = await readFixture('17173/page-2.html');
const tgbusEntry = await readFixture('tgbus/entry.html');
const tgbusP2 = await readFixture('tgbus/page-2.html');
const taptapEntry = await readFixture('taptap/entry.html');
const taptapP2 = await readFixture('taptap/page-2.html');

test('六个渠道适配器齐备，域名匹配可用', () => {
  assert.deepEqual(listChannelIds(), ['gamersky', '3dmgame', 'ali213', '17173', 'tgbus', 'taptap']);
  assert.equal(matchChannelByHost('gl.ali213.net').id, 'ali213');
  assert.equal(matchChannelByHost('www.taptap.cn').id, 'taptap');
});

test('resolveChannel：显式 override > pick.channel > 入口 URL 域名', () => {
  assert.equal(resolveChannel({ channel: 'tgbus' }, null).id, 'tgbus');
  assert.equal(resolveChannel({}, '17173').id, '17173');
  assert.equal(resolveChannel({ sourceUrl: 'https://www.3dmgame.com/gl/a.html' }).id, '3dmgame');
  assert.throws(() => resolveChannel({}, null), UnknownChannelError);
  assert.throws(() => resolveChannel({ channel: 'nope' }, null), /未知渠道/);
});

test('fetchSeries 缺入口 URL 时抛 MissingEntryUrlError', async () => {
  await assert.rejects(
    fetchSeries({ title: 'X', series: 'x', channel: 'gamersky' }, quiet),
    MissingEntryUrlError,
  );
});

test('源站多页：一一对应源页码并逐页取正文', async () => {
  const http = httpFrom({ [GS.entry]: gsEntry, [GS.p2]: gs2, [GS.p3]: gs3 });
  const result = await fetchSeries(
    { title: '艾尔登法环', series: 'elden-ring', channel: 'gamersky', sourceUrl: GS.entry },
    { ...quiet, http },
  );
  assert.equal(result.pages, 3);
  assert.equal(result.splitMode, 'source-page');
  assert.equal(result.channel, 'gamersky');
  assert.deepEqual(result.blocks.map((block) => block.page), [1, 2, 3]);
  assert.deepEqual(result.blocks.map((block) => block.sourceUrl), [GS.entry, GS.p2, GS.p3]);
  assert.match(result.blocks[1].html, /第二课/);
  assert.ok(result.blocks.every((block) => block.textLength > 0));
  assert.ok(result.blocks.every((block) => block.html.length > 0));
  assert.match(result.contentHash, /^[0-9a-f]{64}$/);
});

test('源站单页长文：按 h2 边界切页；过短分页章节并入相邻页，内容不丢', async () => {
  const entry = 'https://www.gamersky.com/handbook/202601/9999999.shtml';
  const http = httpFrom({ [entry]: singleLong });
  const result = await fetchSeries(
    { title: '黑神话悟空', series: 'black-myth-wukong', sourceUrl: entry },
    { ...quiet, http },
  );
  assert.equal(result.splitMode, 'by-h2');
  // fixture 每段都远低于 400 字阈值，合并后全部并入第 1 页（内容完整）。
  assert.ok(result.pages >= 1);
  assert.ok(result.blocks.every((block) => block.sourceUrl === entry));
  assert.ok(result.blocks.every((block) => block.textLength > 0));
  const allHtml = result.blocks.map((block) => block.html).join('\n');
  for (const marker of ['前言', '苍狼林', '黄风岭', '小西天']) {
    assert.ok(allHtml.includes(marker), `切分丢失了 ${marker}`);
  }
  // 直接验证 splitByH2 的页序列：合并后至少包含原来的首段。
  const $ = cheerio.load(singleLong);
  const parts = splitByH2($, $('#bodyMsg'), { docTitle: '黑神话悟空全流程攻略' });
  assert.ok(parts.length >= 1);
  assert.ok(parts.reduce((sum, part) => sum + part.headingCount, 0) >= 3);
});

test('缺标题的详情页回退为「选品标题（第 N 页）」而不是失败', async () => {
  const http = httpFrom({ [GS.entry]: gsEntry, [GS.p2]: notitleDetail, [GS.p3]: gs3 });
  const result = await fetchSeries(
    { title: '艾尔登法环', series: 'elden-ring', sourceUrl: GS.entry },
    { ...quiet, http },
  );
  assert.equal(result.pages, 3);
  assert.equal(result.blocks[1].title, '艾尔登法环（第 2 页）');
});

test('空页抛 EmptyContentError，绝不产出半成品', async () => {
  const http = httpFrom({ [GS.entry]: gsEntry, [GS.p2]: emptyDetail, [GS.p3]: gs3 });
  await assert.rejects(
    fetchSeries({ title: '艾尔登法环', series: 'elden-ring', sourceUrl: GS.entry }, { ...quiet, http }),
    (error) => error instanceof EmptyContentError && /第 2 页/.test(error.message),
  );
});

test('断链抛 PageFetchError，整轮被拒绝而不是返回部分页', async () => {
  const http = async (url) => {
    if (url === GS.p2) throw new Error('socket hangup');
    if (url === GS.entry) return gsEntry;
    return gs3;
  };
  await assert.rejects(
    fetchSeries({ title: '艾尔登法环', series: 'elden-ring', sourceUrl: GS.entry }, { ...quiet, http }),
    PageFetchError,
  );
});

test('分页缺号且无法从 URL 推断时抛 PaginationError', () => {
  const links = [
    { page: 1, url: 'https://x.com/chapter/a' },
    { page: 3, url: 'https://x.com/chapter/c' },
  ];
  assert.throws(
    () => buildPagePlan(links, 'https://x.com/chapter/a'),
    (error) => error instanceof PaginationError && /第 2 页/.test(error.message),
  );
});

test('页数超上限与同页冲突都属于分页异常', () => {
  assert.throws(
    () =>
      buildPagePlan(
        [
          { page: 1, url: 'https://x.com/1.html' },
          { page: 121, url: 'https://x.com/121.html' },
        ],
        'https://x.com/1.html',
        { maxPages: 120 },
      ),
    /超过上限/,
  );
  assert.throws(
    () =>
      buildPagePlan(
        [
          { page: 2, url: 'https://x.com/a_2.html' },
          { page: 2, url: 'https://x.com/b_2.html' },
        ],
        'https://x.com/a.html',
      ),
    /两个不同链接/,
  );
});

test('inferPageNumber 认常见分页写法，但不把长文章 ID 当页码', () => {
  assert.equal(inferPageNumber('https://x.com/a_2.shtml', 'https://x.com/a.shtml'), 2);
  assert.equal(inferPageNumber('https://x.com/a?page=3', 'https://x.com/a'), 3);
  assert.equal(inferPageNumber('https://x.com/a/2.html', 'https://x.com/a/1.html'), 2);
  assert.equal(inferPageNumber('https://x.com/1562001.shtml', 'https://x.com/other'), null);
});

test('候选分页链接忽略站外导航', () => {
  const $ = cheerio.load(
    '<div class="pages"><a href="/a_2.shtml">2</a><a href="https://other.com/a_2.shtml">2</a></div>',
  );
  const links = candidatePageLinks($, 'https://www.gamersky.com/a.shtml');
  assert.deepEqual(links.map((link) => link.page), [2]);
});

test('splitByH2 支持 h2 包在 section/div 里的结构', () => {
  const $ = cheerio.load(
    '<div id="root"><h2>A</h2><p>a</p><div class="sec"><h2>B</h2><p>b</p></div></div>',
  );
  // 该 fixture 文本极短，mergeShortParts 会把它们并成一页；这里只验证包装节点整块移动。
  const parts = splitByH2($, $('#root'), { docTitle: 'T' });
  assert.ok(parts.length >= 1);
  assert.match(parts.at(-1).html, /class="sec"/);
});

test('mergeShortParts：过短分页章节并入相邻页并重排页码', async () => {
  const { mergeShortParts } = await import('../src/split.js');
  const short = (title, text) => ({ title, html: `<h2>${title}</h2><p>${'测'.repeat(text)}</p>`, textLength: text, headingCount: 1 });
  const long = (title, text) => ({ title, html: `<h2>${title}</h2><p>${'测'.repeat(text)}</p>`, textLength: text, headingCount: 1 });
  // 400 字上限下：300 + 300 → 合并成 600（达标），800 单独成页。
  const result = mergeShortParts([short('甲', 300), short('乙', 300), long('丙', 800)], { minPageChars: 400 });
  assert.equal(result.parts.length, 2);
  assert.equal(result.merges, 1);
  assert.deepEqual(result.parts.map((part) => part.page), [1, 2]);
  assert.match(result.parts[0].html, /甲/);
  assert.match(result.parts[0].html, /乙/);
  assert.equal(result.parts[1].title, '丙');
  assert.ok(result.parts.every((part) => part.textLength >= 400));
});

test('mergeShortParts：全部过短时合并为一页，不丢内容', async () => {
  const { mergeShortParts } = await import('../src/split.js');
  const part = (text) => ({ title: '', html: `<p>${'字'.repeat(text)}</p>`, textLength: text, headingCount: 0 });
  const result = mergeShortParts([part(100), part(100), part(100)], { minPageChars: 400 });
  assert.equal(result.parts.length, 1);
  assert.equal(result.parts[0].page, 1);
  // 合并后仍低于门禁阈值（400），但内容完整保留：拒发判定留给 gates.js。
  assert.ok(result.parts[0].textLength >= 300, `内容丢失：${result.parts[0].textLength}`);
  assert.ok(result.parts[0].textLength < 400);
});

test('stableStringify 与 hashBlocks 对对象键序不敏感', () => {
  assert.equal(stableStringify({ a: 1, b: [2, { c: 3 }] }), stableStringify({ b: [2, { c: 3 }], a: 1 }));
  const one = { page: 1, title: 't', html: '<p>x</p>' };
  const two = { html: '<p>x</p>', title: 't', page: 1 };
  assert.equal(hashBlocks([one]), hashBlocks([two]));
  assert.notEqual(hashBlocks([one]), hashBlocks([{ ...one, html: '<p>y</p>' }]));
});

const channelCases = [
  {
    id: 'gamersky',
    entry: GS.entry,
    p2: GS.p2,
    entryHtml: gsEntry,
    page2Html: gs2,
    marker: '第二课',
    title: '艾尔登法环全流程攻略',
    p3: GS.p3,
    page3Html: gs3,
  },
  {
    id: '3dmgame',
    entry: 'https://www.3dmgame.com/gl/202601/123456.html',
    p2: 'https://www.3dmgame.com/gl/202601/123456_2.html',
    entryHtml: d3entry,
    page2Html: d3p2,
    marker: '第一章 逃离船难',
    title: '博德之门 3 全流程攻略',
  },
  {
    id: 'ali213',
    entry: 'https://gl.ali213.net/html/202601/123456.html',
    p2: 'https://gl.ali213.net/html/202601/123456_2.html',
    entryHtml: aliEntry,
    page2Html: aliP2,
    marker: '第一章 风暴前夕',
    title: '赛博朋克 2077 全流程攻略',
  },
  {
    id: '17173',
    entry: 'https://news.17173.com/content/202601/123456.shtml',
    p2: 'https://news.17173.com/content/202601/123456_2.shtml',
    entryHtml: s17173Entry,
    page2Html: s17173P2,
    marker: '第二章 瓦伦泰',
    title: '荒野大镖客：救赎 2 全流程攻略',
  },
  {
    id: 'tgbus',
    entry: 'https://www.tgbus.com/news/202601/123456.html',
    p2: 'https://www.tgbus.com/news/202601/123456_2.html',
    entryHtml: tgbusEntry,
    page2Html: tgbusP2,
    marker: '第一章 逃出家园',
    title: '战神 (2018) 全流程攻略',
  },
  {
    id: 'taptap',
    entry: 'https://www.taptap.cn/review/123456?page=1',
    p2: 'https://www.taptap.cn/review/123456?page=2',
    entryHtml: taptapEntry,
    page2Html: taptapP2,
    marker: '第一章 苇名城',
    title: '只狼：影逝二度 全流程图文攻略',
  },
];

for (const item of channelCases) {
  test(`渠道 ${item.id}：列表发现 + 详情解析`, async () => {
    const map = { [item.entry]: item.entryHtml, [item.p2]: item.page2Html };
    if (item.p3) map[item.p3] = item.page3Html;
    const http = httpFrom(map);
    const result = await fetchSeries(
      { title: item.title, series: item.id, channel: item.id, sourceUrl: item.entry },
      { ...quiet, http },
    );
    assert.equal(result.channel, item.id);
    assert.equal(result.splitMode, 'source-page');
    assert.equal(result.pages, item.p3 ? 3 : 2);
    assert.deepEqual(
      result.blocks.map((block) => block.sourceUrl),
      item.p3 ? [item.entry, item.p2, item.p3] : [item.entry, item.p2],
    );
    assert.equal(result.blocks[0].sourceUrl, item.entry);
    assert.equal(result.blocks[1].sourceUrl, item.p2);
    assert.equal(result.blocks[0].title, item.title);
    assert.match(result.blocks[1].html, new RegExp(item.marker));
    assert.ok(result.blocks.every((block) => block.textLength > 0));
  });
}
