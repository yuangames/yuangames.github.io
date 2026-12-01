import test from 'node:test';
import assert from 'node:assert/strict';
import { parseList, parseDetail } from '../src/channels/flingtrainer.js';
import { trainerDownloadLink } from '../src/download.js';
import { trainerQualityReasons } from '../src/quality.js';

const listHtml = `
<a href="https://flingtrainer.com/trainer/crimson-desert-enhanced-trainer/">
  <img src="https://flingtrainer.com/wp-content/uploads/2026/03/header-7-200x200.jpg" alt="Crimson Desert Enhanced Trainer">
</a>
`;

const detailHtml = `
<h1>Crimson Desert Enhanced Trainer</h1>
<a href="https://flingtrainer.com/author/fling/">FLiNG</a>
<span>26 Options · Game Version: Steam Xbox/Game Pass v1.0-v2.0x+ · Last Updated: 26 Nov 2026</span>
<meta property="og:image" content="https://flingtrainer.com/wp-content/uploads/2026/03/header-7-200x200.jpg">
<div class="entry-content"><p>26 options for Crimson Desert.</p><p>Free download. No activation required.</p></div>
`;

test('parseList extracts trainer candidates', () => {
  const entries = parseList(listHtml);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourceId, 'crimson-desert-enhanced-trainer');
  assert.match(entries[0].title, /Crimson Desert/);
});

test('parseDetail extracts fields and date', () => {
  const detail = parseDetail(detailHtml, 'https://flingtrainer.com/trainer/crimson-desert-enhanced-trainer/');
  assert.equal(detail.gameName, 'Crimson Desert Enhanced');
  assert.equal(detail.updatedAt, '2026-11-26');
  assert.equal(detail.options, 26);
  assert.ok(detail.descriptionParagraphs.length > 0);
});

test('parseDetail 解码数字实体并丢弃元数据与脚本噪声', () => {
  const html = `
<h1>Hero&#8217;s Adventure Trainer</h1>
<span>46 Options · Game Version: v1 · Last Updated: 26 Nov 2026</span>
<div class="entry-content">
  <p>Num 2 &#8211; Infinite Health</p>
  <p>10 Dec 2020 Hero Trainer FLiNG Trainer 46 Options · Game Version: v1 · Last Updated: 26 Nov 2026</p>
  <p>jQuery(document).ready(function(){ var x = 1; });</p>
</div>
</div>
`;
  const detail = parseDetail(html, 'https://flingtrainer.com/trainer/hero/');
  assert.equal(detail.gameName, 'Hero’s Adventure');
  assert.ok(detail.descriptionParagraphs.includes('Num 2 – Infinite Health'));
  assert.ok(!detail.descriptionParagraphs.some((p) => /jQuery|Game Version|Trainer.*Options/i.test(p)));
});

test('download link is page type and quality gate passes', () => {
  const link = trainerDownloadLink({ url: 'https://flingtrainer.com/trainer/x/' });
  assert.equal(link.type, 'page');
  const reasons = trainerQualityReasons({
    title: 'X Trainer',
    gameName: 'X',
    modAuthor: 'FLiNG',
    sourceName: 'FLiNG Trainer',
    sourceUrl: 'https://flingtrainer.com/trainer/x/',
    downloadLinks: [link],
    cover: 'https://flingtrainer.com/x.jpg',
    publishedAt: '2026-11-26',
  });
  assert.deepEqual(reasons, []);
});

test('forbidden terms are rejected', () => {
  assert.equal(trainerDownloadLink({ url: 'https://flingtrainer.com/x/', label: '破解下载' }), undefined);
});
