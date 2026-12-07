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

async function runPipeline({ html, forced = false, chat = null, assets = DEMO_ASSETS, download, meta = {} } = {}) {
  const fetched = await fetchSeries(
    { ...PICK, channel: 'gamersky', sourceUrl: ENTRY },
    { intervalMs: 0, sleep: async () => {}, http: async () => html },
  );
  const assetsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-pipe-'));
  try {
    return await processSeries({
      pick: PICK,
      fetched: { ...fetched, channelLabel: '游民星空' },
      meta,
      assets,
      deps: { download: download ?? makeFakeDownloader(), assetsDir, forced, ...(chat ? { chat } : {}) },
    });
  } finally {
    await fs.rm(assetsDir, { recursive: true, force: true });
  }
}

test('全链路通过：7 页、9 图、来源行只由 frontmatter 驱动、仓库零写入', async () => {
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
    // 正文不再手写来源行：每页只能有一处「资料来源」，且来自 frontmatter.sourceLine。
    const occurrences = (page.markdown.match(/资料来源/g) ?? []).length;
    assert.equal(occurrences, 0, `${page.file} 正文仍手写来源行`);
    assert.ok(!/gamersky|3dmgame|游民星空|版权|责任编辑/i.test(page.markdown));
  }
  // 原文句子保留、源站噪声清除。
  assert.match(result.pages[0].markdown, /这篇攻略按关卡顺序整理/);
  const after = new Set(await fs.readdir(config.paths.articles));
  assert.deepEqual([...after].filter((name) => !before.has(name)), []);
});

test('恐怖类型系列按规则跳过', async () => {
  const result = await runPipeline({ html: await fixtureHtml(), meta: { genres: ['恐怖'] } });
  assert.equal(result.ok, false);
  assert.match(result.reasons.join('；'), /恐怖/);
});

test('默认阈值放宽：短正文也能成稿', async () => {
  const result = await runPipeline({
    html: '<div id="bodyMsg"><p>内容太短，无法成稿。</p></div>',
  });
  assert.equal(result.ok, true, result.reasons?.join('；'));
  assert.ok(result.pages.length >= 1);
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

test('--force 且配图全部失败：占位封面降级发布，正文注明暂无官方素材', async () => {
  const result = await runPipeline({
    html: '<div id="bodyMsg"><p>很短。</p></div>',
    forced: true,
    assets: {},
    download: async () => { throw new Error('network down'); },
  });
  assert.equal(result.ok, true, result.reasons?.join('；'));
  assert.equal(result.images.length, 1);
  assert.equal(result.images[0].role, 'cover');
  assert.equal(result.images[0].placeholder, true);
  assert.match(result.pages[0].frontmatter.heroAlt, /本系列暂无官方素材/);
  assert.match(result.pages[0].markdown, /本系列暂无官方素材/);
});

test('非 forced 时配图失败也降级为占位封面发布', async () => {
  const result = await runPipeline({
    html: '<div id="bodyMsg"><p>很短。</p></div>',
    assets: {},
    download: async () => { throw new Error('network down'); },
  });
  assert.equal(result.ok, true, result.reasons?.join('；'));
  assert.equal(result.images.length, 1);
  assert.equal(result.images[0].placeholder, true);
  assert.match(result.pages[0].frontmatter.heroAlt, /本系列暂无官方素材/);
});

test('门禁不过 → 回滚本轮新下载的图片，既有资产不动', async (t) => {
  // 默认阈值已放宽，这里临时抬高 h2 门槛来验证回滚路径。
  const saved = config.quality.minHeadings;
  config.quality.minHeadings = 5;
  t.after(() => { config.quality.minHeadings = saved; });
  const html = await fixtureHtml();
  const fetched = await fetchSeries(
    { ...PICK, channel: 'gamersky', sourceUrl: ENTRY },
    { intervalMs: 0, sleep: async () => {}, http: async () => html },
  );
  // 把 h2 全降级成 h3：清洗后 totalH2 归零，门禁必然不过（总字数仍达标）。
  const noHeading = {
    ...fetched,
    channelLabel: '游民星空',
    blocks: fetched.blocks.map((block) => ({ ...block, html: block.html.replace(/<h2/g, '<h3') })),
  };
  const assetsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guide-rollback-'));
  try {
    // 既有资产：不是本轮下载的，回滚绝不能误删。
    await fs.mkdir(path.join(assetsDir, 'elden-ring'), { recursive: true });
    await fs.writeFile(path.join(assetsDir, 'elden-ring', 'legacy.webp'), 'legacy');

    const result = await processSeries({
      pick: PICK,
      fetched: noHeading,
      meta: {},
      assets: DEMO_ASSETS,
      deps: { download: makeFakeDownloader(), assetsDir },
    });
    assert.equal(result.ok, false, result.reasons?.join('；'));
    assert.ok(result.reasons.some((r) => r.includes('h2')), result.reasons.join('；'));
    const after = new Set(await fs.readdir(path.join(assetsDir, 'elden-ring')));
    assert.ok(after.has('legacy.webp'), '既有资产不得被回滚删除');
    assert.ok(!after.has('cover.webp'), '本轮新下载的封面必须回滚');
    assert.ok(!after.has('shot-1.webp'), '本轮新下载的截图必须回滚');
  } finally {
    await fs.rm(assetsDir, { recursive: true, force: true });
  }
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
