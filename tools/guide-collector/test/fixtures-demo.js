// 可重复运行的 fixture 演示：喂入本地样例 HTML，展示「多页映射」与「单页 h2 切分」两条路径。
// 用法：node test/fixtures-demo.js（无需网络）
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

import { fetchSeries } from '../src/source.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const readFixture = (rel) => fs.readFile(path.join(here, 'fixtures', rel), 'utf8');

const GS_ENTRY = 'https://www.gamersky.com/handbook/202601/1562001.shtml';
const GS_P2 = 'https://www.gamersky.com/handbook/202601/1562001_2.shtml';
const GS_P3 = 'https://www.gamersky.com/handbook/202601/1562001_3.shtml';

function printResult(label, result) {
  console.log(`\n== ${label} ==`);
  console.log(`channel=${result.channel} splitMode=${result.splitMode} pages=${result.pages}`);
  console.log(`sourceUrl=${result.sourceUrl}`);
  console.log(`contentHash=${result.contentHash}`);
  for (const block of result.blocks) {
    console.log(
      `  p${block.page}｜${block.title}｜${block.textLength} 字｜h2×${block.headingCount}｜${block.sourceUrl}`,
    );
  }
}

const quiet = { intervalMs: 0, sleep: async () => {} };

const multipageEntry = await readFixture('gamersky/multipage-entry.html');
const multipage2 = await readFixture('gamersky/multipage-2.html');
const multipage3 = await readFixture('gamersky/multipage-3.html');
const singleLong = await readFixture('gamersky/single-long.html');

// 1) 源站多页：页码与源页一一对应。
const multipageHttp = async (url) => {
  const map = new Map([
    [GS_ENTRY, multipageEntry],
    [GS_P2, multipage2],
    [GS_P3, multipage3],
  ]);
  if (!map.has(url)) throw new Error(`fixture 未覆盖 URL：${url}`);
  return map.get(url);
};
const multipage = await fetchSeries(
  {
    title: '艾尔登法环',
    series: 'elden-ring',
    channel: 'gamersky',
    sourceUrl: GS_ENTRY,
  },
  { ...quiet, http: multipageHttp },
);
printResult('多页映射（source-page）', multipage);
assert.equal(multipage.pages, 3);
assert.equal(multipage.splitMode, 'source-page');
assert.deepEqual(multipage.blocks.map((block) => block.page), [1, 2, 3]);

// 2) 源站单页长文：按 h2 边界自动切页。
const singleEntry = 'https://www.gamersky.com/handbook/202601/9999999.shtml';
const single = await fetchSeries(
  { title: '黑神话悟空', series: 'black-myth-wukong', sourceUrl: singleEntry },
  { ...quiet, http: async () => singleLong },
);
printResult('单页 h2 切分（by-h2）', single);
assert.equal(single.pages, 4);
assert.equal(single.splitMode, 'by-h2');
assert.equal(single.blocks[0].title, '黑神话悟空全流程攻略');
assert.equal(single.blocks[3].title, '第三章 夜生白露');

console.log('\nfixture 演示通过：样例 HTML 已产出预期页序列。');
