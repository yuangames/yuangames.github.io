// 端到端离线流水线：fixture HTML + 假下载器，走完 清洗→配图→门禁→组装，不触网、不写仓库。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { fetchSeries } from '../src/source.js';
import { processSeries } from '../src/pipeline.js';
import { config } from '../src/config.js';
import { DEMO_ASSETS, makeFakeDownloader } from '../src/demo.js';

const fixtureHtml = async () =>
  fs.readFile(new URL('../data/demo/long-guide.html', import.meta.url), 'utf8');

const ENTRY = 'https://www.gamersky.com/handbook/202611/9990001.shtml';
const PICK = { title: '艾尔登法环', series: 'elden-ring', steamAppid: 1245620, gameSlug: '' };

async function runPipeline({ html, forced = false, chat = null, assets = DEMO_ASSETS } = {}) {
  const fetched = await fetchSeries(
    { ...PICK, channel: 'gamersky', sourceUrl: ENTRY },
    { intervalMs: 0, sleep: async () => {}, http: async () => html },
  );
  const assetsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-pipe-'));
  try {
    return await processSeries({
      pick: PICK,
      fetched: { ...fetched, channelLabel: '游民星空' },
      meta: {},
      assets,
      deps: { download: makeFakeDownloader(), assetsDir, forced, ...(chat ? { chat } : {}) },
    });
  } finally {
    await fs.rm(assetsDir, { recursive: true, force: true });
  }
}

test('全链路通过：7 页、9 图、来源行与中性 heroCredit、仓库零写入', async () => {
  const before = new Set(await fs.readdir(config.paths.articles));
  const result = await runPipeline({ html: await fixtureHtml() });
  assert.equal(result.ok, true, result.reasons?.join('；'));
  assert.deepEqual(result.pages.map((page) => page.slug), [
    'elden-ring',
    'elden-ring-2',
    'elden-ring-3',
    'elden-ring-4',
    'elden-ring-5',
    'elden-ring-6',
    'elden-ring-7',
  ]);
  assert.equal(result.images.length, 9);
  assert.ok(result.images.some((image) => image.role === 'cover' && image.page === 1));
  for (const page of result.pages) {
    assert.equal(page.frontmatter.desk, 'guides');
    assert.equal(page.frontmatter.sourceLine, '资料来源：游民星空');
    assert.equal(page.frontmatter.heroCredit, '实机画面 · 本站整理');
    assert.ok(!/https?:\/\//.test(page.frontmatter.heroCredit));
    assert.match(page.markdown.trimEnd().split('\n').at(-1), /^资料来源：游民星空$/);
  }
  // 原文句子保留、源站噪声清除（文末来源行合法地带站名，单独剔除后再查残留）。
  assert.match(result.pages[0].markdown, /这篇攻略按关卡顺序整理/);
  const bodies = result.pages
    .map((page) =>
      page.markdown
        .split('\n')
        .filter((line) => !/^资料来源[：:]/.test(line.trim()))
        .join('\n'),
    )
    .join('\n');
  assert.ok(!/gamersky|3dmgame|游民星空|版权|责任编辑/i.test(bodies));
  const after = new Set(await fs.readdir(config.paths.articles));
  assert.deepEqual([...after].filter((name) => !before.has(name)), []);
});

test('门禁不过 → 返回 ok:false 与原因，且不产出可发布页', async () => {
  const result = await runPipeline({
    html: '<div id="bodyMsg"><p>内容太短，无法成稿。</p></div>',
  });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('3000')), result.reasons.join('；'));
  assert.ok(result.reasons.some((r) => r.includes('h2')), result.reasons.join('；'));
  // 内存里保留诊断信息，但调用方依据 ok=false 不会落盘（见 index.js）。
});

test('--force 绕过全部门槛，组装结果仍完整', async () => {
  const result = await runPipeline({
    html: '<div id="bodyMsg"><p>很短。</p></div>',
    forced: true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.forced, true);
  assert.equal(result.pages.length, 1);
  assert.equal(result.pages[0].frontmatter.series, 'elden-ring');
});

test('注入 LLM：deck/tags/heroAlt 生效，分节标题按数量对齐替换', async () => {
  const chat = async () =>
    JSON.stringify({
      deck: '自定义导语。',
      tags: ['魂系', '开放世界'],
      heroAlt: '封面替代文本',
      headings: ['一', '二', '三', '四', '五', '六'],
    });
  // 标题被改短后单页字数会逼近门槛，这里用 forced 专注验证 LLM 注入本身。
  const result = await runPipeline({ html: await fixtureHtml(), chat, forced: true });
  assert.equal(result.ok, true, result.reasons?.join('；'));
  assert.equal(result.pages[0].frontmatter.deck, '自定义导语。');
  assert.deepEqual(result.pages[0].frontmatter.tags.slice(0, 2), ['魂系', '开放世界']);
  assert.equal(result.pages[0].frontmatter.heroAlt, '封面替代文本');
  assert.match(result.pages[1].markdown, /^## 一$/m);
  assert.match(result.pages[6].markdown, /^## 六$/m);
});
