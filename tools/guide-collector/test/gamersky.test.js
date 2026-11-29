// 游民星空真实结构回归：分页在 .pagecss/.page_css，小节标题是 div.GsWeTxt1/2/3。
// fixture 是第 1 页真实 HTML 的离线快照，测试不触网。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { getChannel } from '../src/channels/index.js';
import { extractContentRoot, cleanRoot } from '../src/channels/common.js';
import { fetchSeries } from '../src/source.js';
import { cleanHtmlToMarkdown } from '../src/clean.js';
import { splitByH2 } from '../src/split.js';

const fixture = fileURLToPath(new URL('./fixtures/gamersky-bg3-p1.html', import.meta.url));
const entryUrl = 'https://www.gamersky.com/handbook/202601/2075332.shtml';
const channel = getChannel('gamersky');

test('gamersky 适配器带分页与 GsWeTxt 标题选择器', () => {
  assert.ok(channel.pageSelectors.includes('.pagecss a'));
  assert.ok(channel.pageSelectors.includes('.page_css a'));
  assert.deepEqual(channel.headingSelectors, ['div.GsWeTxt1', 'div.GsWeTxt2', 'div.GsWeTxt3']);
});

test('gamersky 真实页面能发现 33 页分页', async () => {
  const html = fs.readFileSync(fixture, 'utf8');
  const pick = {
    title: '博德之门 3',
    series: 'baldurs-gate-3',
    steamAppid: 1086940,
    gameSlug: '',
    channel: 'gamersky',
    sourceUrl: entryUrl,
  };
  const fetched = await fetchSeries(pick, {
    channel: 'gamersky',
    entryUrl,
    http: async () => html,
    sleep: async () => {},
    intervalMs: 0,
    retries: 0,
    timeoutMs: 5000,
  });
  assert.equal(fetched.splitMode, 'source-page');
  assert.equal(fetched.pages, 33);
  assert.equal(fetched.blocks.length, 33);
  assert.equal(fetched.blocks[0].sourceUrl, entryUrl);
  assert.match(fetched.blocks[32].sourceUrl, /_33\.shtml$/);
});

test('gamersky GsWeTxt 小节标题提升为 h2', () => {
  const $ = cheerio.load(fs.readFileSync(fixture, 'utf8'));
  const root = extractContentRoot($, channel.contentSelectors);
  const cleaned = cleanRoot($, root, channel.stripSelectors);
  const out = cleanHtmlToMarkdown(cleaned.html() ?? '', { headingSelectors: channel.headingSelectors });
  assert.equal(out.headingCount, 3);
  assert.ok(out.markdown.includes('## 欢迎来到费伦'));
  assert.ok(out.markdown.includes('## 基础背景介绍'));
});

test('gamersky 正文尾部的翻页/投票/导航噪声被清除', () => {
  const $ = cheerio.load(fs.readFileSync(fixture, 'utf8'));
  const root = extractContentRoot($, channel.contentSelectors);
  const cleaned = cleanRoot($, root, channel.stripSelectors);
  const out = cleanHtmlToMarkdown(cleaned.html() ?? '', { headingSelectors: channel.headingSelectors });
  for (const noise of [
    '更多相关内容请关注',
    '友情提示：支持键盘左右键',
    '本文是否解决了您的问题',
    '文章内容导航',
    '下一页',
  ]) {
    assert.ok(!out.markdown.includes(noise), `正文仍含噪声：${noise}`);
  }
});

test('splitByH2 把 GsWeTxt 当作分页边界', () => {
  const long = '正文内容'.repeat(120);
  const $ = cheerio.load(
    `<div class="Mid2L_con"><p>${long}</p><div class="GsWeTxt1">第一节</div><p>${long}</p>`
      + `<div class="GsWeTxt2">第二节</div><p>${long}</p></div>`,
  );
  const root = $('.Mid2L_con').first();
  const parts = splitByH2($, root, {
    docTitle: '测试',
    headingSelectors: ['div.GsWeTxt1', 'div.GsWeTxt2'],
  });
  assert.deepEqual(parts.map((part) => part.title), ['测试', '第一节', '第二节']);
});
